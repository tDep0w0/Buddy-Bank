"""Authorized financial summaries built from the canonical unpaid debt edges."""

from __future__ import annotations

import uuid
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.schemas.phase10 import (
    DebtEdge,
    FinancialSummary,
    FriendDetail,
    FriendSummary,
    PaymentReportItem,
    SharedGroup,
)
from app.services.friendship import are_friends, person
from app.services.money import MonetaryValueError, ZERO, to_money

DEBT_QUERY = """
    select d.group_id, g.name as group_name, g.image_url, g.archived_at,
           ug.active as actor_active, other.active as other_active,
           d.borrower_id, d.lender_id, d.amount,
           borrower.realname as borrower_name, lender.realname as lender_name,
           (g.direct_pair_low is not null) as direct
      from public.debt d
      join public."group" g on g.id = d.group_id
      join public.user_group ug on ug.group_id = d.group_id and ug.user_id = :actor
      left join public.user_group other on other.group_id = d.group_id and other.user_id = :other
      join public."user" borrower on borrower.id = d.borrower_id
      join public."user" lender on lender.id = d.lender_id
     where not d.is_paid and d.amount > 0
       and (ug.active or (d.borrower_id = :actor or d.lender_id = :actor))
       and (cast(:group_id as uuid) is null or d.group_id = cast(:group_id as uuid))
     order by lower(g.name), g.id, lower(borrower.realname), d.id
"""


def _conflict(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)


def _edge(row, actor: uuid.UUID) -> DebtEdge:
    try:
        amount = to_money(row["amount"], field="outstanding debt", strict_decimals=True)
    except MonetaryValueError as exc:
        raise _conflict("Outstanding balances need review before display.") from exc
    return DebtEdge(
        group_id=row["group_id"],
        group_name=row["group_name"],
        borrower_id=row["borrower_id"],
        lender_id=row["lender_id"],
        borrower_name=row["borrower_name"],
        lender_name=row["lender_name"],
        amount=amount,
        can_record=row["borrower_id"] == actor and bool(row["actor_active"]),
        legacy=False,
    )


def _add_group(groups: dict[uuid.UUID, SharedGroup], row) -> SharedGroup:
    group = groups.get(row["group_id"])
    if group is None:
        group = groups[row["group_id"]] = SharedGroup(
            id=row["group_id"],
            name=row["group_name"],
            image_url=row["image_url"],
            archived=row["archived_at"] is not None,
            membership="active" if row["actor_active"] else "historical",
            direct=bool(row["direct"]),
        )
    return group


async def group_debts(
    db: AsyncSession, actor: uuid.UUID, group_id: uuid.UUID
) -> list[DebtEdge]:
    result = await db.execute(
        text(DEBT_QUERY),
        {"actor": actor, "other": actor, "group_id": group_id},
    )
    rows = result.mappings().all()
    if not rows:
        # Distinguish an empty authorized group from a foreign group.
        visible = await db.execute(
            text("""select 1 from public.user_group
                     where group_id = :g and user_id = :actor"""),
            {"g": group_id, "actor": actor},
        )
        if visible.scalar_one_or_none() is None:
            raise HTTPException(status_code=404, detail="Group not found")
    return [_edge(row, actor) for row in rows]


async def financial_summary(db: AsyncSession, actor: uuid.UUID) -> FinancialSummary:
    result = await db.execute(
        text(DEBT_QUERY), {"actor": actor, "other": actor, "group_id": None}
    )
    groups: dict[uuid.UUID, SharedGroup] = {}
    you_owe = ZERO
    owed_to_you = ZERO
    for row in result.mappings().all():
        edge = _edge(row, actor)
        group = _add_group(groups, row)
        if edge.borrower_id == actor:
            you_owe += edge.amount
            group.you_owe += edge.amount
        elif edge.lender_id == actor:
            owed_to_you += edge.amount
            group.owed_to_you += edge.amount
    return FinancialSummary(
        you_owe=you_owe, owed_to_you=owed_to_you, net=owed_to_you - you_owe,
        groups=list(groups.values()),
    )


async def friend_summaries(
    db: AsyncSession, actor: uuid.UUID
) -> list[FriendSummary]:
    """Per-friend snapshot for the existing friends screen."""

    friends = await db.execute(
        text("""
            select other.id, other.username, other.realname, other.image_url
              from public.friend f
              join public."user" other
                on other.id = case when f.user1_id = :actor then f.user2_id else f.user1_id end
             where f.user1_id = :actor or f.user2_id = :actor
             order by lower(other.realname), other.id
        """),
        {"actor": actor},
    )
    output: dict[uuid.UUID, FriendSummary] = {}
    for row in friends.mappings().all():
        output[row["id"]] = FriendSummary(
            id=row["id"], username=row["username"], realname=row["realname"],
            image_url=row["image_url"], groups=[],
        )
    if not output:
        return []
    debt_rows = await db.execute(
        text(DEBT_QUERY), {"actor": actor, "other": actor, "group_id": None}
    )
    for row in debt_rows.mappings().all():
        pair = {row["borrower_id"], row["lender_id"]}
        friend_id = next((value for value in pair if value in output), None)
        if friend_id is None:
            continue
        edge = _edge(row, actor)
        friend = output[friend_id]
        group = next((group for group in friend.groups if group.id == row["group_id"]), None)
        if group is None:
            group = _add_group({}, row)
            friend.groups.append(group)
        if edge.borrower_id == actor:
            friend.you_owe += edge.amount
            group.you_owe += edge.amount
        elif edge.lender_id == actor:
            friend.owed_to_you += edge.amount
            group.owed_to_you += edge.amount
    return list(output.values())


async def payment_reports_for_user(
    db: AsyncSession, actor: uuid.UUID, direction: str
) -> list[PaymentReportItem]:
    """Pending reports involving the actor, scoped to active group membership."""

    if direction == "incoming":
        party = "s.lender_id = :actor"
    elif direction == "outgoing":
        party = "s.borrower_id = :actor"
    else:
        raise ValueError("direction must be incoming or outgoing")
    result = await db.execute(
        text(f"""
            select s.id, s.group_id, g.name as group_name,
                   s.borrower_id, s.lender_id,
                   borrower.realname as borrower_name, lender.realname as lender_name,
                   s.amount, s.status, s.payment_method, s.note, s.occurred_on, s.created_at
              from public.settlement s
              join public."group" g on g.id = s.group_id
              join public.user_group membership
                on membership.group_id = s.group_id
               and membership.user_id = :actor and membership.active
              join public."user" borrower on borrower.id = s.borrower_id
              join public."user" lender on lender.id = s.lender_id
             where {party} and s.status = 'reported'
             order by s.created_at desc, s.id desc
             limit 100
        """),
        {"actor": actor},
    )
    return [
        PaymentReportItem(
            **dict(row),
            can_confirm=direction == "incoming",
            can_cancel=direction == "outgoing",
        )
        for row in result.mappings().all()
    ]


async def friend_detail(
    db: AsyncSession, actor: uuid.UUID, friend_id: uuid.UUID
) -> FriendDetail:
    profile = await person(db, friend_id)
    if profile is None or actor == friend_id:
        raise HTTPException(status_code=404, detail="Friend not found")
    if not await are_friends(db, actor, friend_id):
        raise HTTPException(status_code=403, detail="You are not friends with this user")
    result = await db.execute(text(DEBT_QUERY), {"actor": actor, "other": friend_id, "group_id": None})
    groups: dict[uuid.UUID, SharedGroup] = {}
    debts: list[DebtEdge] = []
    you_owe = ZERO
    owed_to_you = ZERO
    for row in result.mappings().all():
        pair = {row["borrower_id"], row["lender_id"]}
        if pair != {actor, friend_id}:
            continue
        edge = _edge(row, actor)
        debts.append(edge)
        group = _add_group(groups, row)
        if edge.borrower_id == actor:
            you_owe += edge.amount
            group.you_owe += edge.amount
        else:
            owed_to_you += edge.amount
            group.owed_to_you += edge.amount
    # Shared groups with no current debt are still useful navigation.
    shared = await db.execute(
        text("""select g.id as group_id, g.name as group_name, g.image_url, g.archived_at,
                       self.active as actor_active, (g.direct_pair_low is not null) as direct
                  from public.user_group self
                  join public.user_group mate on mate.group_id = self.group_id
                  join public."group" g on g.id = self.group_id
                 where self.user_id = :actor and mate.user_id = :friend
                 order by lower(g.name), g.id"""),
        {"actor": actor, "friend": friend_id},
    )
    for row in shared.mappings().all():
        _add_group(groups, row)
    return FriendDetail(
        friend=profile,
        friendship_status="friend",
        you_owe=you_owe,
        owed_to_you=owed_to_you,
        net=owed_to_you - you_owe,
        groups=list(groups.values()),
        debts=debts,
    )
