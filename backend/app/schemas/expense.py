from __future__ import annotations

import datetime
import re
import uuid
from decimal import Decimal
from typing import Annotated, Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.db.models import ExpenseCategory
from app.schemas.receipt import LedgerReceiptLine, ReceiptSummary
from app.services.money import MonetaryValueError, to_money


def _positive_money(value: object, field: str) -> Decimal:
    try:
        return to_money(value, field=field, strict_decimals=True)
    except MonetaryValueError as exc:
        raise ValueError(str(exc)) from exc


def _read_money(value: object, field: str) -> Decimal:
    try:
        return to_money(
            value,
            field=field,
            allow_zero=True,
            strict_decimals=False,
        )
    except MonetaryValueError as exc:
        raise ValueError(str(exc)) from exc


class AllocationRule(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Literal["equal", "percentage", "shares", "quantity"]
    weights: dict[uuid.UUID, Annotated[int, Field(strict=True, gt=0, le=1_000_000)]] = Field(min_length=1, max_length=200)


class PayerContribution(BaseModel):
    model_config = ConfigDict(extra="forbid")
    user_id: uuid.UUID
    amount: Decimal

    @field_validator("amount", mode="before")
    @classmethod
    def validate_amount(cls, value: object) -> Decimal:
        return _positive_money(value, "payer amount")


class ExpenseSplitCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_id: uuid.UUID
    amount: Decimal

    @field_validator("amount", mode="before")
    @classmethod
    def validate_amount(cls, value: object) -> Decimal:
        return to_money(value, field="split amount", allow_zero=True, strict_decimals=True)


class ReceiptItemCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=160)
    price: Decimal
    splits: list[ExpenseSplitCreate] = Field(min_length=1)
    allocation_rule: AllocationRule | None = None
    line_detail: LedgerReceiptLine | None = None

    @field_validator("price", mode="before")
    @classmethod
    def validate_price(cls, value: object) -> Decimal:
        return to_money(value, field="item price", allow_zero=True, strict_decimals=True)

    @field_validator("splits")
    @classmethod
    def validate_unique_split_users(
        cls, splits: list[ExpenseSplitCreate]
    ) -> list[ExpenseSplitCreate]:
        user_ids = [split.user_id for split in splits]
        if len(user_ids) != len(set(user_ids)):
            raise ValueError("each participant may appear only once per item")
        return splits


class ExpenseCreate(BaseModel):
    # created_by is derived from the verified bearer identity; client input is
    # rejected instead of silently ignored.
    model_config = ConfigDict(extra="forbid")

    payer_id: uuid.UUID
    group_id: uuid.UUID
    # Durable private-storage object path, never a signed or public URL.
    receipt_image_url: Optional[str] = None
    occurred_on: datetime.date | None = None

    @field_validator("occurred_on", mode="before")
    @classmethod
    def validate_occurrence_date(cls, value):
        if value is None or type(value) is datetime.date:
            return value
        if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
            raise ValueError("Occurrence date must be YYYY-MM-DD")
        return datetime.date.fromisoformat(value)
    amount: Decimal
    description: str = Field(min_length=1)
    category: ExpenseCategory
    items: Optional[list[ReceiptItemCreate]] = Field(default=None, max_length=100)
    splits: list[ExpenseSplitCreate] = Field(min_length=1)
    payers: list[PayerContribution] | None = Field(default=None, min_length=1, max_length=200)
    allocation_rule: AllocationRule | None = None
    merchant: str | None = Field(default=None, min_length=1, max_length=160)
    receipt_summary: ReceiptSummary | None = None

    @field_validator("amount", mode="before")
    @classmethod
    def validate_amount(cls, value: object) -> Decimal:
        return _positive_money(value, "expense amount")

    @field_validator("receipt_image_url")
    @classmethod
    def validate_receipt_image_url(
        cls, value: Optional[str], info: Any
    ) -> Optional[str]:
        if value is None:
            return None
        parts = value.split("/")
        if len(parts) != 2:
            raise ValueError("receipt_image_url must be a private storage path")
        try:
            path_group = uuid.UUID(parts[0])
            leaf, extension = parts[1].rsplit(".", 1)
            uuid.UUID(leaf)
        except (ValueError, AttributeError) as exc:
            raise ValueError("receipt_image_url must be a private storage path") from exc
        if extension.lower() not in {"jpg", "jpeg", "png", "webp"}:
            raise ValueError("receipt_image_url has an unsupported image extension")
        if path_group != info.data.get("group_id"):
            raise ValueError("receipt_image_url must belong to the expense group")
        return value

    @field_validator("splits")
    @classmethod
    def validate_unique_split_users(
        cls, splits: list[ExpenseSplitCreate]
    ) -> list[ExpenseSplitCreate]:
        user_ids = [split.user_id for split in splits]
        if len(user_ids) != len(set(user_ids)):
            raise ValueError("each participant may appear only once in splits")
        return splits

    @model_validator(mode="after")
    def validate_allocations(self) -> "ExpenseCreate":
        from app.services.accounting import ExpenseValidationError, validate_expense_request

        try:
            validate_expense_request(self)
        except ExpenseValidationError as exc:
            raise ValueError(str(exc)) from exc
        return self


class ExpenseSplitRead(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")

    id: uuid.UUID
    expense_id: uuid.UUID
    receipt_item_id: Optional[uuid.UUID] = None
    user_id: uuid.UUID
    amount: Decimal
    created_at: datetime.datetime

    @field_validator("amount", mode="before")
    @classmethod
    def validate_amount(cls, value: object) -> Decimal:
        return _read_money(value, "split amount")


class ReceiptItemRead(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")

    id: uuid.UUID
    expense_id: uuid.UUID
    name: str
    price: Decimal
    created_at: datetime.datetime
    splits: list[ExpenseSplitRead] = Field(default_factory=list)
    allocation_rule: AllocationRule | None = None
    line_detail: LedgerReceiptLine | None = None

    @field_validator("price", mode="before")
    @classmethod
    def validate_price(cls, value: object) -> Decimal:
        return _read_money(value, "item price")


class ExpenseRead(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")

    id: uuid.UUID
    payer_id: uuid.UUID
    group_id: uuid.UUID
    created_by: Optional[uuid.UUID] = None
    receipt_image_url: Optional[str] = None
    occurred_on: datetime.date | None = None
    amount: Decimal
    description: str
    category: ExpenseCategory
    created_at: datetime.datetime
    splits: list[ExpenseSplitRead] = Field(default_factory=list)
    items: list[ReceiptItemRead] = Field(default_factory=list)
    revision: str | None = None
    payers: list[PayerContribution] | None = None
    allocation_rule: AllocationRule | None = None
    merchant: str | None = None
    refunded_amount: Decimal | None = None
    receipt_summary: ReceiptSummary | None = None

    @field_validator("amount", mode="before")
    @classmethod
    def validate_amount(cls, value: object) -> Decimal:
        return _read_money(value, "expense amount")
