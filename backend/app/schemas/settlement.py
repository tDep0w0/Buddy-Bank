from __future__ import annotations

import datetime
import re
import uuid
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.services.money import MonetaryValueError, to_money

PaymentMethod = Literal["cash", "venmo", "zelle", "bank_transfer", "other"]


def _money(value: object, field: str) -> Decimal:
    if not isinstance(value, str):
        raise ValueError(f"{field} must be a decimal string")
    try:
        return to_money(value, field=field, strict_decimals=True)
    except MonetaryValueError as exc:
        raise ValueError(str(exc)) from exc


def _date(value: object, field: str) -> datetime.date | None:
    if value is None:
        return None
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        raise ValueError(f"{field} must be YYYY-MM-DD")
    try:
        return datetime.date.fromisoformat(value)
    except ValueError as exc:
        raise ValueError(f"{field} must be a real calendar date") from exc


class PaymentMetadata(BaseModel):
    """Informational offline-bookkeeping metadata; never payment verification."""

    model_config = ConfigDict(extra="forbid")

    payment_method: PaymentMethod | None = None
    note: str | None = Field(default=None, max_length=500)
    occurred_on: datetime.date | None = None

    @field_validator("occurred_on", mode="before")
    @classmethod
    def validate_occurred_on(cls, value: object) -> datetime.date | None:
        return _date(value, "occurred_on")


class SettlementCreate(PaymentMetadata):
    """Immediate applied offline payment. Actor/borrower comes from auth."""

    lender_id: uuid.UUID
    amount: Decimal
    idempotency_key: uuid.UUID

    @field_validator("amount", mode="before")
    @classmethod
    def validate_amount(cls, value: object) -> Decimal:
        return _money(value, "amount")


class PaymentReportCreate(PaymentMetadata):
    """Borrower's report; no balance effect until the recipient confirms."""

    lender_id: uuid.UUID
    amount: Decimal
    idempotency_key: uuid.UUID

    @field_validator("amount", mode="before")
    @classmethod
    def validate_amount(cls, value: object) -> Decimal:
        return _money(value, "amount")


class SettlementRead(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")

    id: uuid.UUID
    group_id: uuid.UUID
    borrower_id: uuid.UUID
    lender_id: uuid.UUID
    amount: Decimal
    recorded_by: uuid.UUID
    idempotency_key: uuid.UUID
    created_at: datetime.datetime
    status: str = "applied_legacy"
    financial_effect_applied: bool = True
    payment_method: PaymentMethod | None = None
    note: str | None = None
    occurred_on: datetime.date | None = None
    confirmed_at: datetime.datetime | None = None
    confirmed_by: uuid.UUID | None = None
    disputed_at: datetime.datetime | None = None
    disputed_by: uuid.UUID | None = None
    cancelled_at: datetime.datetime | None = None
    cancelled_by: uuid.UUID | None = None
    reversal_correction_id: uuid.UUID | None = None


class CorrectionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(min_length=1, max_length=500)
    idempotency_key: uuid.UUID

    @field_validator("reason")
    @classmethod
    def validate_reason(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("reason is required")
        return value.strip()


class CorrectionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")

    id: uuid.UUID
    group_id: uuid.UUID
    settlement_id: uuid.UUID
    requester_id: uuid.UUID
    approver_id: uuid.UUID | None
    amount: Decimal
    reason: str
    status: str
    idempotency_key: uuid.UUID
    created_at: datetime.datetime
    resolved_at: datetime.datetime | None = None
