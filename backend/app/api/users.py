from fastapi import APIRouter, Depends, Query

from app.api.deps import AuthenticatedUser, get_current_user
from app.schemas.user import ProfileUpdate
from app.services.user import search_user, upsert_profile

router = APIRouter(tags=["users"])


@router.post("/")
async def search(
    q: str = Query(..., min_length=1),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    return await search_user(user_id=str(current_user.id), q=q)


@router.put("/me")
async def update_me(
    payload: ProfileUpdate,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    return await upsert_profile(
        user_id=current_user.id,
        email=current_user.email,
        payload=payload.model_dump(exclude_unset=True),
    )
