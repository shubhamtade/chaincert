"""OpenAI-compatible LLM client + settings resolution (never exposes the API key)."""
from __future__ import annotations

import asyncio
import logging
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

from app.config import settings
from app.db import get_db
from app.services.crypto import decrypt_str, encrypt_str

log = logging.getLogger("chaincert.llm")

PRESETS: dict[str, dict[str, Any]] = {
    "nvidia": {"base_url": "https://integrate.api.nvidia.com/v1", "model": "nvidia/nemotron-3-ultra-550b-a55b", "needs_key": True},
    "ollama": {"base_url": "http://localhost:11434/v1", "model": "llama3.1", "needs_key": False},
    "vllm": {"base_url": "http://localhost:8000/v1", "model": "", "needs_key": False},
    "custom": {"base_url": "", "model": "", "needs_key": False},
}
# models NVIDIA has retired -> replacement (config/DB may still hold the old id)
RETIRED_MODELS = {"meta/llama-3.3-70b-instruct": "nvidia/nemotron-3-ultra-550b-a55b"}
DEFAULT_TEMPERATURE = 0.3
DEFAULT_MAX_TOKENS = 2048
TIMEOUT = 180.0


class LLMError(Exception):
    """Readable LLM failure; routers map it to HTTP 502."""


def _col():
    return get_db()["llm_settings"]


def _defaults() -> dict[str, Any]:
    return {
        "provider": settings.LLM_PROVIDER or "nvidia",
        "base_url": settings.LLM_BASE_URL,
        "model": settings.LLM_MODEL,
        "temperature": DEFAULT_TEMPERATURE,
        "max_tokens": DEFAULT_MAX_TOKENS,
        "api_key_enc": "",
    }


async def get_active_settings() -> dict[str, Any]:
    """Merged defaults + DB doc. Contains `api_key_enc` (internal use only)."""
    out = _defaults()
    doc = await _col().find_one({"_id": "active"})
    if doc:
        for k in ("provider", "base_url", "model", "temperature", "max_tokens"):
            if k in doc and doc[k] is not None:
                out[k] = doc[k]
        out["api_key_enc"] = doc.get("api_key_enc") or ""
    out["model"] = RETIRED_MODELS.get(out["model"], out["model"])
    return out


def _read_key_file() -> str:
    try:
        p = Path(settings.LLM_KEY_FILE)
        if p.is_file():
            return p.read_text(encoding="utf-8").strip()
    except Exception:
        pass
    return ""


async def resolve_api_key(active: dict[str, Any] | None = None) -> tuple[str, str]:
    """Returns (key, source) with source in db|env|file|none."""
    active = active or await get_active_settings()
    enc = active.get("api_key_enc") or ""
    if enc:
        try:
            k = decrypt_str(enc)
            if k:
                return k, "db"
        except Exception:
            log.warning("could not decrypt stored LLM api key")
    if settings.LLM_API_KEY:
        return settings.LLM_API_KEY.strip(), "env"
    k = _read_key_file()
    if k:
        return k, "file"
    return "", "none"


async def save_settings(data: dict[str, Any]) -> None:
    """data may include api_key: '' keep, '__clear__' remove, else replace."""
    update: dict[str, Any] = {"updated_at": datetime.now(timezone.utc)}
    for k in ("provider", "base_url", "model", "temperature", "max_tokens"):
        if data.get(k) is not None:
            update[k] = data[k]
    key = data.get("api_key")
    if key == "__clear__":
        update["api_key_enc"] = ""
    elif key:
        update["api_key_enc"] = encrypt_str(key.strip())
    await _col().update_one({"_id": "active"}, {"$set": update}, upsert=True)


_THINK_RE = re.compile(r"<think>.*?</think>", re.S | re.I)


def strip_think(text: str) -> str:
    text = _THINK_RE.sub("", text or "")
    if "</think>" in text.lower():  # opening tag swallowed by the provider
        text = re.split(r"</think>", text, flags=re.I)[-1]
    return text.strip()


def _headers(key: str) -> dict[str, str]:
    h = {"Content-Type": "application/json", "Accept": "application/json"}
    if key:
        h["Authorization"] = f"Bearer {key}"
    return h


def _http_reason(r: httpx.Response) -> str:
    detail = ""
    try:
        j = r.json()
        e = j.get("error", j.get("detail", j)) if isinstance(j, dict) else j
        detail = e.get("message") if isinstance(e, dict) else str(e)
    except Exception:
        detail = (r.text or "")[:200]
    hint = ""
    if r.status_code in (401, 403):
        hint = " — check API key in Settings"
    elif r.status_code == 404:
        hint = " — check base URL / model id in Settings"
    elif r.status_code == 429:
        hint = " — rate limited, retry shortly"
    return f"LLM request failed: {r.status_code} {r.reason_phrase}{hint}" + (f" ({str(detail)[:200]})" if detail else "")


async def _effective(override: dict[str, Any] | None) -> tuple[dict[str, Any], str]:
    active = await get_active_settings()
    ov = {k: v for k, v in (override or {}).items() if v is not None}
    eff = {**active, **{k: v for k, v in ov.items() if k != "api_key" and v != ""}}
    if "model" in ov:
        eff["model"] = ov["model"]
    if ov.get("api_key") and ov["api_key"] != "__clear__":
        key = ov["api_key"]
    else:
        key, _ = await resolve_api_key(active)
    if eff["provider"] == "ollama" and not ov.get("api_key"):
        key = ""
    return eff, key


async def chat(
    messages: list[dict[str, str]],
    *,
    temperature: float | None = None,
    max_tokens: int | None = None,
    override: dict[str, Any] | None = None,
) -> str:
    eff, key = await _effective(override)
    base = (eff.get("base_url") or "").rstrip("/")
    if not base:
        raise LLMError("LLM base URL is not configured — set it in Settings")
    if not eff.get("model"):
        raise LLMError("LLM model is not configured — pick a model in Settings")
    if PRESETS.get(eff["provider"], {}).get("needs_key") and not key:
        raise LLMError("No LLM API key configured — add one in Settings (or put it in the .key file)")
    payload = {
        "model": eff["model"],
        "messages": messages,
        "temperature": eff["temperature"] if temperature is None else temperature,
        "max_tokens": int(eff["max_tokens"] if max_tokens is None else max_tokens),
        "stream": False,
    }
    last: Exception | None = None
    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        for attempt in range(2):
            try:
                r = await client.post(f"{base}/chat/completions", json=payload, headers=_headers(key))
            except httpx.TimeoutException:
                last = LLMError("LLM request timed out — the model took too long to answer")
                continue
            except httpx.HTTPError as e:
                raise LLMError(f"LLM request failed: cannot reach {base} ({type(e).__name__}) — check base URL / that the server is running")
            if r.status_code in (429, 502, 503, 504) and attempt == 0:
                last = LLMError(_http_reason(r))
                await asyncio.sleep(1.5)
                continue
            if r.status_code >= 400:
                raise LLMError(_http_reason(r))
            try:
                choice = r.json()["choices"][0]
                text = choice["message"].get("content") or ""
                if not text and choice["message"].get("reasoning_content"):
                    raise LLMError("The model spent its whole token budget reasoning and produced no answer — "
                                   "raise max_tokens or choose a non-reasoning model in Settings")
            except LLMError:
                raise
            except Exception:
                raise LLMError("LLM returned an unexpected response format")
            text = strip_think(text)
            if not text:
                raise LLMError("LLM returned an empty response")
            return text
    raise last or LLMError("LLM request failed")


async def timed_test(override: dict[str, Any] | None = None) -> dict[str, Any]:
    t0 = time.perf_counter()
    try:
        reply = await chat(
            [{"role": "user", "content": "Reply with the single word: pong"}],
            temperature=0, max_tokens=32, override=override,
        )
        return {"ok": True, "latency_ms": int((time.perf_counter() - t0) * 1000), "reply": reply[:200]}
    except LLMError as e:
        return {"ok": False, "latency_ms": int((time.perf_counter() - t0) * 1000), "error": str(e)}


async def list_models(provider: str | None = None, base_url: str | None = None) -> list[str]:
    active = await get_active_settings()
    provider = provider or active["provider"]
    if base_url:
        base = base_url.rstrip("/")
    elif provider != active["provider"] and PRESETS.get(provider, {}).get("base_url"):
        base = PRESETS[provider]["base_url"]
    else:
        base = (active["base_url"] or "").rstrip("/")
    if not base:
        raise LLMError("Base URL is required to list models")
    key, _ = await resolve_api_key(active)
    if provider == "ollama":
        key = ""
    async with httpx.AsyncClient(timeout=30.0) as client:
        try:
            r = await client.get(f"{base}/models", headers=_headers(key))
            if r.status_code >= 400 and provider == "ollama":
                root = base[:-3] if base.endswith("/v1") else base
                r2 = await client.get(f"{root}/api/tags")
                if r2.status_code < 400:
                    return sorted(m["name"] for m in r2.json().get("models", []))
            if r.status_code >= 400:
                raise LLMError(_http_reason(r))
            data = r.json()
        except httpx.HTTPError as e:
            raise LLMError(f"Could not list models: cannot reach {base} ({type(e).__name__})")
    items = data.get("data", data.get("models", [])) if isinstance(data, dict) else data
    ids = [(m.get("id") or m.get("name")) if isinstance(m, dict) else str(m) for m in items]
    return sorted(i for i in ids if i)
