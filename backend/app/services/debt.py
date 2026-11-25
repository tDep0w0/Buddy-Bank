"""Greedy debt rebuild that preserves historical paid rows.

This is not a settlement implementation: it only recomputes the current unpaid
``Debt`` rows from ``user_group.balance``. Paid rows are never deleted or
rewritten. If a recomputed obligation would reuse the primary key of a paid
row, refresh fails before any write instead of silently discarding history.
"""

from __future__ import annotations

import uuid
from decimal import Decimal
from typing import Iterable, Sequence

from sqlalchemy import bindparam, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Debt, UserGroup
from app.services.accounting import DebtObligation
from app.services.money import ZERO, to_money


class DebtBalanceInvariantError(RuntimeError):
    """A group's stored balances do not sum to zero before debt rebuild."""


class DebtRefreshConflict(RuntimeError):
    """A recomputed unpaid debt collides with a preserved paid debt row."""

    def __init__(
        self,
        group_id: uuid.UUID,
        conflicts: Sequence[tuple[uuid.UUID, uuid.UUID]],
    ) -> None:
        self.group_id = group_id
        self.conflicts = tuple(conflicts)
        rendered = ", ".join(
            f"borrower={borrower} lender={lender}"
            for borrower, lender in self.conflicts
        )
        super().__init__(
            "cannot rebuild debts: paid debt rows already exist for "
            f"{rendered}; manual review is required"
        )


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


def find_paid_debt_conflicts(
    obligations: Iterable[DebtObligation], existing_debts: Iterable[Debt]
) -> list[tuple[uuid.UUID, uuid.UUID]]:
    """Return (borrower, lender) keys that would collide with paid rows."""

    paid_keys = {
        (debt.borrower_id, debt.lender_id)
        for debt in existing_debts
        if debt.is_paid
    }
    proposed = {
        (obligation.borrower_id, obligation.lender_id) for obligation in obligations
    }
    return sorted(proposed & paid_keys, key=lambda key: (str(key[0]), str(key[1])))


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

    conflicts = find_paid_debt_conflicts(obligations, existing)
    if conflicts:
        # Fail before deleting or inserting anything; get_db rolls back the
        # surrounding expense mutation as one unit.
        raise DebtRefreshConflict(group_id, conflicts)

    for debt in existing:
        if not debt.is_paid:
            await db.delete(debt)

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
