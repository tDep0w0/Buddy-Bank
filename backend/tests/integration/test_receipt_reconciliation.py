from decimal import Decimal
from uuid import uuid4

import pytest

from tests.integration.conftest import make_expense_client
from tests.integration.test_expense_edit import revision
from tests.integration.test_postgres_concurrency import A, B, C, GROUP, _balances, _payload, _setup_post_migration
from tests.integration.test_advanced_expenses import shares

pytestmark = [pytest.mark.postgres_integration, pytest.mark.asyncio]

SUMMARY = {
    "version": 1,
    "source": "scan",
    "currency": "USD",
    "subtotal": "45.00",
    "tax": "3.15",
    "tip": "9.00",
    "fees": "0.00",
    "discount": "0.00",
    "extracted_total": "57.15",
    "confirmed_total": "57.15",
}

LINES = [
    {"quantity": 1, "unit_price": "15.00", "line_total": "15.00", "discount": None},
    {"quantity": 1, "unit_price": "20.00", "line_total": "20.00", "discount": None},
    {"quantity": 1, "unit_price": "10.00", "line_total": "10.00", "discount": None},
]


def reconciled_body(*, summary=None, lines=None):
    items = [
        {"name": "Burger", "price": "19.05", "line_detail": lines[0],
         "splits": shares((A, "19.05"))},
        {"name": "Pasta", "price": "25.40", "line_detail": lines[1],
         "splits": shares((B, "25.40"))},
        {"name": "Fries", "price": "12.70", "line_detail": lines[2],
         "splits": shares((A, "6.35"), (B, "6.35"))},
    ]
    return {
        **_payload(
            amount="57.15",
            splits=shares((A, "25.40"), (B, "31.75")),
            items=items,
        ),
        "description": "Cafe",
        "merchant": "Cafe",
        "receipt_summary": summary or SUMMARY,
    }


async def test_reconciled_receipt_persists_exact_metadata_and_blocks_mismatch(pg, session_factory):
    await _setup_post_migration(pg)
    async with make_expense_client(session_factory, A) as client:
        created = await client.post("/api/expenses/", json=reconciled_body(lines=LINES))
        assert created.status_code == 200, created.text
        result = created.json()
        assert [item["price"] for item in result["items"]] == ["19.05", "25.40", "12.70"]
        assert result["receipt_summary"] == SUMMARY
        assert result["merchant"] == "Cafe"
        url = f"/api/expenses/{result['id']}"
        stored = (await client.get(url)).json()
        assert stored == result
        assert {row["user_id"]: row["amount"] for row in stored["splits"]} == {str(A): "25.40", str(B): "31.75"}

        bad = await client.post("/api/expenses/", json=reconciled_body(
            summary={**SUMMARY, "confirmed_total": "60.00"}, lines=LINES))
        assert bad.status_code == 422
        assert "Computed receipt total" in bad.json()["detail"][0]["msg"]
        missing = await client.post("/api/expenses/", json=reconciled_body(lines=[{**LINES[0], "line_total": None}, *LINES[1:]]))
        assert missing.status_code == 422
        assert await _balances(pg) == {A: Decimal("31.75"), B: Decimal("-31.75"), C: Decimal(0)}


async def test_zero_value_receipt_line_saves_with_backend_exact_payables(pg, session_factory):
    # Mirrors the frontend preview regression: zero-value items must not receive
    # a synthetic allocation weight when tax is distributed.
    await _setup_post_migration(pg)
    summary = {
        **SUMMARY, "subtotal": "0.01", "tax": "0.01", "tip": "0.00", "fees": "0.00",
        "discount": "0.00", "extracted_total": "0.02", "confirmed_total": "0.02",
    }
    lines = [
        {"quantity": None, "unit_price": None, "line_total": "0.00", "discount": None},
        {"quantity": None, "unit_price": None, "line_total": "0.01", "discount": None},
    ]
    body = {
        **_payload(
            amount="0.02",
            splits=shares((A, "0.02")),
            items=[
                {"name": "Free sample", "price": "0.00", "line_detail": lines[0],
                 "allocation_rule": {"mode": "equal", "weights": {str(A): 1}}, "splits": shares((A, "0.00"))},
                {"name": "Paid item", "price": "0.02", "line_detail": lines[1], "splits": shares((A, "0.02"))},
            ],
        ),
        "receipt_summary": summary,
    }
    async with make_expense_client(session_factory, A) as client:
        created = await client.post("/api/expenses/", json=body)
        assert created.status_code == 200, created.text
        assert [item["price"] for item in created.json()["items"]] == ["0.00", "0.02"]
    assert await _balances(pg) == {A: Decimal(0), B: Decimal(0), C: Decimal(0)}


async def test_item_quantity_rule_splits_three_drinks_exactly(pg, session_factory):
    await _setup_post_migration(pg)
    line = {"quantity": 3, "unit_price": "6.00", "line_total": "18.00", "discount": None}
    body = {
        **_payload(
            amount="18.00",
            splits=shares((A, "12.00"), (B, "6.00")),
            items=[{
                "name": "Drinks", "price": "18.00", "line_detail": line,
                "allocation_rule": {"mode": "shares", "weights": {str(A): 2, str(B): 1}},
                "splits": shares((A, "12.00"), (B, "6.00")),
            }],
        ),
        "receipt_summary": {
            "version": 1, "source": "manual", "currency": "USD", "subtotal": "18.00",
            "tax": "0.00", "tip": "0.00", "fees": "0.00", "discount": "0.00",
            "extracted_total": None, "confirmed_total": "18.00",
        },
    }
    async with make_expense_client(session_factory, A) as client:
        created = await client.post("/api/expenses/", json=body)
        assert created.status_code == 200, created.text
        assert created.json()["items"][0]["allocation_rule"]["weights"] == {str(A): 2, str(B): 1}
        bad = await client.post("/api/expenses/", json={**body, "items": [{
            **body["items"][0], "allocation_rule": {"mode": "shares", "weights": {str(A): 1, str(B): 1}},
        }]})
        assert bad.status_code == 422
    assert await _balances(pg) == {A: Decimal(6), B: Decimal(-6), C: Decimal(0)}


async def test_reconciled_receipt_edit_requires_revision_and_keeps_history_stable(pg, session_factory):
    await _setup_post_migration(pg)
    async with make_expense_client(session_factory, A) as client:
        created = (await client.post("/api/expenses/", json=reconciled_body(lines=LINES))).json()
        url = f"/api/expenses/{created['id']}"
        assert (await client.put(url, json=reconciled_body(lines=LINES))).status_code == 409
        edited = await client.put(url, headers=revision(created), json={
            **reconciled_body(lines=LINES), "description": "Cafe (corrected)",
        })
        assert edited.status_code == 200, edited.text
        assert edited.json()["created_at"] == created["created_at"]
        assert edited.json()["receipt_summary"] == SUMMARY
        assert edited.json()["revision"] != created["revision"]
        assert (await client.get(url)).json()["revision"] == edited.json()["revision"]
    assert sum((await _balances(pg)).values()) == 0
