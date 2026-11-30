import importlib
import inspect
import logging
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .db import get_db, init_indexes
from .routers import admin, auth, certificates, health, ipfs, issuers, public, stats, verify
from .security import hash_password
from .services.chain import init_chain

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
log = logging.getLogger("chaincert")


async def ensure_admin():
    db = get_db()
    if not await db.users.find_one({"email": settings.ADMIN_EMAIL.lower()}):
        await db.users.insert_one({"email": settings.ADMIN_EMAIL.lower(), "name": "Platform Admin",
                                   "password_hash": hash_password(settings.ADMIN_PASSWORD), "role": "admin",
                                   "issuer_address": None, "created_at": datetime.now(timezone.utc)})
        log.info("Created admin user %s", settings.ADMIN_EMAIL)


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_indexes()
    await ensure_admin()
    await init_chain()
    try:
        mem = importlib.import_module("app.ai.memory")
        if hasattr(mem, "init"):
            r = mem.init()
            if inspect.isawaitable(r):
                await r
    except Exception as e:  # noqa
        log.warning("AI memory init skipped: %s", e)
    yield


app = FastAPI(title="ChainCert API", version="1.0.0", lifespan=lifespan)

origins = {o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()}
origins |= {"http://localhost:5180", "http://127.0.0.1:5180"}
app.add_middleware(CORSMiddleware, allow_origins=sorted(origins), allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])

P = "/api/v1"
for r in (auth, issuers, admin, certificates, verify, public, ipfs, stats, health):
    app.include_router(r.router, prefix=P)

for mod in ("assistant", "llm_settings"):
    try:
        m = importlib.import_module(f"app.routers.{mod}")
        app.include_router(m.router, prefix=P)
    except Exception as e:  # noqa
        log.error("Could not load router %s: %s", mod, e)


@app.get("/")
async def root():
    return {"name": "ChainCert API", "docs": "/docs"}
