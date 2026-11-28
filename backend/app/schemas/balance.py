from __future__ import annotations

import uuid
from decimal import Decimal

from pydantic import BaseModel, ConfigDict


class MemberExpense(BaseModel):
    """A signed balance delta and allocated-spend delta for one member."""

    model_config = ConfigDict(from_attributes=True, extra="forbid")

    id: uuid.UUID
    balance: Decimal
    expense: Decimal
