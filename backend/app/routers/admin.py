from datetime import datetime, timezone
from bson import ObjectId
from eth_account import Account
from fastapi import APIRouter, Depends, HTTPException
from web3 import Web3
from ..db import get_db
from ..deps import require_role
from ..services import ipfs
from ..services.chain import ChainError, get_chain
from ..services.crypto import encrypt_str
from ..services.serialize import iso
from .issuers import issuer_out

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_role("admin"))])


def req_out(r):
    return {"id": str(r["_id"]), "org_name": r["org_name"], "contact_name": r["contact_name"], "email": r["email"],
            "website": r.get("website"), "note": r.get("note"), "status": r["status"], "created_at": iso(r["created_at"])}


def _oid(s):
    try:
        return ObjectId(s)
    except Exception:
        raise HTTPException(404, "Request not found")


@router.get("/requests")
async def requests(status: str | None = "pending"):
    q = {"status": status} if status and status != "all" else {}
    return [req_out(r) async for r in get_db().issuer_requests.find(q).sort("created_at", -1)]


@router.post("/requests/{rid}/approve")
async def approve(rid: str):
    db, chain = get_db(), get_chain()
    r = await db.issuer_requests.find_one({"_id": _oid(rid)})
    if not r:
        raise HTTPException(404, "Request not found")
    if r["status"] != "pending":
        raise HTTPException(409, f"Request already {r['status']}")
    if await db.users.find_one({"email": r["email"]}):
        raise HTTPException(409, "A user with this email already exists")
    acct = Account.create()
    try:
        meta_cid = await ipfs.pin_json({"name": r["org_name"], "website": r.get("website")}, "issuer.json")
        await chain.fund(acct.address)
        tx = await chain.add_issuer(acct.address, r["org_name"], meta_cid)
    except ChainError as e:
        raise HTTPException(400, e.message)
    now = datetime.now(timezone.utc)
    u = await db.users.insert_one({"email": r["email"], "name": r["contact_name"], "password_hash": r["password_hash"],
                                   "role": "issuer", "issuer_address": acct.address, "created_at": now})
    issuer = {"address": acct.address, "name": r["org_name"], "website": r.get("website"), "logo_url": None, "active": True,
              "added_at": now, "added_tx": tx["tx_hash"], "enc_private_key": encrypt_str("0x" + acct.key.hex().removeprefix("0x")),
              "user_id": u.inserted_id}
    await db.issuers.insert_one(issuer)
    await db.issuer_requests.update_one({"_id": r["_id"]}, {"$set": {"status": "approved", "reviewed_at": now}})
    await db.outbox.insert_one({"to": r["email"], "subject": "Your ChainCert issuer application was approved",
                                "body": f"Hello {r['contact_name']}, {r['org_name']} is now an approved issuer. You can log in.",
                                "created_at": now})
    return {"issuer": await issuer_out(db, issuer, True), "tx_hash": tx["tx_hash"]}


@router.post("/requests/{rid}/reject")
async def reject(rid: str):
    db = get_db()
    r = await db.issuer_requests.find_one({"_id": _oid(rid)})
    if not r:
        raise HTTPException(404, "Request not found")
    if r["status"] != "pending":
        raise HTTPException(409, f"Request already {r['status']}")
    await db.issuer_requests.update_one({"_id": r["_id"]}, {"$set": {"status": "rejected", "reviewed_at": datetime.now(timezone.utc)}})
    return {"ok": True}


@router.get("/issuers")
async def all_issuers():
    db = get_db()
    return [await issuer_out(db, i, True) async for i in db.issuers.find({}).sort("added_at", -1)]


@router.post("/issuers/{address}/remove")
async def remove_issuer(address: str):
    db = get_db()
    try:
        address = Web3.to_checksum_address(address)
    except Exception:
        raise HTTPException(400, "Invalid address")
    i = await db.issuers.find_one({"address": address})
    if not i:
        raise HTTPException(404, "Issuer not found")
    try:
        tx = await get_chain().remove_issuer(address)
    except ChainError as e:
        raise HTTPException(400, e.message)
    await db.issuers.update_one({"address": address}, {"$set": {"active": False, "removed_at": datetime.now(timezone.utc)}})
    return {"tx_hash": tx["tx_hash"]}


@router.post("/pause")
async def pause():
    try:
        tx = await get_chain().pause()
    except ChainError as e:
        raise HTTPException(400, e.message)
    return {"paused": True, "tx_hash": tx["tx_hash"]}


@router.post("/unpause")
async def unpause():
    try:
        tx = await get_chain().unpause()
    except ChainError as e:
        raise HTTPException(400, e.message)
    return {"paused": False, "tx_hash": tx["tx_hash"]}


@router.get("/contract")
async def contract():
    return await get_chain().info()
