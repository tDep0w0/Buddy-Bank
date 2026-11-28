from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.expense import ExpenseCreate, PayerContribution


class RefundCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    occurred_on: date
    note: str | None = Field(default=None, max_length=500)
    recipients: list[PayerContribution] = Field(min_length=1, max_length=200)

    @field_validator("occurred_on", mode="before")
    @classmethod
    def validate_date(cls, value):
        if value is None:
            raise ValueError("Refund date is required")
        return ExpenseCreate.validate_occurrence_date(value)

    @field_validator("recipients")
    @classmethod
    def unique_recipients(cls, values):
        if len({row.user_id for row in values}) != len(values):
            raise ValueError("Refund recipients must be unique")
        return values


class RefundRead(RefundCreate):
    id: UUID
    expense_id: UUID
    actor_id: UUID
    amount: Decimal
    created_at: datetime
    reductions: list[PayerContribution]
