from fastapi import APIRouter
from pydantic import BaseModel, Field
from ..db import get_db
from ..services.verification import verify_certificate

router = APIRouter(tags=["verify"])


class FileIn(BaseModel):
    file_hash: str = Field(pattern=r"^0x[0-9a-fA-F]{64}$")
    human_id: str | None = None


@router.post("/verify/file")
async def verify_file(body: FileIn):
    db = get_db()
    fh = body.file_hash.lower()
    hid = body.human_id.strip().upper() if body.human_id else None
    doc = await db.certificates.find_one({"human_id": hid}) if hid else await db.certificates.find_one({"file_hash": fh})
    res = await verify_certificate(db, doc, "pdf", file_hash=fh, human_id=hid)
    if res["status"] == "not_found" and not hid:
        res["message"] = "No certificate matches this file. It may have been altered, re-saved, or was not issued via ChainCert."
    return res


@router.get("/verify/{human_id}")
async def verify_id(human_id: str, method: str = "id"):
    if method not in ("id", "qr"):
        method = "id"
    db = get_db()
    hid = human_id.strip().upper()
    doc = await db.certificates.find_one({"human_id": hid})
    return await verify_certificate(db, doc, method, human_id=hid)
