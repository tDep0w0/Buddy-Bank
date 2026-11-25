"""Apply canonical, already-signed balance deltas to group membership rows.

The caller must already hold the group advisory lock and deterministic
``user_group`` row locks from ``app.api.expense_guards``. This module performs
no locking of its own and never commits; ``get_db`` owns the transaction.
"""

from __future__ import annotations

import uuid

from sqlalchemy import bindparam, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import UserGroup
from app.schemas.balance import MemberExpense
from app.services.accounting import AccountingInvariantError, ExpenseValidationError
from app.services.money import to_db_number, to_money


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
            "b_balance": to_db_number(
                to_money(member.balance, field="stored balance", allow_zero=True, allow_negative=True)
                + delta_map[member.user_id].balance
            ),
            "b_expense": to_db_number(
                to_money(member.expense, field="stored expense", allow_zero=True, allow_negative=True)
                + delta_map[member.user_id].expense
            ),
        }
        for member in members
        if member.user_id in delta_map
    ]

    if not updates:
        return

    stmt = (
        update(UserGroup)
        .where(UserGroup.group_id == bindparam("b_group_id"))
        .where(UserGroup.user_id == bindparam("b_user_id"))
        .values(balance=bindparam("b_balance"), expense=bindparam("b_expense"))
        .execution_options(synchronize_session=False)
    )
    await db.execute(stmt, updates)


__all__ = ["apply_expense", "AccountingInvariantError"]
