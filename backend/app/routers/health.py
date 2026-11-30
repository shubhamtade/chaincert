from fastapi import APIRouter
from ..config import settings
from ..db import get_db
from ..services import ipfs
from ..services.chain import get_chain

router = APIRouter(tags=["health"])


@router.get("/health")
async def health():
    db = get_db()
    try:
        await db.command("ping")
        db_ok = True
    except Exception:
        db_ok = False
    try:
        info = await get_chain().info()
        chain = {"mode": info["mode"], "connected": info["connected"], "chain_id": info["chain_id"],
                 "contract_address": info["contract_address"]}
    except Exception:
        chain = {"mode": None, "connected": False, "chain_id": settings.CHAIN_ID, "contract_address": None}
    llm = {"provider": settings.LLM_PROVIDER, "model": settings.LLM_MODEL}
    try:
        s = await db.llm_settings.find_one({"_id": "active"})
        if s:
            llm = {"provider": s.get("provider") or llm["provider"], "model": s.get("model") or llm["model"]}
    except Exception:
        pass
    return {"api": "ok", "db": db_ok, "chain": chain, "ipfs": ipfs.mode(), "llm": llm}
