"""Apply canonical, already-signed balance deltas to group membership rows.

The caller must already hold the group advisory lock and deterministic
``user_group`` row locks from ``app.api.expense_guards``. This module performs
no locking of its own and never commits; ``get_db`` owns the transaction.
"""

from __future__ import annotations

import uuid
from decimal import Decimal

from sqlalchemy import bindparam, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import UserGroup
from app.schemas.balance import MemberExpense
from app.services.accounting import AccountingInvariantError, ExpenseValidationError
from app.services.money import MonetaryValueError, to_money


def _cumulative_money(stored: object, delta: Decimal, field: str) -> Decimal:
    """Add a signed delta to a stored cent value without leaving Decimal."""

    try:
        current = to_money(
            stored, field=field, allow_zero=True, allow_negative=True
        )
        return to_money(
            current + delta, field=field, allow_zero=True, allow_negative=True
        )
    except MonetaryValueError as exc:
        raise ExpenseValidationError(
            f"{field} exceeds NUMERIC(12,2) after a cumulative update"
        ) from exc


async def apply_expense(
    group_id: uuid.UUID, balances: list[MemberExpense], db: AsyncSession
) -> None:
    """Add signed deltas to ``user_group.balance`` and ``user_group.expense``."""

    stmt = (
        select(UserGroup)
        .where(UserGroup.group_id == bindparam("accounting_group_id"))
        .execution_options(populate_existing=True)
    )
    result = await db.execute(stmt, {"accounting_group_id": group_id})
    members = result.scalars().all()
    member_ids = {member.user_id for member in members}

    delta_map = {item.id: item for item in balances}
    unknown = set(delta_map) - member_ids
    if unknown:
        raise ExpenseValidationError(
            "cannot apply accounting deltas to non-members of the group"
        )

    updates = [
        {
            "b_group_id": group_id,
            "b_user_id": member.user_id,
            "b_balance": _cumulative_money(
                member.balance, delta_map[member.user_id].balance, "member balance"
            ),
            "b_expense": _cumulative_money(
                member.expense, delta_map[member.user_id].expense, "member expense"
            ),
        }
        for member in members
        if member.user_id in delta_map
    ]

    if not updates:
        return

    # Use the Core table so SQLAlchemy executemany treats each parameter dict as
    # a parameter set instead of an ORM per-row update keyed by the composite PK.
    stmt = (
        update(UserGroup.__table__)
        .where(UserGroup.group_id == bindparam("b_group_id"))
        .where(UserGroup.user_id == bindparam("b_user_id"))
        .values(balance=bindparam("b_balance"), expense=bindparam("b_expense"))
    )
    await db.execute(stmt, updates)


__all__ = ["apply_expense", "AccountingInvariantError"]
