import json
from uuid import UUID, uuid4

import pytest
from fastapi import HTTPException

from app.schemas.expense import ExpenseCreate
from app.schemas.receipt import ReceiptExtraction, ReceiptSummary
from app.services.ai_service import parse_receipt_v1
from app.services.receipt_accounting import receipt_payables

A, B = str(uuid4()), str(uuid4())
SUMMARY = {"version": 1, "source": "scan", "currency": "USD", "subtotal": "45.00", "tax": "3.15", "tip": "9.00", "fees": "0.00", "discount": "0.00", "extracted_total": "57.15", "confirmed_total": "57.15"}


def extraction(total="57.15", **overrides):
    return {"version": 1, "merchant": "Cafe", "location": None, "occurred_on": "2025-02-03", "date_status": "known", "currency": "USD",
            "items": [{"name": "Burger", "quantity": 1, "unit_price": "15.00", "line_total": "15.00", "discount": None},
                      {"name": "Pasta", "quantity": 1, "unit_price": "20.00", "line_total": "20.00", "discount": None},
                      {"name": "Fries", "quantity": 1, "unit_price": "10.00", "line_total": "10.00", "discount": None}],
            "subtotal": "45.00", "tax": "3.15", "tip": "9.00", "fees": None, "discount": None, "grand_total": total,
            "warnings": [], **overrides}


def expense(lines, summary=SUMMARY, **overrides):
    return {"payer_id": A, "group_id": str(uuid4()), "amount": "57.15", "description": "Cafe", "category": "general",
            "splits": [{"user_id": A, "amount": "25.40"}, {"user_id": B, "amount": "31.75"}],
            "items": [{"name": "Burger", "price": "15.00", "splits": [{"user_id": A, "amount": "15.00"}]},
                      {"name": "Pasta", "price": "20.00", "splits": [{"user_id": B, "amount": "20.00"}]},
                      {"name": "Fries", "price": "10.00", "splits": [{"user_id": A, "amount": "5.00"}, {"user_id": B, "amount": "5.00"}]}],
            "receipt_summary": summary, **overrides}


def payables(summary, lines):
    from app.schemas.receipt import LedgerReceiptLine
    return receipt_payables(ReceiptSummary.model_validate(summary), [LedgerReceiptLine.model_validate(line) for line in lines])


def test_strict_extraction_suggestions_are_not_ledger_values():
    result = parse_receipt_v1(json.dumps(extraction()))
    assert ReceiptExtraction.model_validate(result.model_dump()).occurred_on == "2025-02-03"
    result = parse_receipt_v1(json.dumps(extraction(occurred_on=None, date_status="ambiguous", warnings=["Ambiguous"])))
    assert result.occurred_on is None
    for bad in ['{"x":1}', '{"version":1,"items":[{"name":"x","quantity":-1}],"warnings":[]}',
                '{"version":1,"version":1,"items":[],"warnings":[]}', '{"items":[]}',
                json.dumps(extraction(occurred_on="2025-02-03", date_status="unknown"))]:
        with pytest.raises(Exception): parse_receipt_v1(bad)


def test_proportional_reconciliation_and_discount_order():
    lines = [{"quantity": 1, "unit_price": "15.00", "line_total": "15.00", "discount": None},
             {"quantity": 1, "unit_price": "20.00", "line_total": "20.00", "discount": None},
             {"quantity": 1, "unit_price": "10.00", "line_total": "10.00", "discount": None}]
    assert payables(SUMMARY, lines) == [1905, 2540, 1270]  # Combined adjustments, deterministic cents.
    assert sum(payables(SUMMARY, lines)) == 5715
    summary = {**SUMMARY, "subtotal": "100.00", "tax": "6.30", "tip": "0.00", "fees": "4.00", "discount": "10.00", "confirmed_total": "100.30"}
    assert payables(summary, [{"quantity": 1, "unit_price": "50.00", "line_total": "50.00", "discount": None},
                              {"quantity": 1, "unit_price": "50.00", "line_total": "50.00", "discount": None}]) == [5015, 5015]
    with pytest.raises(ValueError, match="total"):
        payables({**SUMMARY, "confirmed_total": "60.00"}, lines)


def test_item_specific_discount_is_not_subtracted_twice():
    summary = {**SUMMARY, "subtotal": "25.00", "discount": "0.00", "confirmed_total": "25.00", "tax": "0.00", "tip": "0.00"}
    assert payables(summary, [{"quantity": 2, "unit_price": "15.00", "line_total": "25.00", "discount": "5.00"}]) == [2500]
    with pytest.raises(ValueError, match="do not match"):
        payables(summary, [{"quantity": 2, "unit_price": "15.00", "line_total": "20.00", "discount": "5.00"}])


def test_zero_value_line_is_not_a_synthetic_allocation_weight():
    # The frontend preview must produce these exact payables too; see
    # frontend/src/services/receiptV1.test.ts and the save-time integration test.
    summary = {**SUMMARY, "subtotal": "0.01", "tax": "0.01", "tip": "0.00", "fees": "0.00",
               "discount": "0.00", "confirmed_total": "0.02"}
    lines = [{"quantity": None, "unit_price": None, "line_total": "0.00", "discount": None},
             {"quantity": None, "unit_price": None, "line_total": "0.01", "discount": None}]
    assert payables(summary, lines) == [0, 2]
    discount = {**summary, "subtotal": "1.00", "tax": "0.00", "confirmed_total": "0.99", "discount": "0.01"}
    lines = [{"quantity": None, "unit_price": None, "line_total": "0.00", "discount": None},
             {"quantity": None, "unit_price": None, "line_total": "1.00", "discount": None}]
    assert payables(discount, lines) == [0, 99]
