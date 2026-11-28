from __future__ import annotations

import datetime
import uuid
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, field_validator

from app.services.money import MonetaryValueError, to_money


class SettlementCreate(BaseModel):
    """Full offline payment request. Actor/borrower comes from auth, never body."""

    model_config = ConfigDict(extra="forbid")

    lender_id: uuid.UUID
    amount: Decimal
    idempotency_key: uuid.UUID

    @field_validator("amount", mode="before")
    @classmethod
    def validate_amount(cls, value: object) -> Decimal:
        if not isinstance(value, str):
            raise ValueError("amount must be a decimal string")
        try:
            return to_money(value, field="amount", strict_decimals=True)
        except MonetaryValueError as exc:
            raise ValueError(str(exc)) from exc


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
