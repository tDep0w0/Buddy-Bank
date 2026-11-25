from fastapi import APIRouter, Depends, Query

from app.api.deps import AuthenticatedUser, get_current_user
from app.services.user import search_user

router = APIRouter(tags=["users"])


@router.post("/")
async def search(
    q: str = Query(..., min_length=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    return await search_user(user_id=str(current_user.id), q=q)
