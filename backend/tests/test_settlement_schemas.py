from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.schemas.settlement import SettlementCreate


@pytest.mark.parametrize("amount", ["NaN", "Infinity", "-1.00", "0.00", "0.001", "10000000000.00", 1.25])
def test_settlement_create_rejects_nonpositive_nonexact_or_nonstring_amount(amount):
    with pytest.raises(ValidationError):
        SettlementCreate(
            lender_id="11111111-1111-4111-8111-111111111111",
            amount=amount,
            idempotency_key="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        )


def test_settlement_create_accepts_exact_decimal_string():
    request = SettlementCreate(
        lender_id="11111111-1111-4111-8111-111111111111",
        amount="12.34",
        idempotency_key="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    )

    assert request.amount == Decimal("12.34")
