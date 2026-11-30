from datetime import datetime, timezone

from . import ipfs
from .chain import ChainError, get_chain
from .hashing import hash_metadata
from .serialize import REASONS, STATUS_LABEL, STATUS_STR

MESSAGES = {
    "valid": "This certificate is authentic and currently valid.",
    "revoked": "This certificate was revoked by the issuer.",
    "expired": "This certificate was authentic but has expired.",
    "tampered": "The data or file does not match what the issuer recorded on-chain. It may have been altered.",
    "issuer_inactive": "This certificate was issued by an issuer that is no longer active. It was valid when issued; judge accordingly.",
    "not_found": "No matching certificate was found on-chain.",
}


async def _log(db, cert_id, human_id, method, result):
    await db.verifications.insert_one({"cert_id": cert_id, "human_id": human_id, "method": method, "result": result,
                                       "created_at": datetime.now(timezone.utc)})


def _empty(status, human_id, cert_id, method, message=None):
    return {"status": status, "status_label": STATUS_LABEL[status], "message": message or MESSAGES[status],
            "human_id": human_id, "cert_id": cert_id, "method": method,
            "checked_at": datetime.now(timezone.utc).isoformat(), "certificate": None, "issuer": None,
            "revocation": None, "proof": None, "pdf_url": None}


async def verify_certificate(db, doc: dict | None, method: str, file_hash: str | None = None, human_id: str | None = None,
                             log: bool = True) -> dict:
    chain = get_chain()
    if not doc:
        res = _empty("not_found", human_id, None, method)
        if log:
            await _log(db, None, human_id, method, "not_found")
        return res
    cert_id, hid = doc["cert_id"], doc["human_id"]
    try:
        onchain = await chain.get_certificate(cert_id)
    except ChainError as e:
        res = _empty("not_found", hid, cert_id, method, f"Chain unavailable: {e.message}")
        return res
    if not onchain:
        res = _empty("not_found", hid, cert_id, method, "This certificate is not recorded on the connected chain.")
        if log:
            await _log(db, cert_id, hid, method, "not_found")
        return res

    meta = await ipfs.get_json(onchain["cid"])
    computed = None
    if meta is not None:
        full = meta
        h = meta.get("holder") or {}
        if "name" not in h:  # minimal privacy mode: name kept in private record
            full = {**meta, "holder": {**h, "name": doc["holder_name"]}}
            meta = full
        computed = hash_metadata(full)
    try:
        s = await chain.verify(cert_id, computed or onchain["data_hash"])
        if method == "pdf" and file_hash:
            sf = await chain.verify_file(cert_id, file_hash)
            if sf == 4:
                s = 4
    except ChainError as e:
        return _empty("not_found", hid, cert_id, method, f"Chain unavailable: {e.message}")
    status = STATUS_STR[s]

    issuer = await db.issuers.find_one({"address": doc["issuer_address"]})
    cm = (meta or {}).get("credential") or {}
    certificate = {
        "holder_name": doc["holder_name"] if not meta else (meta.get("holder") or {}).get("name", doc["holder_name"]),
        "title": cm.get("title", doc["title"]), "cred_type": cm.get("type", doc.get("cred_type")),
        "grade": cm.get("grade", doc.get("grade")), "hours": cm.get("hours", doc.get("hours")),
        "description": cm.get("description", doc.get("description")),
        "issued_on": (meta or {}).get("issuedOn", doc.get("issued_on")),
        "expires_on": (meta or {}).get("expiresOn", doc.get("expires_on")),
    }
    revocation = None
    if onchain["revoked_at"]:
        revocation = {"revoked_at": onchain["revoked_at"], "reason": onchain["revoke_reason"],
                      "reason_text": REASONS.get(onchain["revoke_reason"]), "note": doc.get("revoke_note")}
    res = _empty(status, hid, cert_id, method)
    res.update({
        "certificate": certificate,
        "issuer": {"address": doc["issuer_address"], "name": issuer["name"] if issuer else "Unknown issuer",
                   "website": issuer.get("website") if issuer else None,
                   "active": bool(issuer and issuer.get("active"))},
        "revocation": revocation,
        "proof": {"chain_mode": chain.mode, "chain_id": chain.chain_id, "contract_address": chain.contract_address,
                  "tx_hash": doc.get("tx_hash"), "block_number": doc.get("block_number"),
                  "data_hash_onchain": onchain["data_hash"], "data_hash_computed": computed,
                  "file_hash_onchain": onchain["file_hash"], "file_hash_uploaded": file_hash,
                  "cid": onchain["cid"], "ipfs_url": f"/api/v1/ipfs/{onchain['cid']}",
                  "issued_at": onchain["issued_at"], "expires_at": onchain["expires_at"] or None},
        "pdf_url": f"/api/v1/certificates/{hid}/pdf" if doc.get("pdf_cid") else None,
    })
    if log:
        await _log(db, cert_id, hid, method, status)
    return res
