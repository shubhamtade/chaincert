from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from ..db import get_db
from ..deps import get_current_user, user_out
from ..security import create_token, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])


class LoginIn(BaseModel):
    email: str
    password: str


@router.post("/login")
async def login(body: LoginIn):
    u = await get_db().users.find_one({"email": body.email.strip().lower()})
    if not u or not verify_password(body.password, u["password_hash"]):
        raise HTTPException(401, "Invalid email or password")
    return {"access_token": create_token(str(u["_id"]), u["role"]), "token_type": "bearer", "user": user_out(u)}


@router.get("/me")
async def me(user=Depends(get_current_user)):
    return user
