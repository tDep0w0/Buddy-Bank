from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthenticatedUser, get_current_user
from app.db.deps import get_db
from app.schemas.phase10 import (
    ActivityRead,
    DirectContextRead,
    FriendBadge,
    FriendDetail,
    FriendRequestCreate,
    FriendRequestRead,
    FriendshipRead,
    FriendSummary,
    FinancialSummary,
)
from app.services import direct_group, friendship
from app.services.finance import friend_detail, friend_summaries, financial_summary
from app.services.financial_activity import list_activity

router = APIRouter(tags=["friends"])


@router.get("/financial-summary", response_model=list[FriendSummary])
async def get_friend_financial_summary(
    actor: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[FriendSummary]:
    return await friend_summaries(db, actor.id)


@router.get("/summary", response_model=FinancialSummary)
async def get_financial_summary(
    actor: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FinancialSummary:
    return await financial_summary(db, actor.id)


@router.get("/badge", response_model=FriendBadge)
async def get_request_badge(
    actor: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FriendBadge:
    return FriendBadge(count=await friendship.badge(db, actor.id))


@router.post("/requests", response_model=FriendRequestRead)
async def send_request(
    body: FriendRequestCreate,
    actor: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> FriendRequestRead:
    return await friendship.send_request(db, actor.id, body.receiver_id, body.idempotency_key)


@router.get("/requests/incoming", response_model=list[FriendRequestRead])
async def get_incoming_requests(
    actor: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[FriendRequestRead]:
    return await friendship.list_requests(db, actor.id, "incoming")


@router.get("/requests/outgoing", response_model=list[FriendRequestRead])
async def get_outgoing_requests(
    actor: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[FriendRequestRead]:
    return await friendship.list_requests(db, actor.id, "outgoing")


@router.get("/requests/{request_id}", response_model=FriendRequestRead)
async def get_request(
    request_id: uuid.UUID,
    actor: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FriendRequestRead:
    return await friendship.get_request(db, actor.id, request_id)


@router.post("/requests/{request_id}/accept", response_model=FriendRequestRead)
async def accept_request(
    request_id: uuid.UUID,
    actor: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> FriendRequestRead:
    return await friendship.resolve_request(db, actor.id, request_id, "accept")


@router.post("/requests/{request_id}/decline", response_model=FriendRequestRead)
async def decline_request(
    request_id: uuid.UUID,
    actor: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> FriendRequestRead:
    return await friendship.resolve_request(db, actor.id, request_id, "decline")


@router.post("/requests/{request_id}/cancel", response_model=FriendRequestRead)
async def cancel_request(
    request_id: uuid.UUID,
    actor: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> FriendRequestRead:
    return await friendship.resolve_request(db, actor.id, request_id, "cancel")


@router.get("/status/{user_id}", response_model=FriendshipRead)
async def get_friendship_status(
    user_id: uuid.UUID,
    actor: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FriendshipRead:
    profile = await friendship.person(db, user_id)
    if profile is None:
        raise HTTPException(status_code=404, detail="User not found")
    return FriendshipRead(friend=profile, status=await friendship.friendship_status(db, actor.id, user_id))


@router.get("/{friend_id}/detail", response_model=FriendDetail)
async def get_friend_detail(
    friend_id: uuid.UUID,
    actor: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FriendDetail:
    return await friend_detail(db, actor.id, friend_id)


@router.get("/{friend_id}/activity", response_model=list[ActivityRead])
async def get_friend_activity(
    friend_id: uuid.UUID,
    limit: int = 50,
    actor: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ActivityRead]:
    detail = await friend_detail(db, actor.id, friend_id)
    events: list[dict[str, object]] = []
    for group in detail.groups:
        events.extend(await list_activity(db, group.id, limit=limit))
    events.sort(key=lambda row: (str(row["created_at"]), str(row["id"])), reverse=True)
    return [ActivityRead(**row) for row in events[: max(1, min(limit, 100))]]


@router.post("/{friend_id}/direct-context", response_model=DirectContextRead)
async def create_direct_context(
    friend_id: uuid.UUID,
    actor: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> DirectContextRead:
    return await direct_group.get_or_create(db, actor.id, friend_id)


@router.delete("/{friend_id}", status_code=204)
async def remove_friend(
    friend_id: uuid.UUID,
    actor: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    await friendship.remove_friend(db, actor.id, friend_id)
