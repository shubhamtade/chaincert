from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from .config import settings

_client: AsyncIOMotorClient | None = None


def get_db() -> AsyncIOMotorDatabase:
    global _client
    if _client is None:
        _client = AsyncIOMotorClient(settings.MONGO_URL, serverSelectionTimeoutMS=5000)
    return _client[settings.MONGO_DB]


async def init_indexes():
    db = get_db()
    await db.users.create_index("email", unique=True)
    await db.issuers.create_index("address", unique=True)
    await db.certificates.create_index("human_id", unique=True)
    await db.certificates.create_index("cert_id")
    await db.certificates.create_index("file_hash")
    await db.certificates.create_index("issuer_address")
    await db.verifications.create_index("cert_id")
    await db.verifications.create_index("created_at")
    await db.ipfs_objects.create_index("cid", unique=True)
    await db.issuer_requests.create_index("status")
