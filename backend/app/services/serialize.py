from datetime import datetime, timezone
from ..config import settings
from .crypto import decrypt_str

REASONS = {1: "Issued in error", 2: "Withdrawn", 3: "Superseded", 4: "Fraud", 5: "Other"}
STATUS_STR = {0: "not_found", 1: "valid", 2: "revoked", 3: "expired", 4: "tampered", 5: "issuer_inactive"}
STATUS_LABEL = {"valid": "Valid", "revoked": "Revoked", "expired": "Expired", "tampered": "Tampered / Mismatch",
                "issuer_inactive": "Issuer inactive", "not_found": "Not found"}


def iso(dt):
    if isinstance(dt, datetime):
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.isoformat()
    return dt


def verify_url(human_id: str, chain_id: int) -> str:
    return f"{settings.PUBLIC_APP_URL.rstrip('/')}/verify/{human_id}?c={chain_id}"


def live_status(doc: dict, inactive_addrs: set, now: int) -> str:
    if doc.get("revoked_at"):
        return "revoked"
    if doc.get("expires_at") and now > doc["expires_at"]:
        return "expired"
    if doc["issuer_address"] in inactive_addrs:
        return "issuer_inactive"
    return "valid"


def cert_out(doc: dict, issuer_name: str, status: str) -> dict:
    try:
        email = decrypt_str(doc["holder_email_enc"]) if doc.get("holder_email_enc") else ""
    except Exception:
        email = ""
    rr = doc.get("revoke_reason")
    return {
        "id": str(doc["_id"]), "human_id": doc["human_id"], "cert_id": doc["cert_id"],
        "issuer_address": doc["issuer_address"], "issuer_name": issuer_name,
        "holder_name": doc["holder_name"], "holder_email": email, "title": doc["title"], "cred_type": doc.get("cred_type"),
        "grade": doc.get("grade"), "hours": doc.get("hours"), "description": doc.get("description"),
        "issued_on": doc.get("issued_on"), "expires_on": doc.get("expires_on"), "status": status,
        "revoked_at": doc.get("revoked_at"), "revoke_reason": rr, "revoke_reason_text": REASONS.get(rr) if rr else None,
        "revoke_note": doc.get("revoke_note"), "data_hash": doc["data_hash"], "file_hash": doc["file_hash"],
        "cid": doc["cid"], "pdf_cid": doc.get("pdf_cid"), "tx_hash": doc.get("tx_hash"), "block_number": doc.get("block_number"),
        "chain_id": doc.get("chain_id"), "chain_mode": doc.get("chain_mode"), "contract_address": doc.get("contract_address"),
        "verify_url": verify_url(doc["human_id"], doc.get("chain_id") or settings.CHAIN_ID),
        "pdf_url": f"/api/v1/certificates/{doc['human_id']}/pdf", "created_at": iso(doc.get("created_at")),
    }


async def issuer_maps(db):
    """Return (names {addr: name}, inactive set)."""
    names, inactive = {}, set()
    async for i in db.issuers.find({}, {"address": 1, "name": 1, "active": 1}):
        names[i["address"]] = i["name"]
        if not i.get("active"):
            inactive.add(i["address"])
    return names, inactive


async def cert_out_live(db, doc: dict) -> dict:
    from .chain import get_chain
    names, inactive = await issuer_maps(db)
    return cert_out(doc, names.get(doc["issuer_address"], ""), live_status(doc, inactive, get_chain().now()))
