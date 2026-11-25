"""Canonical money representation and deterministic allocation helpers.

All accounting arithmetic and database persistence use :class:`decimal.Decimal`.
The ORM mappings require migration ``002_expense_money_numeric.sql`` to be
applied before deployment; values are quantized to exact cents here.
"""

from __future__ import annotations

import uuid
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Mapping, Sequence

MONEY_QUANTUM = Decimal("0.01")
ZERO = Decimal("0.00")
MAX_MONEY = Decimal("9999999999.99")  # NUMERIC(12,2)


class MonetaryValueError(ValueError):
    """Raised when a monetary input cannot be represented as canonical cents."""


class AccountingInvariantError(RuntimeError):
    """Raised when a contribution would violate an accounting invariant."""


def quantize_money(value: Decimal) -> Decimal:
    """Quantize a finite Decimal to exact cents with deterministic rounding."""

    try:
        return value.quantize(MONEY_QUANTUM, rounding=ROUND_HALF_UP)
    except InvalidOperation as exc:
        # Decimal context precision can be exceeded by very large exponents
        # before the caller reaches the range check in ``to_money``.
        raise MonetaryValueError("money value is outside the supported range") from exc


def to_money(
    value: object,
    *,
    field: str = "amount",
    allow_zero: bool = False,
    allow_negative: bool = False,
    strict_decimals: bool = False,
) -> Decimal:
    """Parse, validate and quantize a monetary value to canonical cents."""

    if isinstance(value, bool):
        raise MonetaryValueError(f"{field} must be a number, not a boolean")

    try:
        # ``str`` avoids inheriting binary float artifacts (e.g. 0.1 -> 0.1).
        parsed = value if isinstance(value, Decimal) else Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise MonetaryValueError(f"{field} must be a valid decimal number") from exc

    if not parsed.is_finite():
        raise MonetaryValueError(f"{field} must be finite")

    # Reject out-of-range magnitudes before quantize(): Decimal("1e26") has a
    # quantized exponent that exceeds the default context precision and would
    # otherwise escape as a raw InvalidOperation instead of a validation error.
    if abs(parsed) > MAX_MONEY:
        raise MonetaryValueError(f"{field} exceeds the supported range")

    quantized = quantize_money(parsed)
    if strict_decimals and parsed != quantized:
        raise MonetaryValueError("must not have sub-cent precision")
    if abs(quantized) > MAX_MONEY:
        # ROUND_HALF_UP can push a sub-cent value over NUMERIC(12,2).
        raise MonetaryValueError(f"{field} exceeds the supported range")

    if not allow_zero and quantized == ZERO:
        raise MonetaryValueError(f"{field} must be greater than zero")
    if not allow_negative and quantized < ZERO:
        raise MonetaryValueError(f"{field} must not be negative")

    return quantized


def allocate_evenly(
    amount: Decimal, user_ids: Sequence[uuid.UUID]
) -> list[tuple[uuid.UUID, Decimal]]:
    """Split a positive amount into cents; remainder goes to sorted UUID order."""

    canonical = to_money(amount, field="amount")
    if not user_ids:
        raise MonetaryValueError("at least one participant is required")
    if len(set(user_ids)) != len(user_ids):
        raise MonetaryValueError("each participant must appear only once")

    total_cents = int(canonical / MONEY_QUANTUM)
    base_cents, remainder = divmod(total_cents, len(user_ids))
    ordered = sorted(user_ids, key=lambda user_id: str(user_id))

    allocations: list[tuple[uuid.UUID, Decimal]] = []
    for index, user_id in enumerate(ordered):
        cents = base_cents + (1 if index < remainder else 0)
        allocations.append((user_id, quantize_money(Decimal(cents) * MONEY_QUANTUM)))

    if sum(value for _, value in allocations) != canonical:
        raise AccountingInvariantError("allocation did not preserve the total amount")
    return allocations


def assert_zero_sum(deltas: Mapping[uuid.UUID, Decimal]) -> None:
    if sum(deltas.values(), ZERO) != ZERO:
        raise AccountingInvariantError("balance deltas must sum to zero")
