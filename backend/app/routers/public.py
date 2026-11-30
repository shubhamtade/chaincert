from fastapi import APIRouter, HTTPException
from ..db import get_db
from ..services.chain import get_chain

router = APIRouter(tags=["public"])


@router.get("/public/lookup/{human_id}")
async def lookup(human_id: str):
    c = await get_db().certificates.find_one({"human_id": human_id.strip().upper()})
    if not c:
        raise HTTPException(404, "Certificate not found")
    return {"human_id": c["human_id"], "cert_id": c["cert_id"], "issuer_address": c["issuer_address"],
            "chain_id": c.get("chain_id") or get_chain().chain_id, "cid": c["cid"],
            "contract_address": c.get("contract_address")}
