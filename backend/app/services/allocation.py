"""Exact largest-remainder allocation, shared by expenses and refunds."""
from decimal import Decimal
from typing import Mapping, TypeVar

K = TypeVar("K")


def allocate(total: int, weights: Mapping[K, int]) -> dict[K, int]:
    if total < 0 or not weights or any(weight <= 0 for weight in weights.values()):
        raise ValueError("Allocation requires a nonnegative total and positive weights")
    denominator = sum(weights.values())
    quotients = {key: divmod(total * weight, denominator) for key, weight in weights.items()}
    result = {key: pair[0] for key, pair in quotients.items()}
    leftover = total - sum(result.values())
    for key in sorted(weights, key=lambda key: (-quotients[key][1], str(key)))[:leftover]:
        result[key] += 1
    return result


def cents(amount: Decimal) -> int:
    return int(amount * 100)


def money(amount: int) -> Decimal:
    return Decimal(amount).scaleb(-2)
