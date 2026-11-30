from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, EmailStr
from web3 import Web3
from ..db import get_db
from ..security import hash_password
from ..services.serialize import iso

router = APIRouter(tags=["issuers"])


async def issuer_out(db, i: dict, extra=False) -> dict:
    o = {"address": i["address"], "name": i["name"], "website": i.get("website"), "logo_url": i.get("logo_url"),
         "active": bool(i.get("active")), "added_at": iso(i.get("added_at")),
         "certificate_count": await db.certificates.count_documents({"issuer_address": i["address"]})}
    if extra:
        u = await db.users.find_one({"_id": i.get("user_id")}) if i.get("user_id") else None
        o["user_email"] = u["email"] if u else None
    return o


class RequestIn(BaseModel):
    org_name: str
    contact_name: str
    email: EmailStr
    website: str = ""
    note: str = ""
    password: str


@router.get("/issuers")
async def list_issuers():
    db = get_db()
    return [await issuer_out(db, i) async for i in db.issuers.find({"active": True}).sort("name", 1)]


@router.get("/issuers/{address}")
async def get_issuer(address: str):
    db = get_db()
    try:
        address = Web3.to_checksum_address(address)
    except Exception:
        raise HTTPException(400, "Invalid address")
    i = await db.issuers.find_one({"address": address})
    if not i:
        raise HTTPException(404, "Issuer not found")
    return await issuer_out(db, i)


@router.post("/issuers/requests")
async def apply(body: RequestIn):
    db = get_db()
    email = body.email.lower()
    if len(body.password) < 6:
        raise HTTPException(422, "Password must be at least 6 characters")
    if not body.org_name.strip():
        raise HTTPException(422, "Organisation name is required")
    if await db.users.find_one({"email": email}):
        raise HTTPException(409, "An account with this email already exists")
    if await db.issuer_requests.find_one({"email": email, "status": "pending"}):
        raise HTTPException(409, "An application with this email is already pending")
    r = await db.issuer_requests.insert_one({
        "org_name": body.org_name.strip(), "contact_name": body.contact_name.strip(), "email": email,
        "website": body.website.strip(), "note": body.note.strip(), "password_hash": hash_password(body.password),
        "status": "pending", "created_at": datetime.now(timezone.utc), "reviewed_at": None})
    return {"id": str(r.inserted_id), "status": "pending"}
