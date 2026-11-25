"""Reusable authorization guards for expense routes.

The current ``expense`` table has no reliable creator/owner column. ``payer_id``
is only a foreign key to the paying user and is intentionally not treated as an
owner. Until an ownership field and policy are approved, mutation routes remain
explicitly disabled after group-level authorization succeeds.

Required future schema change for creator-only mutation:
- add ``expense.created_by uuid not null`` with an FK to ``public.user(id)``;
- backfill existing rows using a product-approved policy (cannot be inferred
  from ``payer_id``);
- have the backend set ``created_by`` from the authenticated identity on insert;
- regenerate ORM/generated DB types and review RLS/policy implications.
"""

from __future__ import annotations

import uuid

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Expense as DBExpense
from app.db.models import UserGroup

MUTATION_DISABLED_DETAIL = (
    "Expense mutation is disabled until an owner field and ownership policy "
    "are approved"
)


async def require_group_member(
    db: AsyncSession,
    user_id: uuid.UUID,
    group_id: uuid.UUID,
    *,
    lock: bool = False,
) -> None:
    """Reject the request unless ``user_id`` belongs to ``group_id``.

    ``lock=True`` locks the membership row for the duration of the transaction
    so a concurrent membership revocation cannot race a create operation.
    """

    stmt = select(UserGroup).where(
        UserGroup.user_id == user_id,
        UserGroup.group_id == group_id,
    )
    if lock:
        stmt = stmt.with_for_update()

    result = await db.execute(stmt)
    if result.scalar_one_or_none() is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized for this group",
        )


async def get_authorized_expense(
    db: AsyncSession,
    user_id: uuid.UUID,
    expense_id: uuid.UUID,
    *,
    lock: bool = False,
) -> DBExpense:
    """Load an expense and authorize against the group stored on the expense.

    The group is never taken from request data. ``lock=True`` locks the expense
    row so authorization and any follow-up operation observe the same group.
    """

    stmt = select(DBExpense).where(DBExpense.id == expense_id)
    if lock:
        stmt = stmt.with_for_update()

    result = await db.execute(stmt)
    expense = result.scalar_one_or_none()
    if expense is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Expense not found",
        )

    await require_group_member(db, user_id, expense.group_id, lock=lock)
    return expense


def mutation_disabled() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail=MUTATION_DISABLED_DETAIL,
    )
