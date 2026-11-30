"""AI assistant endpoints: agents, chat sessions, messages, agent memories."""
from __future__ import annotations

from datetime import datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, Field

from app.ai import llm, memory, orchestrator
from app.ai.agents import AGENT_ORDER, AGENTS, public_info
from app.db import get_db
from app.deps import get_current_user

router = APIRouter(prefix="/assistant", tags=["assistant"])


class SessionCreate(BaseModel):
    title: str | None = None


class MessageIn(BaseModel):
    content: str = Field(min_length=1, max_length=8000)
    mode: str = "auto"


class MemoryIn(BaseModel):
    text: str = Field(min_length=3, max_length=600)
    kind: str = "fact"
    importance: int = Field(default=3, ge=1, le=5)


def _sess(d: dict) -> dict:
    return {
        "id": str(d["_id"]),
        "title": d.get("title") or "New chat",
        "summary": d.get("summary") or "",
        "message_count": d.get("message_count", 0),
        "created_at": memory.iso(d.get("created_at")),
        "updated_at": memory.iso(d.get("updated_at")),
    }


async def _own_session(session_id: str, user: dict) -> dict:
    try:
        oid = ObjectId(session_id)
    except Exception:
        raise HTTPException(404, "Session not found")
    s = await get_db()["chat_sessions"].find_one({"_id": oid, "user_id": user["id"]})
    if not s:
        raise HTTPException(404, "Session not found")
    return s


def _check_agent(agent_id: str) -> None:
    if agent_id not in AGENTS:
        raise HTTPException(404, f"Unknown agent '{agent_id}'")


@router.get("/agents")
async def list_agents(user: dict = Depends(get_current_user)):
    counts = await memory.count_by_agent()
    return [{**public_info(a), "memory_count": counts.get(a, 0)} for a in AGENT_ORDER]


@router.get("/sessions")
async def list_sessions(user: dict = Depends(get_current_user)):
    cur = get_db()["chat_sessions"].find({"user_id": user["id"]}).sort("updated_at", -1).limit(200)
    return [_sess(d) async for d in cur]


@router.post("/sessions")
async def create_session(body: SessionCreate | None = None, user: dict = Depends(get_current_user)):
    now = datetime.now(timezone.utc)
    doc = {"user_id": user["id"], "title": ((body.title if body else None) or "New chat")[:60], "summary": "",
           "message_count": 0, "created_at": now, "updated_at": now}
    r = await get_db()["chat_sessions"].insert_one(doc)
    doc["_id"] = r.inserted_id
    return _sess(doc)


@router.delete("/sessions/{session_id}")
async def delete_session(session_id: str, user: dict = Depends(get_current_user)):
    s = await _own_session(session_id, user)
    db = get_db()
    await db["chat_messages"].delete_many({"session_id": session_id})
    await db["chat_sessions"].delete_one({"_id": s["_id"]})
    return {"ok": True}


@router.get("/sessions/{session_id}")
async def get_session(session_id: str, user: dict = Depends(get_current_user)):
    s = await _own_session(session_id, user)
    msgs = await get_db()["chat_messages"].find({"session_id": session_id}).sort("created_at", 1).to_list(length=1000)
    return {"session": _sess(s), "messages": [orchestrator.serialize_message(m) for m in msgs]}


@router.post("/sessions/{session_id}/messages")
async def send_message(session_id: str, body: MessageIn, background: BackgroundTasks, user: dict = Depends(get_current_user)):
    s = await _own_session(session_id, user)
    mode = body.mode.strip() or "auto"
    if mode != "auto" and mode not in AGENTS:
        raise HTTPException(400, f"Unknown mode '{mode}'. Use 'auto' or one of: {', '.join(AGENT_ORDER)}")
    try:
        u, a = await orchestrator.run_turn(user, session_id, body.content.strip(), mode)
    except llm.LLMError as e:
        raise HTTPException(502, str(e))
    background.add_task(orchestrator.after_turn, session_id, u["content"], a["content"], a.get("trace") or [], mode,
                        s.get("message_count", 0))
    return {"user_message": u, "assistant_message": a}


@router.get("/agents/{agent_id}/memories")
async def agent_memories(agent_id: str, user: dict = Depends(get_current_user)):
    _check_agent(agent_id)
    return await memory.list_memories(agent_id)


@router.post("/agents/{agent_id}/memories")
async def add_agent_memory(agent_id: str, body: MemoryIn, user: dict = Depends(get_current_user)):
    _check_agent(agent_id)
    kind = body.kind if body.kind in memory.KINDS else "fact"
    m = await memory.add_memory(agent_id, body.text, kind, body.importance, None)
    if not m:
        raise HTTPException(400, "Memory text is too short")
    return m


@router.delete("/memories/{memory_id}")
async def delete_memory(memory_id: str, user: dict = Depends(get_current_user)):
    if not await memory.delete_memory(memory_id):
        raise HTTPException(404, "Memory not found")
    return {"ok": True}
