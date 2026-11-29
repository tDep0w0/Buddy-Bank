import asyncio
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.api import expenses
from tests.integration.conftest import make_expense_client, make_settlement_client
from tests.integration.test_postgres_concurrency import A, B, C, GROUP, _balances, _payload, _setup_post_migration, _settlement_payload

pytestmark = [pytest.mark.postgres_integration, pytest.mark.asyncio]


def revision(result):
    return {"If-Match": f'"{result["revision"]}"'}


async def test_calendar_date_round_trip_and_legacy_put(pg, session_factory):
    await _setup_post_migration(pg)
    async with make_expense_client(session_factory, A) as client:
        legacy = await client.post("/api/expenses/", json=_payload())
        assert legacy.status_code == 200 and legacy.json()["occurred_on"] is None
        bad = await client.post("/api/expenses/", json={**_payload(), "occurred_on": "2024-02-29T00:00:00Z"})
        assert bad.status_code == 422
        created = await client.post("/api/expenses/", json={**_payload(), "occurred_on": "2024-02-29"})
        assert created.status_code == 200 and created.json()["occurred_on"] == "2024-02-29"
        url = f"/api/expenses/{created.json()['id']}"
        unchanged = await client.put(url, json=_payload())
        assert unchanged.json()["occurred_on"] == "2024-02-29"
        changed = await client.put(url, headers=revision(unchanged.json()), json={**_payload(), "occurred_on": "2024-03-10"})
        assert changed.status_code == 200 and changed.json()["occurred_on"] == "2024-03-10"
        assert changed.json()["created_at"] == created.json()["created_at"]
        assert (await client.get(url)).json()["occurred_on"] == "2024-03-10"
        assert (await client.put(url, json={**_payload(), "occurred_on": None})).json()["occurred_on"] is None


async def test_concurrent_owner_edits_use_locked_revision(pg, session_factory):
    await _setup_post_migration(pg)
    async with make_expense_client(session_factory, A) as alice, make_expense_client(session_factory, B) as bob:
        result = (await alice.post("/api/expenses/", json=_payload())).json()
        url = f"/api/expenses/{result['id']}"
        assert (await alice.get(url)).json()["revision"] == result["revision"]
        assert (await bob.put(url, headers=revision(result), json=_payload())).status_code == 403
        modified = await asyncio.gather(*(
            alice.put(url, headers=revision(result), json={**_payload(), "description": description})
            for description in ("one", "two")
        ))
        assert sorted(r.status_code for r in modified) == [200, 412]
        assert (await alice.get(url)).json()["revision"] != result["revision"]
    assert await _balances(pg) == {A: Decimal("10.00"), B: Decimal("-10.00"), C: Decimal("0.00")}


async def test_itemized_edit_keeps_receipt_and_rejects_unowned_replacement(pg, session_factory, monkeypatch):
    await _setup_post_migration(pg)
    original, foreign = (f"{GROUP}/{uuid4()}.jpg" for _ in range(2))
    paid = [{"user_id": str(B), "amount": "7.00"}, {"user_id": str(C), "amount": "3.00"}]
    calls = []

    async def validate(_db, path, actor):
        calls.append((path, actor))
        if path == foreign:
            raise HTTPException(status_code=403, detail="Receipt image belongs to another user.")

    monkeypatch.setattr(expenses, "require_receipt_owner", validate)
    monkeypatch.setattr(expenses, "validate_receipt_object", lambda *_: None)
    itemized = _payload(splits=paid, items=[{"name": "Lunch", "price": "10.00", "splits": paid}])
    async with make_expense_client(session_factory, A) as client:
        created = await client.post("/api/expenses/", json={**itemized, "receipt_image_url": original})
        assert created.status_code == 200
        url, headers = f"/api/expenses/{created.json()['id']}", revision(created.json())
        assert (await client.put(url, json={**itemized, "items": None}, headers=headers)).status_code == 422
        assert (await client.put(url, json={**itemized, "items": None})).status_code == 422
        assert (await client.put(url, json={**itemized, "receipt_image_url": foreign}, headers=headers)).status_code == 403
        edited = await client.put(url, json={**itemized, "description": "Updated lunch"}, headers=headers)
        assert edited.status_code == 200
        assert edited.json()["receipt_image_url"] == original
        assert {row["amount"] for row in edited.json()["items"][0]["splits"]} == {"7.00", "3.00"}
        removed = await client.put(url, json={**itemized, "receipt_image_url": None}, headers=revision(edited.json()))
        assert removed.json()["receipt_image_url"] is None and len(removed.json()["items"]) == 1
    assert calls == [(original, A), (foreign, A)]
    assert await _balances(pg) == {A: Decimal("10.00"), B: Decimal("-7.00"), C: Decimal("-3.00")}


async def test_edit_after_full_settlement_preserves_event_and_new_delta(pg, session_factory):
    await _setup_post_migration(pg)
    async with (make_expense_client(session_factory, A) as alice,
                make_settlement_client(session_factory, B) as bob,
                make_settlement_client(session_factory, A) as lender):
        result = (await alice.post("/api/expenses/", json=_payload())).json()
        report = await bob.post(f"/api/groups/{GROUP}/payment-reports", json=_settlement_payload())
        assert report.status_code in (200, 201)
        recorded = await lender.post(
            f"/api/groups/{GROUP}/payment-reports/{report.json()['id']}/confirm"
        )
        assert recorded.status_code in (200, 201)
        updated = await alice.put(f"/api/expenses/{result['id']}", headers=revision(result), json=_payload(
            amount="15.00", splits=[{"user_id": str(B), "amount": "15.00"}],
        ))
        assert updated.status_code == 200
    assert await pg.fetchval("select amount from public.settlement") == Decimal("10.00")
    assert await pg.fetchval("select amount from public.debt where not is_paid") == Decimal("5.00")
    assert await _balances(pg) == {A: Decimal("5.00"), B: Decimal("-5.00"), C: Decimal("0.00")}
