import re
import time
from datetime import date, datetime, timezone
import secrets

from fastapi import HTTPException
from pydantic import BaseModel, field_validator

from ..config import settings
from . import ipfs
from .chain import ChainError, get_chain
from .crypto import decrypt_str, encrypt_str
from .hashing import hash_metadata, keccak_hex
from .ids import compute_cert_id, new_human_id
from .pdf import render_certificate
from .serialize import cert_out, verify_url


class CertIn(BaseModel):
    holder_name: str
    holder_email: str = ""
    title: str
    cred_type: str = "Course Completion"
    grade: str | None = None
    hours: int | None = None
    description: str | None = None
    issued_on: str | None = None
    expires_on: str | None = None
    privacy_mode: str = "public"

    @field_validator("holder_name", "title")
    @classmethod
    def _nonempty(cls, v):
        v = (v or "").strip()
        if not v:
            raise ValueError("must not be empty")
        if len(v) > 200:
            raise ValueError("too long (max 200)")
        return v

    @field_validator("issued_on", "expires_on")
    @classmethod
    def _date(cls, v):
        if v in (None, ""):
            return None
        try:
            date.fromisoformat(v)
        except Exception:
            raise ValueError("must be YYYY-MM-DD")
        return v

    @field_validator("privacy_mode")
    @classmethod
    def _pm(cls, v):
        if v not in ("public", "minimal"):
            raise ValueError("privacy_mode must be public or minimal")
        return v


def _end_of_day_unix(d: str) -> int:
    dt = datetime.fromisoformat(d).replace(hour=23, minute=59, second=59, tzinfo=timezone.utc)
    return int(dt.timestamp())


async def issue_certificate(db, issuer: dict, data: CertIn, expires_at_override: int | None = None):
    """Run the full issuing pipeline. Returns (doc, steps). Raises HTTPException on failure."""
    chain = get_chain()
    steps = []

    async def step(name, coro_fn):
        t0 = time.time()
        try:
            res = await coro_fn()
        except HTTPException:
            raise
        except ChainError as e:
            steps.append({"name": name, "status": "error", "detail": e.message})
            raise HTTPException(400, f"{name} failed: {e.message}")
        except Exception as e:  # noqa
            steps.append({"name": name, "status": "error", "detail": str(e)})
            raise HTTPException(500, f"{name} failed: {e}")
        return res, int((time.time() - t0) * 1000)

    def ok(name, detail, ms):
        steps.append({"name": name, "status": "done", "detail": f"{detail} ({ms} ms)"})

    issued_on = data.issued_on or datetime.now(timezone.utc).date().isoformat()
    expires_at = 0
    if expires_at_override:
        expires_at = int(expires_at_override)
    elif data.expires_on:
        expires_at = _end_of_day_unix(data.expires_on)
        if expires_at <= chain.now():
            raise HTTPException(400, "expires_on must be in the future")
    pk = decrypt_str(issuer["enc_private_key"])
    address = issuer["address"]

    # 1. IDs
    async def gen():
        for _ in range(10):
            hid = new_human_id()
            if not await db.certificates.find_one({"human_id": hid}):
                return hid
        raise RuntimeError("could not allocate a unique certificate ID")
    t0 = time.time()
    human_id, _ = await step("Generate ID", gen)
    cert_id = compute_cert_id(address, human_id)
    ok("Generate ID", human_id, int((time.time() - t0) * 1000))

    # 2. PDF
    vurl = verify_url(human_id, chain.chain_id)

    async def mk_pdf():
        return render_certificate(human_id=human_id, issuer_name=issuer["name"], holder_name=data.holder_name,
                                  title=data.title, cred_type=data.cred_type, grade=data.grade, hours=data.hours,
                                  description=data.description, issued_on=issued_on, expires_on=data.expires_on,
                                  verify_url=vurl, chain_name="ChainCert " + ("EVM chain" if chain.mode == "evm" else "simulated chain"),
                                  contract_address=chain.contract_address, chain_id=chain.chain_id)
    pdf_bytes, ms = await step("Render PDF", mk_pdf)
    file_hash = keccak_hex(pdf_bytes)
    ok("Render PDF", f"{len(pdf_bytes)//1024 or 1} KB, {file_hash[:12]}...", ms)

    # 3. Pin PDF
    minimal = data.privacy_mode == "minimal"
    pdf_cid, ms = await step("Pin PDF", lambda: ipfs.pin(pdf_bytes, "application/pdf", f"{human_id}.pdf", local_only=minimal))
    ok("Pin PDF", pdf_cid, ms)

    # 4. Metadata + hash
    async def build():
        salt = "0x" + secrets.token_hex(32)
        email = (data.holder_email or "").strip().lower()
        meta = {
            "schema": "chaincert/v1", "certId": human_id,
            "issuer": {"address": address, "name": issuer["name"], "website": issuer.get("website") or ""},
            "holder": {"name": data.holder_name, "emailHash": keccak_hex((salt + email).encode()) if email else None},
            "credential": {"title": data.title, "type": data.cred_type, "grade": data.grade, "hours": data.hours,
                           "description": data.description},
            "issuedOn": issued_on, "expiresOn": data.expires_on, "templateId": "tmpl_default_v1",
            "fileHash": file_hash, "pdfCid": pdf_cid, "salt": salt,
        }
        return meta, hash_metadata(meta), keccak_hex((salt + email).encode()) if email else None
    (meta, data_hash, email_hash), ms = await step("Hash metadata", build)
    ok("Hash metadata", data_hash[:14] + "...", ms)

    # 5. Pin metadata
    pinned = meta
    if minimal:
        pinned = {**meta, "holder": {k: v for k, v in meta["holder"].items() if k != "name"}}
    cid, ms = await step("Pin metadata", lambda: ipfs.pin_json(pinned, f"{human_id}.json"))
    ok("Pin metadata", cid, ms)

    # 6. On-chain
    tx, ms = await step("On-chain issue", lambda: chain.issue(pk, cert_id, data_hash, file_hash, expires_at, cid))
    ok("On-chain issue", f"block {tx['block_number']}", ms)

    # 7. Save
    now = datetime.now(timezone.utc)
    chain_cert = await chain.get_certificate(cert_id)
    doc = {
        "cert_id": cert_id, "human_id": human_id, "issuer_address": address, "chain_id": chain.chain_id,
        "chain_mode": chain.mode, "contract_address": chain.contract_address, "data_hash": data_hash, "file_hash": file_hash,
        "cid": cid, "pdf_cid": pdf_cid, "holder_name": data.holder_name,
        "holder_email_enc": encrypt_str(data.holder_email) if data.holder_email else "", "holder_email_hash": email_hash,
        "title": data.title, "cred_type": data.cred_type, "grade": data.grade, "hours": data.hours,
        "description": data.description, "issued_on": issued_on, "expires_on": data.expires_on, "expires_at": expires_at,
        "issued_at": (chain_cert or {}).get("issued_at") or int(time.time()), "revoked_at": None, "revoke_reason": None,
        "revoke_note": None, "revoke_note_cid": None, "tx_hash": tx["tx_hash"], "block_number": tx["block_number"],
        "revoke_tx": None, "privacy_mode": data.privacy_mode, "created_at": now,
    }
    t0 = time.time()
    res = await db.certificates.insert_one(doc)
    doc["_id"] = res.inserted_id
    ok("Save", "stored", int((time.time() - t0) * 1000))
    if data.holder_email:
        await db.outbox.insert_one({"to": data.holder_email, "subject": f"Your certificate: {data.title}",
                                    "body": f"Hello {data.holder_name},\n\n{issuer['name']} issued you a certificate ({human_id}).\n"
                                            f"Verify: {vurl}\nDownload: {settings.PUBLIC_APP_URL.rstrip('/')}/api/v1/certificates/{human_id}/pdf\n",
                                    "created_at": now})
    return doc, steps
