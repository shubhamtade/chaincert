from fastapi import APIRouter
from ..db import get_db

router = APIRouter(tags=["stats"])


@router.get("/stats")
async def stats():
    db = get_db()
    return {"issued": await db.certificates.count_documents({}), "verified": await db.verifications.count_documents({}),
            "revoked": await db.certificates.count_documents({"revoked_at": {"$ne": None}}),
            "issuers": await db.issuers.count_documents({"active": True})}
