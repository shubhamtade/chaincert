from bson import ObjectId
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from .db import get_db
from .security import decode_token

bearer = HTTPBearer(auto_error=False)


def user_out(u: dict) -> dict:
    return {"id": str(u["_id"]) if "_id" in u else u["id"], "email": u["email"], "name": u.get("name", ""),
            "role": u["role"], "issuer_address": u.get("issuer_address")}


async def get_optional_user(cred: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if not cred:
        return None
    payload = decode_token(cred.credentials)
    if not payload:
        return None
    try:
        u = await get_db().users.find_one({"_id": ObjectId(payload["sub"])})
    except Exception:
        return None
    return user_out(u) if u else None


async def get_current_user(user=Depends(get_optional_user)) -> dict:
    if not user:
        raise HTTPException(401, "Not authenticated. Please log in.")
    return user


def require_role(*roles):
    async def dep(user=Depends(get_current_user)):
        if user["role"] not in roles:
            raise HTTPException(403, f"This action requires role: {' or '.join(roles)}")
        return user
    return dep
