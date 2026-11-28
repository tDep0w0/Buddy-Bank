"""Canonical expense contribution model shared by create/update/delete.

The expense-level (top-level) splits are the canonical allocation. Item splits
are stored for display only and must aggregate exactly to the top-level splits;
accounting never applies both, which prevents double counting.
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from dataclasses import dataclass
from decimal import Decimal
from typing import Any, Iterable, Sequence

from app.schemas.balance import MemberExpense
from app.services.money import (
    ZERO,
    AccountingInvariantError,
    assert_zero_sum,
    quantize_money,
    to_money,
)


class ExpenseValidationError(ValueError):
    """Raised for structurally invalid expense split data."""


@dataclass(frozen=True)
class Allocation:
    user_id: uuid.UUID
    amount: Decimal


@dataclass(frozen=True)
class DebtObligation:
    borrower_id: uuid.UUID
    lender_id: uuid.UUID
    amount: Decimal


@dataclass(frozen=True)
class ExpenseContribution:
    group_id: uuid.UUID
    payer_id: uuid.UUID
    amount: Decimal
    allocations: tuple[Allocation, ...]

    @classmethod
    def _from_splits(
        cls,
        group_id: uuid.UUID,
        payer_id: uuid.UUID,
        amount: object,
        splits: Iterable[tuple[uuid.UUID, object]],
        *,
        allow_zero: bool,
        reject_duplicates: bool,
    ) -> "ExpenseContribution":
        canonical_amount = to_money(amount, field="expense amount")
        totals: dict[uuid.UUID, Decimal] = {}
        seen: set[uuid.UUID] = set()

        for user_id, raw_share in splits:
            if reject_duplicates and user_id in seen:
                raise ExpenseValidationError(
                    "each participant may appear only once in splits"
                )
            seen.add(user_id)
            share = to_money(raw_share, field="split amount", allow_zero=allow_zero)
            totals[user_id] = totals.get(user_id, ZERO) + share

        if sum(totals.values(), ZERO) != canonical_amount:
            raise ExpenseValidationError("split amounts must equal the expense amount")

        allocations = tuple(
            Allocation(user_id=user_id, amount=quantize_money(share))
            for user_id, share in sorted(totals.items(), key=lambda entry: str(entry[0]))
        )
        return cls(
            group_id=group_id,
            payer_id=payer_id,
            amount=canonical_amount,
            allocations=allocations,
        )

    @classmethod
    def from_request(
        cls,
        group_id: uuid.UUID,
        payer_id: uuid.UUID,
        amount: object,
        splits: Sequence[tuple[uuid.UUID, object]],
    ) -> "ExpenseContribution":
        return cls._from_splits(
            group_id,
            payer_id,
            amount,
            splits,
            allow_zero=False,
            reject_duplicates=True,
        )

    @classmethod
    def from_stored(
        cls,
        group_id: uuid.UUID,
        payer_id: uuid.UUID,
        amount: object,
        splits: Sequence[tuple[uuid.UUID, object]],
    ) -> "ExpenseContribution":
        """Aggregate legacy duplicate/zero rows so reversal stays faithful."""

        return cls._from_splits(
            group_id,
            payer_id,
            amount,
            splits,
            allow_zero=True,
            reject_duplicates=False,
        )

    def balance_deltas(self) -> dict[uuid.UUID, Decimal]:
        """Net balance change: payer credited, each participant debited."""

        deltas: dict[uuid.UUID, Decimal] = defaultdict(lambda: ZERO)
        deltas[self.payer_id] += self.amount
        for allocation in self.allocations:
            deltas[allocation.user_id] -= allocation.amount

        canonical = {
            user_id: quantize_money(value)
            for user_id, value in deltas.items()
            if quantize_money(value) != ZERO
        }
        assert_zero_sum(canonical)
        return canonical

    def member_expenses(self, sign: int = 1) -> list[MemberExpense]:
        """Return signed ``MemberExpense`` deltas for balance/expense columns."""

        if sign not in (1, -1):
            raise ValueError("sign must be 1 (apply) or -1 (reverse)")

        multiplier = Decimal(sign)
        deltas = self.balance_deltas()
        share_map = {
            allocation.user_id: allocation.amount for allocation in self.allocations
        }
        users = sorted(set(deltas) | set(share_map), key=lambda user_id: str(user_id))

        result = [
            MemberExpense(
                id=user_id,
                balance=quantize_money(multiplier * deltas.get(user_id, ZERO)),
                expense=quantize_money(multiplier * share_map.get(user_id, ZERO)),
            )
            for user_id in users
        ]

        assert_zero_sum({item.id: item.balance for item in result})
        if sum((item.expense for item in result), ZERO) != multiplier * self.amount:
            raise AccountingInvariantError(
                "allocated spend must equal contribution amount"
            )
        return result


def validate_expense_request(expense_data: Any) -> ExpenseContribution:
    """Validate top-level and item allocations before touching the database."""

    contribution = ExpenseContribution.from_request(
        expense_data.group_id,
        expense_data.payer_id,
        expense_data.amount,
        [(split.user_id, split.amount) for split in expense_data.splits],
    )

    if not expense_data.items:
        return contribution

    expected_shares = {item.user_id: item.amount for item in contribution.allocations}
    item_total = ZERO
    aggregate: dict[uuid.UUID, Decimal] = {}

    for item in expense_data.items:
        price = to_money(item.price, field="item price")
        item_total += price
        item_share_total = ZERO
        seen: set[uuid.UUID] = set()

        for split in item.splits:
            if split.user_id in seen:
                raise ExpenseValidationError(
                    "each participant may appear only once per item"
                )
            seen.add(split.user_id)
            share = to_money(split.amount, field="item split amount")
            item_share_total += share
            aggregate[split.user_id] = aggregate.get(split.user_id, ZERO) + share

        if item_share_total != price:
            raise ExpenseValidationError("item split amounts must equal the item price")

    if item_total != contribution.amount:
        raise ExpenseValidationError("item prices must equal the expense amount")

    canonical_aggregate = {
        user_id: quantize_money(amount) for user_id, amount in aggregate.items()
    }
    if canonical_aggregate != expected_shares:
        raise ExpenseValidationError(
            "item splits must aggregate exactly to the top-level splits"
        )
    return contribution


def combine_member_expenses(
    *groups: Iterable[MemberExpense],
) -> list[MemberExpense]:
    """Merge signed deltas into one apply-expense call per mutation."""

    totals: dict[uuid.UUID, list[Decimal]] = defaultdict(lambda: [ZERO, ZERO])
    for group in groups:
        for item in group:
            totals[item.id][0] += quantize_money(item.balance)
            totals[item.id][1] += quantize_money(item.expense)

    balances = {
        user_id: quantize_money(values[0]) for user_id, values in totals.items()
    }
    assert_zero_sum(balances)

    return [
        MemberExpense(
            id=user_id,
            balance=quantize_money(values[0]),
            expense=quantize_money(values[1]),
        )
        for user_id, values in sorted(totals.items(), key=lambda entry: str(entry[0]))
    ]
