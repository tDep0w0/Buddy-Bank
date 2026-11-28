"""Greedy debt rebuild from balances, keeping legacy paid rows as history.

After migration 006, each debt row has its own identity and a partial unique
index protects the one current unpaid obligation for a member pair. Paid rows
remain unchanged; outstanding rows are disposable derived state.
"""

from __future__ import annotations

import uuid
from decimal import Decimal
from typing import Iterable

from sqlalchemy import bindparam, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Debt, UserGroup
from app.services.accounting import DebtObligation
from app.services.money import ZERO, to_money


class DebtBalanceInvariantError(RuntimeError):
    """A group's stored balances do not sum to zero before debt rebuild."""


def compute_debt_obligations(
    members: Iterable[UserGroup],
) -> list[DebtObligation]:
    """Deterministic largest-debtor/largest-creditor matching, in cents."""

    debtors: list[dict[str, object]] = []
    creditors: list[dict[str, object]] = []
    balances: list[Decimal] = []

    for member in members:
        balance = to_money(
            member.balance, field="member balance", allow_zero=True, allow_negative=True
        )
        balances.append(balance)
        if balance < ZERO:
            debtors.append({"user_id": member.user_id, "amount": -balance})
        elif balance > ZERO:
            creditors.append({"user_id": member.user_id, "amount": balance})

    if sum(balances, ZERO) != ZERO:
        raise DebtBalanceInvariantError(
            "cannot rebuild debts: group balances do not sum to zero"
        )

    debtors.sort(key=lambda item: (-item["amount"], str(item["user_id"])))
    creditors.sort(key=lambda item: (-item["amount"], str(item["user_id"])))

    obligations: list[DebtObligation] = []
    i = j = 0
    while i < len(debtors) and j < len(creditors):
        debtor, creditor = debtors[i], creditors[j]
        settle = min(debtor["amount"], creditor["amount"])
        if settle > ZERO:
            obligations.append(
                DebtObligation(
                    borrower_id=debtor["user_id"],
                    lender_id=creditor["user_id"],
                    amount=settle,
                )
            )
        debtor["amount"] -= settle
        creditor["amount"] -= settle
        if debtor["amount"] <= ZERO:
            i += 1
        if creditor["amount"] <= ZERO:
            j += 1

    return obligations


async def refresh_debt(group_id: uuid.UUID, db: AsyncSession) -> None:
    """Rebuild unpaid debt rows for one group, preserving paid history."""

    member_stmt = (
        select(UserGroup)
        .where(UserGroup.group_id == bindparam("debt_group_id"))
        .execution_options(populate_existing=True)
    )
    members = (
        await db.execute(member_stmt, {"debt_group_id": group_id})
    ).scalars().all()
    obligations = compute_debt_obligations(members)

    debt_stmt = (
        select(Debt)
        .where(Debt.group_id == bindparam("debt_existing_group_id"))
        .execution_options(populate_existing=True)
    )
    existing = (
        await db.execute(debt_stmt, {"debt_existing_group_id": group_id})
    ).scalars().all()

    for debt in existing:
        if not debt.is_paid:
            await db.delete(debt)

    # Flush deletions before inserting replacements. The migration's partial
    # unique index permits one unpaid row per pair, and SQLAlchemy may otherwise
    # issue INSERT before DELETE in one unit of work. This remains inside the
    # caller-owned transaction and is not an intermediate commit.
    await db.flush()

    if obligations:
        db.add_all(
            [
                Debt(
                    group_id=group_id,
                    borrower_id=obligation.borrower_id,
                    lender_id=obligation.lender_id,
                    amount=to_money(
                        obligation.amount, field="debt amount", allow_zero=True
                    ),
                    is_paid=False,
                )
                for obligation in obligations
            ]
        )

    await db.flush()
