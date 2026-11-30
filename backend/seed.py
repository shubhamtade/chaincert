"""Seed demo data. Idempotent. Usage: python seed.py [--reset]"""
import asyncio
import sys
import time
from datetime import datetime, timedelta, timezone

from eth_account import Account

from app.config import settings
from app.db import get_db, init_indexes
from app.main import ensure_admin
from app.security import hash_password
from app.services.chain import get_chain, init_chain
from app.services.crypto import decrypt_str, encrypt_str
from app.services.issuance import CertIn, issue_certificate

COLLECTIONS = ["users", "issuers", "issuer_requests", "certificates", "verifications", "ipfs_objects", "outbox",
               "mock_chain", "sync_state"]

DEMO_EMAIL, DEMO_PASS = "demo@institute.edu", "demo123"


async def main(reset: bool):
    db = get_db()
    if reset:
        for c in COLLECTIONS:
            await db[c].delete_many({})
        print("Reset app collections.")
    await init_indexes()
    await ensure_admin()
    chain = await init_chain()
    print(f"Chain mode: {chain.mode} @ {chain.contract_address}")

    issuer = await db.issuers.find_one({"name": "Demo Institute of Technology"})
    if not issuer:
        acct = Account.create()
        await chain.fund(acct.address)
        tx = await chain.add_issuer(acct.address, "Demo Institute of Technology", "")
        now = datetime.now(timezone.utc)
        u = await db.users.insert_one({"email": DEMO_EMAIL, "name": "Demo Registrar", "password_hash": hash_password(DEMO_PASS),
                                       "role": "issuer", "issuer_address": acct.address, "created_at": now})
        issuer = {"address": acct.address, "name": "Demo Institute of Technology", "website": "https://institute.example.edu",
                  "logo_url": None, "active": True, "added_at": now, "added_tx": tx["tx_hash"],
                  "enc_private_key": encrypt_str("0x" + acct.key.hex().removeprefix("0x")), "user_id": u.inserted_id}
        await db.issuers.insert_one(issuer)
        print("Created demo issuer", acct.address)

    if await db.certificates.count_documents({"issuer_address": issuer["address"]}) > 0:
        print("Certificates already seeded; skipping.")
    else:
        today = datetime.now(timezone.utc).date()
        iso = lambda d: d.isoformat()
        specs = [
            dict(holder_name="Priya Sharma", holder_email="priya@example.com", title="Full-Stack Web Development",
                 cred_type="Course Completion", grade="A", hours=120, description="12-week program covering React, Node.js and MongoDB."),
            dict(holder_name="Arjun Mehta", holder_email="arjun@example.com", title="Blockchain Fundamentals",
                 cred_type="Course Completion", grade="A+", hours=40, description="Cryptography, consensus and smart contracts."),
            dict(holder_name="Sofia Rossi", holder_email="sofia@example.com", title="Data Science with Python",
                 cred_type="Professional Certificate", grade="B+", hours=90, description="Pandas, scikit-learn and model evaluation.",
                 expires_on=iso(today + timedelta(days=730))),
            dict(holder_name="Liam O'Connor", holder_email="liam@example.com", title="Cloud Security Essentials",
                 cred_type="Workshop", grade="Pass", hours=16, description="Identity, network and data protection basics."),
            dict(holder_name="Chen Wei", holder_email="chen@example.com", title="UX Design Bootcamp",
                 cred_type="Course Completion", grade="A", hours=60, description="Research, prototyping and usability testing."),
            dict(holder_name="Fatima Khan", holder_email="fatima@example.com", title="First Aid & Safety Certification",
                 cred_type="Certification", grade="Pass", hours=8, description="Annual safety refresher.",
                 expires_on=iso(today)),
        ]
        ids = []
        for n, s in enumerate(specs):
            override = (await chain.chain_now()) + 30 if n == 5 else None
            doc, _ = await issue_certificate(db, issuer, CertIn(issued_on=iso(today - timedelta(days=30 - n * 3)), **s), override)
            ids.append(doc["human_id"])
            if n == 4:  # revoke #5 (reason 2 = Withdrawn)
                pk = decrypt_str(issuer["enc_private_key"])
                tx = await chain.revoke(pk, doc["cert_id"], 2)
                oc = await chain.get_certificate(doc["cert_id"])
                await db.certificates.update_one({"_id": doc["_id"]}, {"$set": {
                    "revoked_at": oc["revoked_at"], "revoke_reason": 2, "revoke_note": "Enrolment withdrawn by the holder.",
                    "revoke_tx": tx["tx_hash"]}})
            if n == 5:
                doc_expired = doc
        await chain.advance_time(3600)  # push the short-lived certificate past expiry
        print("Seeded certificates:")
        labels = ["valid", "valid", "valid", "valid", "revoked (reason 2)", "expired"]
        for h, l in zip(ids, labels):
            print(f"  {h}  {l}")

    print("\nDemo credentials:")
    print(f"  admin : {settings.ADMIN_EMAIL} / {settings.ADMIN_PASSWORD}")
    print(f"  issuer: {DEMO_EMAIL} / {DEMO_PASS}")


if __name__ == "__main__":
    asyncio.run(main("--reset" in sys.argv))
