from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthenticatedUser, get_current_user
from app.db.deps import get_db
from app.services.money import MonetaryValueError, to_money

router = APIRouter(tags=["friends"])


class GroupDebtSummary(BaseModel):
    id: UUID
    name: str
    you_owe: Decimal = Decimal("0.00")
    owed_to_you: Decimal = Decimal("0.00")


class FriendFinancialSummary(BaseModel):
    id: UUID
    username: str
    realname: str
    image_url: str | None
    you_owe: Decimal = Decimal("0.00")
    owed_to_you: Decimal = Decimal("0.00")
    groups: list[GroupDebtSummary]


@router.get("/financial-summary", response_model=list[FriendFinancialSummary])
async def get_friend_financial_summary(
    actor: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # Use a single statement snapshot. The left joins include settled friends
    # and shared groups, but never paid rows or groups either user cannot read.
    result = await db.execute(text("""
        with friends as (
            select distinct case when user1_id = :actor then user2_id else user1_id end as id
              from public.friend where :actor in (user1_id, user2_id)
        ), shared as (
            select member.user_id as friend_id, g.id, g.name
              from public.user_group self
              join public.user_group member on member.group_id = self.group_id
              join friends f on f.id = member.user_id
              join public."group" g on g.id = self.group_id
             where self.user_id = :actor and self.active and member.active
        )
        select f.id, u.username, u.realname, u.image_url, s.id as group_id, s.name,
               d.borrower_id = :actor as actor_owes, d.amount::numeric as amount
          from friends f join public."user" u on u.id = f.id
          left join shared s on s.friend_id = f.id
          left join public.debt d on d.group_id = s.id and not d.is_paid and (
               (d.borrower_id = :actor and d.lender_id = f.id) or
               (d.borrower_id = f.id and d.lender_id = :actor))
         order by lower(u.realname), f.id, lower(s.name), s.id
    """), {"actor": actor.id})
    friends: dict[UUID, FriendFinancialSummary] = {}
    groups: dict[tuple[UUID, UUID], GroupDebtSummary] = {}
    try:
        for row in result.mappings():
            friend = friends.get(row.id)
            if friend is None:
                friend = friends[row.id] = FriendFinancialSummary(
                    id=row.id, username=row.username, realname=row.realname, image_url=row.image_url, groups=[]
                )
            if row.group_id is None:
                continue
            key = (row.id, row.group_id)
            group = groups.get(key)
            if group is None:
                group = groups[key] = GroupDebtSummary(id=row.group_id, name=row.name)
                friend.groups.append(group)
            if row.amount is None:
                continue
            amount = to_money(row.amount, field="outstanding debt", strict_decimals=True)
            if row.actor_owes:
                friend.you_owe += amount
                group.you_owe += amount
            else:
                friend.owed_to_you += amount
                group.owed_to_you += amount
    except MonetaryValueError as exc:
        raise HTTPException(status_code=409, detail="Outstanding balances need review before they can be displayed.") from exc
    return list(friends.values())
