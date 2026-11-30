"""Admin LLM provider settings. The API key is never returned."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.ai import llm
from app.deps import require_role

router = APIRouter(prefix="/settings/llm", tags=["settings"])


class LLMSettingsIn(BaseModel):
    provider: str | None = None
    base_url: str | None = None
    model: str | None = None
    temperature: float | None = None
    max_tokens: int | None = None
    api_key: str | None = None  # "" keep, "__clear__" remove


async def _public() -> dict:
    s = await llm.get_active_settings()
    _, source = await llm.resolve_api_key(s)
    return {
        "provider": s["provider"],
        "base_url": s["base_url"],
        "model": s["model"],
        "temperature": s["temperature"],
        "max_tokens": s["max_tokens"],
        "api_key_set": source != "none",
        "api_key_source": source,
        "presets": {k: dict(v) for k, v in llm.PRESETS.items()},
    }


@router.get("")
async def get_settings(admin: dict = Depends(require_role("admin"))):
    return await _public()


@router.put("")
async def put_settings(body: LLMSettingsIn, admin: dict = Depends(require_role("admin"))):
    if body.provider is not None and body.provider not in llm.PRESETS:
        raise HTTPException(400, f"Unknown provider '{body.provider}'")
    if body.temperature is not None and not 0 <= body.temperature <= 2:
        raise HTTPException(400, "temperature must be between 0 and 2")
    if body.max_tokens is not None and not 16 <= body.max_tokens <= 32000:
        raise HTTPException(400, "max_tokens must be between 16 and 32000")
    await llm.save_settings(body.model_dump())
    return await _public()


@router.post("/test")
async def test_settings(body: LLMSettingsIn | None = None, admin: dict = Depends(require_role("admin"))):
    override = body.model_dump() if body else None
    return await llm.timed_test(override)


@router.get("/models")
async def get_models(provider: str | None = None, base_url: str | None = None,
                     admin: dict = Depends(require_role("admin"))):
    try:
        return {"models": await llm.list_models(provider, base_url)}
    except llm.LLMError as e:
        raise HTTPException(502, str(e))
