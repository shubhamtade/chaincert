"""Senior-led multi-agent turn orchestration."""
from __future__ import annotations

import asyncio
import logging
import time
from datetime import datetime, timezone
from typing import Any

from bson import ObjectId

from app.ai import knowledge, llm, memory
from app.ai.agents import AGENTS, SPECIALISTS, system_prompt
from app.db import get_db

log = logging.getLogger("chaincert.orchestrator")

HISTORY_LIMIT = 12
SPECIALIST_CONTEXT = 4
MAX_DELEGATES = 3


def _now():
    return datetime.now(timezone.utc)


def serialize_message(m: dict) -> dict:
    return {
        "id": str(m["_id"]),
        "role": m["role"],
        "content": m["content"],
        "agent_id": m.get("agent_id"),
        "trace": m.get("trace"),
        "created_at": memory.iso(m.get("created_at")),
    }


async def project_status() -> str:
    db = get_db()
    parts: list[str] = []
    try:
        certs = await db["certificates"].count_documents({})
        revoked = await db["certificates"].count_documents({"revoked_at": {"$nin": [None, 0]}})
        issuers = await db["issuers"].count_documents({"active": True})
        verifs = await db["verifications"].count_documents({})
        parts.append(f"{certs} certificates issued ({revoked} revoked), {issuers} active issuers, {verifs} verifications recorded")
    except Exception as e:  # pragma: no cover
        parts.append(f"(db counts unavailable: {type(e).__name__})")
    try:
        from app.services.chain import get_chain

        ch = get_chain()
        parts.append(f"chain mode: {ch.mode}, chain id {ch.chain_id}, contract {ch.contract_address}")
    except Exception:
        parts.append("chain mode: unknown")
    try:
        s = await llm.get_active_settings()
        parts.append(f"assistant LLM: {s['provider']} / {s['model']}")
    except Exception:
        pass
    return "LIVE PROJECT STATUS: " + "; ".join(parts)


def _knowledge_block(agent_id: str, query: str, k: int = 4) -> str:
    chunks = knowledge.retrieve(query, k=k, prefer_sections=AGENTS[agent_id]["sections"])
    if not chunks:  # fall back to the opening of the agent's preferred sections
        chunks = knowledge.sections_for(agent_id)[:2]
    return ("RELEVANT PROJECT DOCUMENTATION:\n" + (knowledge.format_chunks(chunks) or "(none)")
            + "\n\nCODEBASE MAP (real files and their top-level functions; auto-generated):\n" + knowledge.codebase_map()
            + "\n\nGROUNDING RULE: only cite files, functions, env vars and libraries that appear in the codebase map or "
              "the documentation above. If something is not implemented yet, say so explicitly and propose it as a next "
              "step instead of describing it as existing.")


def _chat_text(history: list[dict], n: int) -> str:
    lines = [f"{m['role'].upper()}: {m['content'][:600]}" for m in history[-n:]]
    return "\n".join(lines) or "(no earlier messages)"


async def _planner(content: str, history: list[dict], summary: str, status: str) -> tuple[list[dict], str, int]:
    t0 = time.perf_counter()
    team = "\n".join(f"- {a}: {AGENTS[a]['title']} - {AGENTS[a]['description']}" for a in SPECIALISTS)
    mems = memory.format_memories(await memory.get_memories("senior", content, 6))
    sys = (
        system_prompt("senior")
        + f"\n\n{status}\n\nYOUR MEMORIES:\n{mems}\n\n"
        "PLANNING STEP. Decide which specialists (0 to 3) should investigate before you answer. You lead a team: for any "
        "substantive question about the project (design, code, security, testing, deployment, features, bugs, planning) "
        "delegate to the 1-3 most relevant specialists with a specific task each - e.g. security questions always include "
        "'security', testing questions 'qa', contract questions 'contracts'. Delegate to nobody ONLY for greetings, "
        "thanks, or trivial follow-ups that the chat already answers. "
        f"Available specialists:\n{team}\n"
        'Respond with ONLY strict JSON: {"delegate":[{"agent":"<id>","task":"<specific task for that specialist>"}]}. '
        'Use {"delegate":[]} for none.'
    )
    user = f"Session summary: {summary or '(none)'}\nRecent chat:\n{_chat_text(history, SPECIALIST_CONTEXT)}\n\nUSER MESSAGE:\n{content}"
    raw = ""
    delegates: list[dict] = []
    try:
        raw = await llm.chat([{"role": "system", "content": sys}, {"role": "user", "content": user}],
                             temperature=0.1, max_tokens=500)
        data = memory.extract_json(raw)
        seen = set()
        for d in (data or {}).get("delegate", []) if isinstance(data, dict) else []:
            if isinstance(d, dict) and d.get("agent") in SPECIALISTS and d["agent"] not in seen and str(d.get("task", "")).strip():
                seen.add(d["agent"])
                delegates.append({"agent": d["agent"], "task": str(d["task"]).strip()[:800]})
        delegates = delegates[:MAX_DELEGATES]
    except llm.LLMError as e:
        log.warning("planner failed: %s", e)
        raw = f"planner failed: {e}"
    return delegates, raw, int((time.perf_counter() - t0) * 1000)


async def _specialist(agent_id: str, task: str, content: str, history: list[dict]) -> dict:
    t0 = time.perf_counter()
    entry = {"kind": "specialist", "agent_id": agent_id, "agent_name": AGENTS[agent_id]["name"], "task": task, "output": "", "ms": 0}
    try:
        mems = memory.format_memories(await memory.get_memories(agent_id, f"{task} {content}", 12))
        sys = (
            f"{system_prompt(agent_id)}\n\nYOUR MEMORIES (durable notes from earlier work):\n{mems}\n\n"
            f"{_knowledge_block(agent_id, task + ' ' + content)}\n\n"
            "You are reporting to the Senior Developer. Answer the task thoroughly but concisely (aim under 350 words); "
            "your report will be merged into the final answer."
        )
        user = (f"TASK FROM SENIOR DEVELOPER:\n{task}\n\nORIGINAL USER QUESTION:\n{content}\n\n"
                f"RECENT CHAT:\n{_chat_text(history, SPECIALIST_CONTEXT)}")
        entry["output"] = await llm.chat([{"role": "system", "content": sys}, {"role": "user", "content": user}],
                                         temperature=0.3, max_tokens=900)
    except Exception as e:
        entry["error"] = str(e)
        entry["output"] = f"(specialist unavailable: {e})"
        log.warning("specialist %s failed: %s", agent_id, e)
    entry["ms"] = int((time.perf_counter() - t0) * 1000)
    return entry


def _history_messages(history: list[dict]) -> list[dict]:
    return [{"role": m["role"], "content": m["content"]} for m in history[-HISTORY_LIMIT:]]


async def run_turn(user: dict, session_id: str, content: str, mode: str = "auto") -> tuple[dict, dict]:
    """Runs one chat turn. Returns (user_message, assistant_message), both serialized and persisted."""
    mode = (mode or "auto").strip()
    if mode != "auto" and mode not in AGENTS:
        raise ValueError(f"Unknown mode '{mode}'. Use 'auto' or one of: {', '.join(AGENTS)}")
    db = get_db()
    sess = await db["chat_sessions"].find_one({"_id": ObjectId(session_id)})
    if not sess:
        raise LookupError("session not found")
    hist_docs = await db["chat_messages"].find({"session_id": session_id}).sort("created_at", 1).to_list(length=500)
    history = [{"role": m["role"], "content": m["content"]} for m in hist_docs]
    summary = sess.get("summary") or ""
    status = await project_status()
    trace: list[dict] = []
    t_all = time.perf_counter()

    if mode == "auto":
        delegates, plan_raw, plan_ms = await _planner(content, history, summary, status)
        trace.append({"kind": "plan", "agent_id": "senior", "agent_name": AGENTS["senior"]["name"],
                      "task": "Plan delegation", "output": ("Delegating to: " + ", ".join(d["agent"] for d in delegates)) if delegates
                      else "No delegation needed - answering directly.", "ms": plan_ms})
        reports: list[dict] = []
        if delegates:
            reports = list(await asyncio.gather(*[_specialist(d["agent"], d["task"], content, history) for d in delegates]))
            trace.extend(reports)
        final_agent = "senior"
        team_block = ""
        ok_reports = [r for r in reports if not r.get("error")]
        if ok_reports:
            team_block = "\n\nSPECIALIST REPORTS (from your team; verify, merge and cite them by role):\n" + "\n\n".join(
                f"### {r['agent_name']} (task: {r['task']})\n{r['output']}" for r in ok_reports)
        failed = [r for r in reports if r.get("error")]
        if failed:
            team_block += "\n\nNOTE: these specialists failed and gave no report: " + ", ".join(r["agent_id"] for r in failed) + \
                ". Mention briefly that their input is missing."
        t0 = time.perf_counter()
        mems = memory.format_memories(await memory.get_memories("senior", content, 12))
        sys = (
            f"{system_prompt('senior')}\n\n{status}\n\nYOUR MEMORIES:\n{mems}\n\n"
            f"SESSION SUMMARY: {summary or '(none yet)'}\n\n{_knowledge_block('senior', content)}{team_block}\n\n"
            "Now write the final answer to the user in Markdown. Be direct, integrate specialist input, and end with "
            "concrete next steps when appropriate."
        )
        answer = await llm.chat([{"role": "system", "content": sys}, *_history_messages(history),
                                 {"role": "user", "content": content}], temperature=0.3, max_tokens=1800)
        trace.append({"kind": "final", "agent_id": "senior", "agent_name": AGENTS["senior"]["name"],
                      "task": "Synthesize final answer", "output": "", "ms": int((time.perf_counter() - t0) * 1000)})
    else:
        final_agent = mode
        t0 = time.perf_counter()
        mems = memory.format_memories(await memory.get_memories(mode, content, 12))
        extra = f"\n\n{status}" if mode == "senior" else ""
        sys = (
            f"{system_prompt(mode)}{extra}\n\nYOUR MEMORIES:\n{mems}\n\nSESSION SUMMARY: {summary or '(none yet)'}\n\n"
            f"{_knowledge_block(mode, content)}\n\nAnswer the user directly in Markdown."
        )
        answer = await llm.chat([{"role": "system", "content": sys}, *_history_messages(history),
                                 {"role": "user", "content": content}], temperature=0.3, max_tokens=1800)
        trace.append({"kind": "direct", "agent_id": mode, "agent_name": AGENTS[mode]["name"], "task": "Direct answer",
                      "output": "", "ms": int((time.perf_counter() - t0) * 1000)})

    # the final/direct entries carry timing only (the answer itself is the message content)
    now = _now()
    u = {"session_id": session_id, "role": "user", "content": content, "agent_id": None, "created_at": now}
    r = await db["chat_messages"].insert_one(u)
    u["_id"] = r.inserted_id
    a = {"session_id": session_id, "role": "assistant", "content": answer, "agent_id": final_agent, "trace": trace,
         "created_at": _now(), "total_ms": int((time.perf_counter() - t_all) * 1000)}
    r = await db["chat_messages"].insert_one(a)
    a["_id"] = r.inserted_id
    prev = sess.get("message_count", 0)
    upd: dict[str, Any] = {"message_count": prev + 2, "updated_at": _now()}
    if prev == 0 or not sess.get("title") or sess.get("title") in ("New chat", "New conversation"):
        upd["title"] = content.strip().replace("\n", " ")[:60]
    await db["chat_sessions"].update_one({"_id": sess["_id"]}, {"$set": upd})
    return serialize_message(u), serialize_message(a)


async def after_turn(session_id: str, user_msg: str, answer: str, trace: list[dict], mode: str, prev_count: int) -> None:
    """Background work: memory extraction + periodic session summary. Never raises."""
    try:
        involved = ["senior"] if mode == "auto" else [mode]
        n = await memory.extract_and_store(session_id, user_msg, answer, trace, involved)
        log.info("memory: stored/updated %d notes for session %s", n, session_id)
    except Exception:
        log.exception("memory extraction failed")
    try:
        await memory.maybe_update_summary(session_id, prev_count, prev_count + 2)
    except Exception:
        log.exception("summary update failed")
