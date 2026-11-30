from fastapi import APIRouter, HTTPException, Response
from ..services import ipfs as svc

router = APIRouter(tags=["ipfs"])


@router.get("/ipfs/{cid}")
async def get_cid(cid: str):
    r = await svc.get(cid)
    if not r:
        raise HTTPException(404, "CID not found")
    data, ct = r
    return Response(content=data, media_type=ct, headers={"Cache-Control": "public, max-age=31536000, immutable"})
