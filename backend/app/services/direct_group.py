"""One canonical two-person direct expense context per accepted friendship."""

from __future__ import annotations

import uuid

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.schemas.phase10 import DirectContextRead
from app.services.friendship import are_friends, lock_pair, person


async def get_or_create(
    db: AsyncSession, actor: uuid.UUID, friend_id: uuid.UUID
) -> DirectContextRead:
    if actor == friend_id:
        raise HTTPException(status_code=422, detail="Choose another friend")
    await lock_pair(db, actor, friend_id)
    if not await are_friends(db, actor, friend_id):
        raise HTTPException(status_code=403, detail="An accepted friendship is required")
    low, high = sorted((actor, friend_id))
    existing = (
        await db.execute(
            text("""select id, name, image_url, owner_id from public."group"
                     where direct_pair_low = :low and direct_pair_high = :high"""),
            {"low": str(low), "high": str(high)},
        )
    ).mappings().one_or_none()
    if existing is not None:
        return DirectContextRead(**dict(existing), created=False)

    profile = await person(db, friend_id)
    group_id = uuid.uuid4()
    name = f"You & {profile.realname if profile else 'Friend'}"
    await db.execute(
        text("""insert into public."group"
                 (id, name, owner_id, direct_pair_low, direct_pair_high)
                 values (:id, :name, :owner, :low, :high)"""),
        {"id": group_id, "name": name, "owner": actor, "low": str(low), "high": str(high)},
    )
    for user_id, role in ((actor, "admin"), (friend_id, "admin")):
        await db.execute(
            text("""insert into public.user_group (group_id, user_id, role)
                     values (:group, :user, :role)"""),
            {"group": group_id, "user": user_id, "role": role},
        )
    return DirectContextRead(id=group_id, name=name, image_url=None, created=True, owner_id=actor)
