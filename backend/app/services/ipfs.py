import hashlib
import json
from datetime import datetime, timezone
import httpx
from ..config import settings
from ..db import get_db


def mode() -> str:
    return "pinata" if settings.PINATA_JWT else "local"


def local_cid(data: bytes) -> str:
    return "bafk" + hashlib.sha256(data).hexdigest()[:52]


async def _store(cid: str, data: bytes, content_type: str):
    await get_db().ipfs_objects.update_one(
        {"cid": cid},
        {"$setOnInsert": {"cid": cid, "content_type": content_type, "data": data, "size": len(data),
                          "created_at": datetime.now(timezone.utc)}},
        upsert=True)


async def pin(data: bytes, content_type: str = "application/octet-stream", name: str = "file", local_only: bool = False) -> str:
    cid = None
    if settings.PINATA_JWT and not local_only:
        try:
            async with httpx.AsyncClient(timeout=60) as c:
                r = await c.post("https://api.pinata.cloud/pinning/pinFileToIPFS",
                                 headers={"Authorization": f"Bearer {settings.PINATA_JWT}"},
                                 files={"file": (name, data, content_type)},
                                 data={"pinataOptions": json.dumps({"cidVersion": 1})})
                r.raise_for_status()
                cid = r.json()["IpfsHash"]
        except Exception:
            cid = None  # fall back to local store
    if not cid:
        cid = local_cid(data)
    await _store(cid, data, content_type)
    return cid


async def pin_json(obj, name: str = "metadata.json", local_only: bool = False) -> str:
    return await pin(json.dumps(obj, ensure_ascii=False, sort_keys=True).encode("utf-8"), "application/json", name, local_only)


async def get(cid: str):
    """Return (bytes, content_type) or None."""
    doc = await get_db().ipfs_objects.find_one({"cid": cid})
    if doc:
        return bytes(doc["data"]), doc["content_type"]
    if settings.PINATA_JWT and not cid.startswith("bafk"):
        try:
            async with httpx.AsyncClient(timeout=30, follow_redirects=True) as c:
                r = await c.get(f"{settings.IPFS_GATEWAY.rstrip('/')}/{cid}")
                if r.status_code == 200:
                    ct = r.headers.get("content-type", "application/octet-stream")
                    await _store(cid, r.content, ct)
                    return r.content, ct
        except Exception:
            pass
    return None


async def get_json(cid: str):
    r = await get(cid)
    if not r:
        return None
    try:
        return json.loads(r[0].decode("utf-8"))
    except Exception:
        return None
