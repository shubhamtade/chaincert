import csv
import io
import re
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from pydantic import BaseModel, ValidationError

from ..db import get_db
from ..deps import require_role
from ..services import ipfs
from ..services.chain import ChainError, get_chain
from ..services.crypto import decrypt_str
from ..services.issuance import CertIn, issue_certificate
from ..services.serialize import REASONS, cert_out, issuer_maps, live_status, verify_url
from ..services.verification import verify_certificate

router = APIRouter(tags=["certificates"])
any_user = require_role("issuer", "admin")
issuer_only = require_role("issuer")

CSV_COLS = ["holder_name", "holder_email", "title", "cred_type", "grade", "hours", "description", "issued_on", "expires_on"]


async def _active_issuer(db, user):
    i = await db.issuers.find_one({"address": user.get("issuer_address")})
    if not i:
        raise HTTPException(403, "No issuer profile is linked to this account")
    if not i.get("active"):
        raise HTTPException(403, "Your issuer account is no longer active")
    return i


async def _own_cert(db, user, human_id):
    c = await db.certificates.find_one({"human_id": human_id.strip().upper()})
    if not c:
        raise HTTPException(404, "Certificate not found")
    if user["role"] != "admin" and c["issuer_address"] != user.get("issuer_address"):
        raise HTTPException(403, "This certificate belongs to another issuer")
    return c


async def _out(db, doc):
    names, inactive = await issuer_maps(db)
    return cert_out(doc, names.get(doc["issuer_address"], ""), live_status(doc, inactive, get_chain().now()))


@router.post("/certificates")
async def create(body: CertIn, user=Depends(issuer_only)):
    db = get_db()
    issuer = await _active_issuer(db, user)
    doc, steps = await issue_certificate(db, issuer, body)
    out = await _out(db, doc)
    out["steps"] = steps
    return out


@router.get("/certificates/bulk/template")
async def template():
    sample = ["Priya Sharma", "priya@example.com", "Full-Stack Web Development", "Course Completion", "A", "120",
              "Completed a 12-week program.", "2026-11-28", ""]
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(CSV_COLS)
    w.writerow(sample)
    return Response(buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": "attachment; filename=chaincert_bulk_template.csv"})


@router.post("/certificates/bulk")
async def bulk(file: UploadFile = File(...), user=Depends(issuer_only)):
    db = get_db()
    issuer = await _active_issuer(db, user)
    raw = (await file.read()).decode("utf-8-sig", errors="replace")
    rows = list(csv.DictReader(io.StringIO(raw)))
    if not rows:
        raise HTTPException(400, "CSV has no data rows")
    if len(rows) > 100:
        raise HTTPException(400, "Maximum 100 rows per upload")
    issued, errors = [], []
    for n, row in enumerate(rows, start=2):  # row 1 is the header
        try:
            d = {k: (row.get(k) or "").strip() for k in CSV_COLS}
            d["hours"] = int(d["hours"]) if d["hours"] else None
            for k in ("grade", "description", "issued_on", "expires_on"):
                d[k] = d[k] or None
            d["cred_type"] = d["cred_type"] or "Course Completion"
            data = CertIn(**d)
        except (ValidationError, ValueError) as e:
            msg = "; ".join(f"{x['loc'][0]}: {x['msg']}" for x in e.errors()) if isinstance(e, ValidationError) else str(e)
            errors.append({"row": n, "error": msg})
            continue
        try:
            doc, _ = await issue_certificate(db, issuer, data)
            issued.append(await _out(db, doc))
        except HTTPException as e:
            errors.append({"row": n, "error": str(e.detail)})
    return {"issued": issued, "errors": errors}


@router.get("/certificates")
async def list_certs(q: str = "", status: str = "", page: int = 1, page_size: int = 20, user=Depends(any_user)):
    db = get_db()
    page, page_size = max(1, page), min(max(1, page_size), 100)
    names, inactive = await issuer_maps(db)
    now = get_chain().now()
    query: dict = {}
    if user["role"] != "admin":
        query["issuer_address"] = user["issuer_address"]
    if q.strip():
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        query["$or"] = [{"human_id": rx}, {"holder_name": rx}, {"title": rx}]
    live_ok = {"revoked_at": None, "$or": [{"expires_at": 0}, {"expires_at": {"$gte": now}}]}
    if status == "revoked":
        query["revoked_at"] = {"$ne": None}
    elif status == "expired":
        query["revoked_at"] = None
        query["expires_at"] = {"$gt": 0, "$lt": now}
    elif status in ("valid", "issuer_inactive"):
        conds = [{"revoked_at": None}, {"$or": [{"expires_at": 0}, {"expires_at": {"$gte": now}}]},
                 {"issuer_address": {"$in": list(inactive)} if status == "issuer_inactive" else {"$nin": list(inactive)}}]
        query["$and"] = query.get("$and", []) + conds
    total = await db.certificates.count_documents(query)
    items = []
    async for c in db.certificates.find(query).sort("created_at", -1).skip((page - 1) * page_size).limit(page_size):
        items.append(cert_out(c, names.get(c["issuer_address"], ""), live_status(c, inactive, now)))
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.get("/issuer/stats")
async def issuer_stats(user=Depends(any_user)):
    db = get_db()
    names, inactive = await issuer_maps(db)
    now = get_chain().now()
    base = {} if user["role"] == "admin" else {"issuer_address": user["issuer_address"]}
    cert_ids = [c["cert_id"] async for c in db.certificates.find(base, {"cert_id": 1})]
    since = datetime.now(timezone.utc) - timedelta(days=30)
    recent = [cert_out(c, names.get(c["issuer_address"], ""), live_status(c, inactive, now))
              async for c in db.certificates.find(base).sort("created_at", -1).limit(5)]
    return {"issued": len(cert_ids), "revoked": await db.certificates.count_documents({**base, "revoked_at": {"$ne": None}}),
            "expired": await db.certificates.count_documents({**base, "revoked_at": None, "expires_at": {"$gt": 0, "$lt": now}}),
            "verifications_month": await db.verifications.count_documents({"cert_id": {"$in": cert_ids}, "created_at": {"$gte": since}}),
            "recent": recent}


@router.get("/certificates/{human_id}/pdf")
async def pdf(human_id: str):
    c = await get_db().certificates.find_one({"human_id": human_id.strip().upper()})
    if not c or not c.get("pdf_cid"):
        raise HTTPException(404, "Certificate PDF not found")
    r = await ipfs.get(c["pdf_cid"])
    if not r:
        raise HTTPException(404, "PDF content not available on IPFS")
    return Response(r[0], media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="{c["human_id"]}.pdf"'})


@router.get("/certificates/{human_id}")
async def detail(human_id: str, user=Depends(any_user)):
    db = get_db()
    c = await _own_cert(db, user, human_id)
    ver = await verify_certificate(db, c, "id", human_id=c["human_id"], log=False)
    out = await _out(db, c)
    out["status"] = ver["status"]
    out["verification_count"] = await db.verifications.count_documents({"cert_id": c["cert_id"]})
    out["metadata"] = await ipfs.get_json(c["cid"])
    return out


class RevokeIn(BaseModel):
    reason: int
    note: str = ""


@router.post("/certificates/{human_id}/revoke")
async def revoke(human_id: str, body: RevokeIn, user=Depends(issuer_only)):
    db = get_db()
    chain = get_chain()
    c = await _own_cert(db, user, human_id)
    if body.reason not in REASONS:
        raise HTTPException(422, "reason must be 1-5")
    if c.get("revoked_at"):
        raise HTTPException(409, "This certificate is already revoked")
    issuer = await _active_issuer(db, user)
    note_cid = None
    if body.note.strip():
        note_cid = await ipfs.pin_json({"certId": c["human_id"], "reason": body.reason, "note": body.note.strip()},
                                       f"{c['human_id']}-revocation.json")
    try:
        tx = await chain.revoke(decrypt_str(issuer["enc_private_key"]), c["cert_id"], body.reason)
        onchain = await chain.get_certificate(c["cert_id"])
    except ChainError as e:
        raise HTTPException(400, e.message)
    await db.certificates.update_one({"_id": c["_id"]}, {"$set": {
        "revoked_at": (onchain or {}).get("revoked_at") or chain.now(), "revoke_reason": body.reason,
        "revoke_note": body.note.strip(), "revoke_note_cid": note_cid, "revoke_tx": tx["tx_hash"]}})
    c = await db.certificates.find_one({"_id": c["_id"]})
    if c.get("holder_email_enc"):
        await db.outbox.insert_one({"to": decrypt_str(c["holder_email_enc"]), "subject": f"Certificate revoked: {c['title']}",
                                    "body": f"Your certificate {c['human_id']} was revoked ({REASONS[body.reason]}).",
                                    "created_at": datetime.now(timezone.utc)})
    return await _out(db, c)


@router.post("/certificates/{human_id}/email")
async def email(human_id: str, user=Depends(issuer_only)):
    db = get_db()
    c = await _own_cert(db, user, human_id)
    if not c.get("holder_email_enc"):
        raise HTTPException(400, "This certificate has no holder email")
    await db.outbox.insert_one({"to": decrypt_str(c["holder_email_enc"]), "subject": f"Your certificate: {c['title']}",
                                "body": f"Verify: {verify_url(c['human_id'], c.get('chain_id') or 0)}\nPDF: /api/v1/certificates/{c['human_id']}/pdf",
                                "created_at": datetime.now(timezone.utc)})
    return {"ok": True}
