"""Recompute the receipt from corrected fields, independent of the client/AI."""
from decimal import Decimal

from app.services.allocation import allocate, cents


def amount(value):
    return cents(Decimal(value)) if value is not None else 0


def receipt_payables(summary, lines):
    base = {}
    for index, line in enumerate(lines):
        payable = amount(line.line_total)
        if line.quantity is not None and line.unit_price is not None:
            if line.quantity * amount(line.unit_price) - amount(line.discount) != payable:
                raise ValueError(f"Item {index + 1}: quantity, unit price and line discount do not match the net line total")
        base[index] = payable
    subtotal = sum(base.values())
    discount = amount(summary.discount)
    extras = sum(amount(getattr(summary, name)) for name in ("tax", "tip", "fees"))
    if not base or subtotal != amount(summary.subtotal) or discount > subtotal:
        raise ValueError("Receipt lines, subtotal or discount do not reconcile")
    if discount:
        reductions = allocate(discount, {i: value for i, value in base.items() if value})
        base = {i: value - reductions.get(i, 0) for i, value in base.items()}
    if extras:
        if not any(base.values()):
            raise ValueError("Adjustments cannot be distributed across a zero net subtotal")
        additions = allocate(extras, {i: value for i, value in base.items() if value})
        base = {i: value + additions.get(i, 0) for i, value in base.items()}
    if sum(base.values()) <= 0 or sum(base.values()) != amount(summary.confirmed_total):
        raise ValueError("Computed receipt total must equal the confirmed grand total")
    return list(base.values())
