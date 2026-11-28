from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthenticatedUser, get_current_user
from app.db.deps import get_db
from app.schemas.user import AvatarUpload, ProfileUpdate
from app.services.user import UsernameConflict, search_user, upload_avatar, upsert_profile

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
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return await _save_profile(payload, current_user, db, bootstrap=False)


@router.post("/me/bootstrap")
async def bootstrap_me(
    payload: ProfileUpdate,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return await _save_profile(payload, current_user, db, bootstrap=True)


async def _save_profile(payload: ProfileUpdate, actor: AuthenticatedUser, db: AsyncSession, *, bootstrap: bool):
    try:
        return await upsert_profile(actor.id, actor.email, payload.model_dump(exclude_unset=True), db, bootstrap=bootstrap)
    except UsernameConflict as exc:
        raise HTTPException(status_code=409, detail="That username is unavailable. Choose another username.") from exc


@router.post("/me/avatar")
async def upload_my_avatar(
    payload: AvatarUpload,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    return {"image_url": await upload_avatar(current_user.id, payload.data_url)}
