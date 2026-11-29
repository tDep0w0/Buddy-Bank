from __future__ import annotations

import datetime
import uuid
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.settlement import _date, _money


class FriendRequestCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    receiver_id: uuid.UUID
    idempotency_key: uuid.UUID


class Person(BaseModel):
    id: uuid.UUID
    realname: str
    username: str
    image_url: str | None = None


class FriendRequestRead(BaseModel):
    id: uuid.UUID
    sender_id: uuid.UUID
    receiver_id: uuid.UUID
    status: str
    sender: Person
    receiver: Person
    created_at: datetime.datetime
    resolved_at: datetime.datetime | None = None


class FriendBadge(BaseModel):
    count: int


class FriendshipRead(BaseModel):
    friend: Person
    status: Literal["friend", "not_friend", "pending_outgoing", "pending_incoming"]


class SharedGroup(BaseModel):
    id: uuid.UUID
    name: str
    image_url: str | None = None
    archived: bool
    membership: Literal["active", "historical"]
    direct: bool = False
    you_owe: Decimal = Decimal("0.00")
    owed_to_you: Decimal = Decimal("0.00")


class DebtEdge(BaseModel):
    group_id: uuid.UUID
    group_name: str
    borrower_id: uuid.UUID
    lender_id: uuid.UUID
    borrower_name: str
    lender_name: str
    amount: Decimal
    can_record: bool
    legacy: bool = False


class FriendDetail(BaseModel):
    friend: Person
    friendship_status: str
    you_owe: Decimal = Decimal("0.00")
    owed_to_you: Decimal = Decimal("0.00")
    net: Decimal = Decimal("0.00")
    groups: list[SharedGroup]
    debts: list[DebtEdge]


class FinancialSummary(BaseModel):
    you_owe: Decimal = Decimal("0.00")
    owed_to_you: Decimal = Decimal("0.00")
    net: Decimal = Decimal("0.00")
    groups: list[SharedGroup] = Field(default_factory=list)


class FriendSummary(BaseModel):
    """Backward-compatible per-friend summary used by the friends list."""

    id: uuid.UUID
    username: str
    realname: str
    image_url: str | None = None
    status: str = "friend"
    you_owe: Decimal = Decimal("0.00")
    owed_to_you: Decimal = Decimal("0.00")
    groups: list[SharedGroup] = Field(default_factory=list)


class DirectContextRead(BaseModel):
    id: uuid.UUID
    name: str
    image_url: str | None = None
    created: bool
    owner_id: uuid.UUID


class PaymentReportItem(BaseModel):
    """A pending offline-payment report, never an applied settlement."""

    id: uuid.UUID
    group_id: uuid.UUID
    group_name: str
    borrower_id: uuid.UUID
    borrower_name: str
    lender_id: uuid.UUID
    lender_name: str
    amount: Decimal
    status: str
    payment_method: str | None = None
    note: str | None = None
    occurred_on: datetime.date | None = None
    created_at: datetime.datetime
    can_confirm: bool = False
    can_cancel: bool = False


class ActivityRead(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")

    id: uuid.UUID
    group_id: uuid.UUID
    group_name: str | None = None
    event_type: str
    actor_id: uuid.UUID | None = None
    actor_name: str | None = None
    subject_type: str
    subject_id: uuid.UUID
    amount: Decimal | None = None
    occurred_on: datetime.date | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime.datetime

    @field_validator("amount", mode="before")
    @classmethod
    def validate_amount(cls, value: object) -> Decimal | None:
        if value is None:
            return None
        return _money(str(value), "amount")

    @field_validator("occurred_on", mode="before")
    @classmethod
    def validate_occurred_on(cls, value: object) -> datetime.date | None:
        # PostgreSQL DATE arrives as a date; still reject datetime values and
        # require ISO date-only syntax for strings.
        if type(value) is datetime.date:
            return value
        return _date(value, "occurred_on")
