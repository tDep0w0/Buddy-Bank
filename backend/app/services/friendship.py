"""Friend request lifecycle. All transitions are actor-verified and serialized."""

from __future__ import annotations

import datetime
import uuid

from fastapi import HTTPException, status
from sqlalchemy import select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import FriendRequest, User, t_friend
from app.schemas.phase10 import FriendRequestRead, Person

TERMINAL = {"accepted", "declined", "cancelled", "revoked"}


def conflict(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)


def not_found() -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Friend request not found")


async def lock_pair(db: AsyncSession, first: uuid.UUID, second: uuid.UUID) -> None:
    """Serialize accept/cancel/decline/send for one unordered user pair."""

    low, high = sorted((str(first), str(second)))
    await db.execute(
        text("""select pg_advisory_xact_lock(
            hashtextextended(:low || ':' || :high, 0))"""),
        {"low": low, "high": high},
    )


async def person(db: AsyncSession, user_id: uuid.UUID) -> Person | None:
    row = (
        await db.execute(
            select(User.id, User.realname, User.username, User.image_url).where(
                User.id == user_id
            )
        )
    ).first()
    if row is None:
        return None
    return Person(id=row[0], realname=row[1], username=row[2], image_url=row[3])


def _request_read(row, sender: Person, receiver: Person) -> FriendRequestRead:
    return FriendRequestRead(
        id=row["id"],
        sender_id=row["sender_id"],
        receiver_id=row["receiver_id"],
        status=row["status"],
        sender=sender,
        receiver=receiver,
        created_at=row["created_at"],
        resolved_at=row["resolved_at"],
    )


async def list_requests(
    db: AsyncSession, actor: uuid.UUID, direction: str
) -> list[FriendRequestRead]:
    column = "sender_id" if direction == "outgoing" else "receiver_id"
    result = await db.execute(
        text(f"""
            select id, sender_id, receiver_id, status, created_at, resolved_at
              from public.friend_request where {column} = :actor and status = 'pending'
             order by created_at desc, id desc
        """),
        {"actor": actor},
    )
    rows = result.mappings().all()
    output: list[FriendRequestRead] = []
    for row in rows:
        sender = await person(db, row["sender_id"])
        receiver = await person(db, row["receiver_id"])
        if sender and receiver:
            output.append(_request_read(row, sender, receiver))
    return output


async def send_request(
    db: AsyncSession,
    actor: uuid.UUID,
    receiver_id: uuid.UUID,
    idempotency_key: uuid.UUID,
) -> FriendRequestRead:
    if actor == receiver_id:
        raise HTTPException(status_code=422, detail="You cannot send a request to yourself")
    await lock_pair(db, actor, receiver_id)
    if await person(db, receiver_id) is None or await person(db, actor) is None:
        raise not_found()

    replay = (
        await db.execute(
            select(FriendRequest).where(
                FriendRequest.sender_id == actor,
                FriendRequest.idempotency_key == idempotency_key,
            )
        )
    ).scalar_one_or_none()
    if replay is not None:
        return await get_request(db, actor, replay.id)

    pair_state = (
        await db.execute(
            text("""select status from public.friend_request
                     where least(sender_id, receiver_id) = :low
                       and greatest(sender_id, receiver_id) = :high
                       and status = 'pending'"""),
            {"low": str(min(actor, receiver_id)), "high": str(max(actor, receiver_id))},
        )
    ).scalar_one_or_none()
    if pair_state is not None:
        raise conflict("A pending request already exists for this pair. Accept or cancel it first.")
    if await are_friends(db, actor, receiver_id):
        raise conflict("You are already friends.")

    request = FriendRequest(
        sender_id=actor, receiver_id=receiver_id, idempotency_key=idempotency_key
    )
    db.add(request)
    await db.flush()
    return await get_request(db, actor, request.id)


async def get_request(db: AsyncSession, actor: uuid.UUID, request_id: uuid.UUID) -> FriendRequestRead:
    row = (
        await db.execute(
            text("""select id, sender_id, receiver_id, status, created_at, resolved_at
                      from public.friend_request where id = :id"""),
            {"id": request_id},
        )
    ).mappings().one_or_none()
    if row is None:
        raise not_found()
    sender = await person(db, row["sender_id"])
    receiver = await person(db, row["receiver_id"])
    if sender is None or receiver is None or actor not in (row["sender_id"], row["receiver_id"]):
        raise not_found()
    return _request_read(row, sender, receiver)


async def resolve_request(
    db: AsyncSession, actor: uuid.UUID, request_id: uuid.UUID, action: str
) -> FriendRequestRead:
    if action not in {"accept", "decline", "cancel"}:
        raise not_found()
    preview = await get_request(db, actor, request_id)
    await lock_pair(db, preview.sender_id, preview.receiver_id)
    row = (
        await db.execute(
            text("""select id, sender_id, receiver_id, status, created_at, resolved_at
                      from public.friend_request where id = :id for update"""),
            {"id": request_id},
        )
    ).mappings().one_or_none()
    if row is None:
        raise not_found()

    sender = await person(db, row["sender_id"])
    receiver = await person(db, row["receiver_id"])
    assert sender is not None and receiver is not None
    current = _request_read(row, sender, receiver)

    if action == "cancel":
        if actor != row["sender_id"]:
            raise HTTPException(status_code=403, detail="Only the sender can cancel a request")
    elif actor != row["receiver_id"]:
        raise HTTPException(status_code=403, detail="Only the recipient can resolve this request")

    if action == "accept":
        if current.status == "accepted" and await are_friends(db, row["sender_id"], row["receiver_id"]):
            return current
        if current.status != "pending":
            raise conflict(f"This request is already {current.status}. Refresh before retrying.")
        low, high = sorted((row["sender_id"], row["receiver_id"]))
        # Pair lock already serializes accept; this avoids a needless constraint
        # error on an idempotent second acceptance.
        if not await are_friends(db, row["sender_id"], row["receiver_id"]):
            await db.execute(t_friend.insert().values(user1_id=low, user2_id=high))
            await db.flush()
    elif current.status == action or (action == "cancel" and current.status == "cancelled"):
        return current
    elif current.status != "pending":
        raise conflict(f"This request is already {current.status}. Refresh before retrying.")

    final_status = {"accept": "accepted", "decline": "declined", "cancel": "cancelled"}[action]
    now = datetime.datetime.now(datetime.timezone.utc)
    await db.execute(
        update(FriendRequest)
        .where(FriendRequest.id == request_id, FriendRequest.status == "pending")
        .values(status=final_status, resolved_at=now, resolved_by=actor)
    )
    if action == "accept":
        # Any opposite-direction pending row is superseded, never duplicated.
        await db.execute(
            update(FriendRequest)
            .where(
                FriendRequest.id != request_id,
                FriendRequest.status == "pending",
                FriendRequest.sender_id == row["receiver_id"],
                FriendRequest.receiver_id == row["sender_id"],
            )
            .values(status="revoked", resolved_at=now, resolved_by=actor)
        )
    return await get_request(db, actor, request_id)


async def are_friends(db: AsyncSession, first: uuid.UUID, second: uuid.UUID) -> bool:
    low, high = sorted((first, second))
    result = await db.execute(
        select(t_friend.c.user1_id).where(
            t_friend.c.user1_id == low, t_friend.c.user2_id == high
        )
    )
    return result.scalar_one_or_none() is not None


async def remove_friend(db: AsyncSession, actor: uuid.UUID, friend_id: uuid.UUID) -> None:
    await lock_pair(db, actor, friend_id)
    if not await are_friends(db, actor, friend_id):
        raise not_found()
    low, high = sorted((actor, friend_id))
    await db.execute(
        text("""delete from public.friend where user1_id = :low and user2_id = :high"""),
        {"low": str(low), "high": str(high)},
    )


async def badge(db: AsyncSession, actor: uuid.UUID) -> int:
    result = await db.execute(
        text("""select count(*) from public.friend_request
                 where receiver_id = :actor and status = 'pending'"""),
        {"actor": actor},
    )
    return int(result.scalar_one())


async def friendship_status(db: AsyncSession, actor: uuid.UUID, other: uuid.UUID) -> str:
    if await are_friends(db, actor, other):
        return "friend"
    status = (
        await db.execute(
            text("""select status from public.friend_request
                     where least(sender_id, receiver_id) = :low
                       and greatest(sender_id, receiver_id) = :high
                       and status = 'pending'"""),
            {"low": str(min(actor, other)), "high": str(max(actor, other))},
        )
    ).scalar_one_or_none()
    if status == "pending":
        row = (
            await db.execute(
                text("""select sender_id from public.friend_request
                         where least(sender_id, receiver_id) = :low
                           and greatest(sender_id, receiver_id) = :high
                           and status = 'pending'"""),
                {"low": str(min(actor, other)), "high": str(max(actor, other))},
            )
        ).scalar_one()
        return "pending_outgoing" if row == actor else "pending_incoming"
    return "not_friend"
