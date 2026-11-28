import datetime
from decimal import Decimal
from types import SimpleNamespace
from uuid import UUID

import pytest
from pydantic import ValidationError

from app.db.models import ExpenseCategory
from app.schemas.balance import MemberExpense
from app.schemas.expense import ExpenseCreate, ExpenseRead

PAYER = UUID("11111111-1111-4111-8111-111111111111")
BOB = UUID("22222222-2222-4222-8222-222222222222")
GROUP = UUID("33333333-3333-4333-8333-333333333333")


def _payload(**overrides):
    payload = {
        "payer_id": str(PAYER),
        "group_id": str(GROUP),
        "amount": "30.00",
        "description": "dinner",
        "category": "fd",
        "splits": [
            {"user_id": str(PAYER), "amount": "10.00"},
            {"user_id": str(BOB), "amount": "20.00"},
        ],
    }
    payload.update(overrides)
    return payload


def test_valid_expense_uses_decimal_amounts():
    model = ExpenseCreate.model_validate(_payload())

    assert model.amount == Decimal("30.00")
    assert all(isinstance(split.amount, Decimal) for split in model.splits)


@pytest.mark.parametrize(
    "bad_amount", ["-1.00", "0", "NaN", "Infinity", "-Infinity", "10.001", "10000000000.00"]
)
def test_invalid_amount_is_rejected(bad_amount):
    with pytest.raises(ValidationError):
        ExpenseCreate.model_validate(_payload(amount=bad_amount))


@pytest.mark.parametrize("bad_price", ["-1.00", "0", "NaN", "10.001"])
def test_invalid_item_price_is_rejected(bad_price):
    with pytest.raises(ValidationError):
        ExpenseCreate.model_validate(
            _payload(
                items=[
                    {
                        "name": "drink",
                        "price": bad_price,
                        "splits": [
                            {"user_id": str(PAYER), "amount": "10.00"},
                            {"user_id": str(BOB), "amount": "20.00"},
                        ],
                    }
                ]
            )
        )


def test_duplicate_top_level_split_users_rejected():
    with pytest.raises(ValidationError, match="only once"):
        ExpenseCreate.model_validate(
            _payload(
                splits=[
                    {"user_id": str(BOB), "amount": "10.00"},
                    {"user_id": str(BOB), "amount": "20.00"},
                ]
            )
        )


def test_zero_top_level_split_rejected_for_new_writes():
    with pytest.raises(ValidationError, match="greater than zero"):
        ExpenseCreate.model_validate(
            _payload(
                splits=[
                    {"user_id": str(PAYER), "amount": "0.00"},
                    {"user_id": str(BOB), "amount": "30.00"},
                ]
            )
        )


def test_durable_receipt_path_is_accepted():
    path = f"{GROUP}/99999999-9999-4999-8999-999999999999.jpg"
    assert ExpenseCreate.model_validate(_payload(receipt_image_url=path)).receipt_image_url == path


@pytest.mark.parametrize(
    "path",
    [
        "https://example.supabase.co/storage/v1/object/sign/receipts/file.jpg?token=abc",
        "11111111-1111-4111-8111-111111111111/99999999-9999-4999-8999-999999999999.jpg",
        f"{GROUP}/not-a-uuid.jpg",
        f"{GROUP}/99999999-9999-4999-8999-999999999999.exe",
    ],
)
def test_invalid_receipt_path_is_rejected(path):
    with pytest.raises(ValidationError, match="receipt_image_url"):
        ExpenseCreate.model_validate(_payload(receipt_image_url=path))


def test_duplicate_item_split_users_rejected():
    with pytest.raises(ValidationError, match="only once"):
        ExpenseCreate.model_validate(
            _payload(
                items=[
                    {
                        "name": "drink",
                        "price": "30.00",
                        "splits": [
                            {"user_id": str(BOB), "amount": "10.00"},
                            {"user_id": str(BOB), "amount": "20.00"},
                        ],
                    }
                ]
            )
        )


def test_top_level_split_sum_must_match_amount():
    with pytest.raises(ValidationError, match="split amounts must equal"):
        ExpenseCreate.model_validate(
            _payload(
                splits=[
                    {"user_id": str(PAYER), "amount": "10.00"},
                    {"user_id": str(BOB), "amount": "19.99"},
                ]
            )
        )


def test_item_allocations_must_aggregate_to_top_level():
    with pytest.raises(ValidationError, match="aggregate exactly"):
        ExpenseCreate.model_validate(
            _payload(
                items=[
                    {
                        "name": "drink",
                        "price": "30.00",
                        "splits": [
                            {"user_id": str(PAYER), "amount": "20.00"},
                            {"user_id": str(BOB), "amount": "10.00"},
                        ],
                    }
                ]
            )
        )


def test_read_schemas_use_pydantic_v2_from_attributes():
    expense = SimpleNamespace(
        id=UUID("44444444-4444-4444-8444-444444444444"),
        payer_id=PAYER,
        group_id=GROUP,
        created_by=PAYER,
        receipt_image_url=None,
        amount=30.0,
        description="dinner",
        category=ExpenseCategory.FD,
        created_at=datetime.datetime(2026, 1, 1),
        splits=[],
        items=[],
    )

    model = ExpenseRead.model_validate(expense)

    assert model.amount == Decimal("30.00")
    assert model.created_by == PAYER


def test_member_expense_from_attributes():
    delta = SimpleNamespace(id=BOB, balance="-20.00", expense="20.00")

    model = MemberExpense.model_validate(delta)

    assert model.balance == Decimal("-20.00")
    assert model.expense == Decimal("20.00")
