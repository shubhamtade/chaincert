"""Growing per-agent memory + chat session summaries."""
from __future__ import annotations

import difflib
import json
import logging
import re
from datetime import datetime, timezone
from typing import Any

from bson import ObjectId

from app.ai import llm
from app.ai.agents import AGENTS
from app.ai.knowledge import tokenize
from app.db import get_db

log = logging.getLogger("chaincert.memory")

CAP_PER_AGENT = 300
DEDUPE_RATIO = 0.82
KINDS = {"fact", "decision", "preference", "todo"}


def _mem():
    return get_db()["agent_memories"]


def _now():
    return datetime.now(timezone.utc)


async def init() -> None:
    db = get_db()
    await _mem().create_index([("agent_id", 1), ("updated_at", -1)])
    await db["chat_sessions"].create_index([("user_id", 1), ("updated_at", -1)])
    await db["chat_messages"].create_index([("session_id", 1), ("created_at", 1)])


def iso(dt):
    """Mongo returns naive UTC datetimes; emit explicit-UTC ISO strings."""
    if isinstance(dt, datetime):
        return (dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt).isoformat().replace("+00:00", "Z")
    return dt


def serialize(d: dict) -> dict:
    return {
        "id": str(d["_id"]),
        "agent_id": d["agent_id"],
        "text": d["text"],
        "kind": d.get("kind", "fact"),
        "importance": d.get("importance", 3),
        "hits": d.get("hits", 0),
        "created_at": iso(d.get("created_at")),
        "updated_at": iso(d.get("updated_at")),
    }


def extract_json(text: str) -> Any | None:
    """Robustly pull the first JSON object out of LLM output."""
    if not text:
        return None
    t = re.sub(r"```(?:json)?", "", text, flags=re.I)
    start = t.find("{")
    while start != -1:
        depth, in_str, esc = 0, False, False
        for i in range(start, len(t)):
            ch = t[i]
            if in_str:
                if esc:
                    esc = False
                elif ch == "\\":
                    esc = True
                elif ch == '"':
                    in_str = False
                continue
            if ch == '"':
                in_str = True
            elif ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    try:
                        return json.loads(t[start : i + 1])
                    except Exception:
                        break
        start = t.find("{", start + 1)
    return None


async def count_by_agent() -> dict[str, int]:
    out = {a: 0 for a in AGENTS}
    async for r in _mem().aggregate([{"$group": {"_id": "$agent_id", "n": {"$sum": 1}}}]):
        out[r["_id"]] = r["n"]
    return out


async def list_memories(agent_id: str, limit: int = 500) -> list[dict]:
    cur = _mem().find({"agent_id": agent_id}).sort([("importance", -1), ("updated_at", -1)]).limit(limit)
    return [serialize(d) async for d in cur]


async def delete_memory(mem_id: str) -> bool:
    try:
        oid = ObjectId(mem_id)
    except Exception:
        return False
    r = await _mem().delete_one({"_id": oid})
    return r.deleted_count > 0


async def get_memories(agent_id: str, query: str, limit: int = 12) -> list[dict]:
    """score = keyword overlap + 0.3*importance + recency bonus."""
    docs = await _mem().find({"agent_id": agent_id}).to_list(length=CAP_PER_AGENT + 50)
    if not docs:
        return []
    q = set(tokenize(query))
    now = _now()
    scored = []
    for d in docs:
        overlap = len(q & set(tokenize(d["text"])))
        upd = d.get("updated_at") or now
        if upd.tzinfo is None:
            upd = upd.replace(tzinfo=timezone.utc)
        age_days = max(0.0, (now - upd).total_seconds() / 86400)
        recency = 1.0 / (1.0 + age_days)
        scored.append((overlap + 0.3 * d.get("importance", 3) + recency, d))
    scored.sort(key=lambda x: -x[0])
    return [serialize(d) for _, d in scored[:limit]]


def format_memories(mems: list[dict]) -> str:
    if not mems:
        return "(no memories yet)"
    return "\n".join(f"- [{m['kind']}, importance {m['importance']}] {m['text']}" for m in mems)


async def add_memory(
    agent_id: str, text: str, kind: str = "fact", importance: int = 3, source_session: str | None = None
) -> dict | None:
    text = (text or "").strip()
    if agent_id not in AGENTS or len(text) < 8:
        return None
    text = text[:600]
    kind = kind if kind in KINDS else "fact"
    try:
        importance = max(1, min(5, int(importance)))
    except Exception:
        importance = 3
    existing = await _mem().find({"agent_id": agent_id}).to_list(length=CAP_PER_AGENT + 50)
    low = text.lower()
    for d in existing:
        if difflib.SequenceMatcher(None, low, d["text"].lower()).ratio() >= DEDUPE_RATIO:
            upd = {"hits": d.get("hits", 0) + 1, "updated_at": _now(),
                   "importance": max(importance, d.get("importance", 3))}
            if len(text) > len(d["text"]):
                upd["text"] = text
            await _mem().update_one({"_id": d["_id"]}, {"$set": upd})
            d.update(upd)
            return serialize(d)
    now = _now()
    doc = {"agent_id": agent_id, "text": text, "kind": kind, "importance": importance, "hits": 0,
           "source_session": source_session, "created_at": now, "updated_at": now}
    r = await _mem().insert_one(doc)
    doc["_id"] = r.inserted_id
    # cap: drop lowest importance, then oldest
    total = len(existing) + 1
    if total > CAP_PER_AGENT:
        victims = await _mem().find({"agent_id": agent_id}, {"_id": 1}).sort(
            [("importance", 1), ("updated_at", 1)]).limit(total - CAP_PER_AGENT).to_list(length=None)
        if victims:
            await _mem().delete_many({"_id": {"$in": [v["_id"] for v in victims]}})
    return serialize(doc)


EXTRACT_SYSTEM = (
    "You maintain long-term memory for a team of AI engineering agents on the ChainCert project. "
    "The team should get smarter every turn, so for EVERY agent id provided write 1-3 notes it should remember: "
    "project facts it learned or confirmed (with concrete file/function names), decisions made, user preferences, "
    "open todos / gaps discovered, and what the user is currently interested in (kind 'preference'). "
    "Skip only pure greetings. Each note is one self-contained, specific sentence (max 40 words) useful in a future "
    "conversation - never vague like 'the user asked a question'. "
    "Respond with ONLY a JSON object, no prose, no code fences, mapping agent id to a list of notes: "
    '{"senior":[{"text":"...","kind":"fact|decision|preference|todo","importance":1-5}],"backend":[...]}. '
    "Use only the agent ids provided."
)


async def extract_and_store(
    session_id: str, user_msg: str, final_answer: str, trace: list[dict], involved: list[str] | None = None
) -> int:
    ids = list(involved) if involved else ["senior"]
    for e in trace or []:
        if e.get("kind") != "plan" and e.get("agent_id") in AGENTS and e["agent_id"] not in ids:
            ids.append(e["agent_id"])
    ids = [i for i in ids if i in AGENTS]
    reports = "\n\n".join(
        f"[{e['agent_id']} report]\n{(e.get('output') or '')[:1200]}"
        for e in (trace or []) if e.get("kind") != "plan" and e.get("output") and not e.get("error")
    )
    prompt = (
        f"Agents involved: {', '.join(ids)}\n\nUSER MESSAGE:\n{user_msg[:2000]}\n\n"
        f"{reports}\n\nFINAL ANSWER:\n{final_answer[:3000]}"
    )
    try:
        raw = await llm.chat(
            [{"role": "system", "content": EXTRACT_SYSTEM}, {"role": "user", "content": prompt}],
            temperature=0.1, max_tokens=1400,
        )
    except llm.LLMError as e:
        log.warning("memory extraction skipped: %s", e)
        return 0
    data = extract_json(raw)
    if not isinstance(data, dict):
        log.warning("memory extraction: no JSON object in model output (%d chars)", len(raw or ""))
        return 0
    stored = 0
    for aid, notes in data.items():
        if aid not in ids or not isinstance(notes, list):
            continue
        for n in notes[:5]:
            if isinstance(n, str):
                n = {"text": n}
            if not isinstance(n, dict):
                continue
            if await add_memory(aid, str(n.get("text", "")), str(n.get("kind", "fact")),
                                n.get("importance", 3), session_id):
                stored += 1
    return stored


SUMMARY_EVERY = 10


async def maybe_update_summary(session_id: str, prev_count: int, new_count: int) -> bool:
    """Regenerate chat_sessions.summary each time the message count crosses a multiple of 10."""
    if new_count // SUMMARY_EVERY <= prev_count // SUMMARY_EVERY:
        return False
    db = get_db()
    sess = await db["chat_sessions"].find_one({"_id": ObjectId(session_id)})
    if not sess:
        return False
    msgs = await db["chat_messages"].find({"session_id": session_id}).sort("created_at", 1).to_list(length=200)
    convo = "\n".join(f"{m['role'].upper()}: {m['content'][:700]}" for m in msgs[-40:])
    prev = sess.get("summary") or ""
    try:
        summary = await llm.chat(
            [
                {"role": "system", "content": "You write compact running summaries of engineering chats about the ChainCert project. "
                 "Output a dense summary (max 150 words) of topics discussed, decisions made, user goals and open items. No preamble."},
                {"role": "user", "content": f"Previous summary:\n{prev or '(none)'}\n\nConversation:\n{convo}"},
            ],
            temperature=0.2, max_tokens=400,
        )
    except llm.LLMError as e:
        log.warning("summary update skipped: %s", e)
        return False
    await db["chat_sessions"].update_one({"_id": sess["_id"]}, {"$set": {"summary": summary.strip()}})
    return True
