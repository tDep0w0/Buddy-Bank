"""Untrusted extraction and separate, user-corrected ledger metadata."""
from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Amount = Annotated[str, StringConstraints(strict=True, pattern=r"^(?:0|[1-9][0-9]{0,9})\.[0-9]{2}$")]
Label = Annotated[str, StringConstraints(strict=True, strip_whitespace=True, min_length=1, max_length=160)]
Quantity = Annotated[int, Field(strict=True, ge=1, le=10000)]


class ReceiptLine(BaseModel):
    model_config = ConfigDict(extra="forbid")
    quantity: Quantity | None
    unit_price: Amount | None
    line_total: Amount | None  # Net of item-specific discount.
    discount: Amount | None


class ExtractedLine(ReceiptLine):
    name: Label


class ReceiptExtraction(BaseModel):
    model_config = ConfigDict(extra="forbid")
    version: Literal[1]
    merchant: Label | None
    location: Label | None
    occurred_on: str | None
    date_status: Literal["known", "unknown", "ambiguous"]
    currency: Annotated[str, StringConstraints(strict=True, pattern=r"^[A-Z]{3}$")] | None
    items: list[ExtractedLine] = Field(max_length=100)
    subtotal: Amount | None
    tax: Amount | None
    tip: Amount | None
    fees: Amount | None
    discount: Amount | None
    grand_total: Amount | None
    warnings: list[Label] = Field(max_length=30)

    @model_validator(mode="after")
    def valid_date(self):
        if self.date_status == "known":
            if not isinstance(self.occurred_on, str):
                raise ValueError("A known receipt date must be YYYY-MM-DD")
            date.fromisoformat(self.occurred_on)
        elif self.occurred_on is not None:
            raise ValueError("Unknown or ambiguous dates must be null")
        return self


class ReceiptSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")
    version: Literal[1]
    source: Literal["manual", "scan"]
    currency: Literal["USD"]
    subtotal: Amount
    tax: Amount
    tip: Amount
    fees: Amount
    discount: Amount
    extracted_total: Amount | None
    confirmed_total: Amount


class LedgerReceiptLine(ReceiptLine):
    line_total: Amount
