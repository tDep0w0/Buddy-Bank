from decimal import Decimal
from uuid import uuid4

import pytest

from tests.integration.conftest import make_expense_client
from tests.integration.test_expense_edit import revision
from tests.integration.test_postgres_concurrency import A, B, C, GROUP, _balances, _payload, _setup_post_migration

pytestmark = [pytest.mark.postgres_integration, pytest.mark.asyncio]


def shares(*pairs):
    return [{"user_id": str(user), "amount": amount} for user, amount in pairs]


@pytest.mark.parametrize("mode,weights,amount,expected", [
    ("equal", (1, 1, 1), "100.00", ("33.34", "33.33", "33.33")),
    ("percentage", (5000, 3000, 2000), "120.00", ("60.00", "36.00", "24.00")),
    ("shares", (2, 1, 1), "120.00", ("60.00", "30.00", "30.00")),
    ("equal", (1, 1, 1), "0.01", ("0.01", "0.00", "0.00")),
])
async def test_exact_rules(pg, session_factory, mode, weights, amount, expected):
    await _setup_post_migration(pg)
    users = sorted([A, B, C])
    body = _payload(amount=amount, splits=shares(*zip(users, expected)))
    body["allocation_rule"] = {"mode": mode, "weights": dict(zip(map(str, users), weights))}
    async with make_expense_client(session_factory, A) as client:
        response = await client.post("/api/expenses/", json=body)
        assert response.status_code == 200, response.text
        data = response.json()
        assert {r['user_id']: r['amount'] for r in data['splits']} == dict(zip(map(str, users), expected))
        assert (await client.get(f"/api/expenses/{data['id']}")).json()["revision"] == data["revision"]
    assert sum((await _balances(pg)).values()) == 0


async def test_payer_transitions_and_guards(pg, session_factory):
    await _setup_post_migration(pg)
    simple = _payload(amount="120.00", splits=shares((C, "120.00")))
    contributions = shares((A, "80.00"), (B, "40.00"))
    multi = {**simple, "payers": contributions, "splits": shares((A, "40.00"), (B, "40.00"), (C, "40.00"))}
    async with make_expense_client(session_factory, A) as client:
        for invalid, status in [(shares((A, "80.00"), (A, "40.00")), 422), (shares((A, "80.00"), (B, "39.00")), 422), (shares((A, "80.00"), (uuid4(), "40.00")), 403)]:
            assert (await client.post("/api/expenses/", json={**multi, "payers": invalid})).status_code == status
        initial = (await client.post("/api/expenses/", json=simple)).json()
        url = f"/api/expenses/{initial['id']}"
        updated = await client.put(url, json=multi, headers=revision(initial))
        assert updated.status_code == 200, updated.text
        assert await _balances(pg) == {A: Decimal(40), B: Decimal(0), C: Decimal(-40)}
        assert (await client.delete(url)).status_code == 409
        assert (await client.delete(url, headers=revision(initial))).status_code == 412
        back = await client.put(url, json=simple, headers=revision(updated.json()))
        assert back.status_code == 200, back.text
        assert back.json()["payers"] == shares((A, "120.00"))
        assert await _balances(pg) == {A: Decimal(120), B: Decimal(0), C: Decimal(-120)}
        assert (await client.delete(url, headers=revision(back.json()))).status_code == 204
        created = await client.post("/api/expenses/", json=multi)
        assert created.status_code == 200, created.text
        assert (await client.delete(f"/api/expenses/{created.json()['id']}", headers=revision(created.json()))).status_code == 204
    assert await _balances(pg) == {A: Decimal(0), B: Decimal(0), C: Decimal(0)}


async def test_combined_search_secondary_payer_and_order(pg, session_factory):
    await _setup_post_migration(pg)
    async with make_expense_client(session_factory, A) as client:
        created = []
        for date, merchant in (("2024-01-01", "First"), ("2024-02-01", "Cafe Pacific"), ("2024-03-01", "Cafe Bay")):
            res = await client.post("/api/expenses/", json={**_payload(), "merchant": merchant,
                "occurred_on": date, "payers": shares((A, "3.00"), (B, "7.00"))})
            assert res.status_code == 200, res.text
            created.append(res.json()["id"])
        query = {"group_id": str(GROUP), "q": "aFe", "payer": str(B), "participant": str(B),
            "category": "transport", "start": "2024-02-01", "end": "2024-03-01", "sort": "oldest", "limit": 1}
        result = await client.get("/api/expenses/search", params=query)
        assert result.status_code == 200, result.text
        assert [row["id"] for row in result.json()["items"]] == created[1:2]
        assert result.json()["next_offset"] == 1
        second = await client.get("/api/expenses/search", params={**query, "offset": 1})
        assert [row["id"] for row in second.json()["items"]] == created[2:]
        assert (await client.get("/api/expenses/search", params={**query, "q": "%"})).json()["items"] == []
    async with make_expense_client(session_factory, uuid4()) as stranger:
        assert (await stranger.get("/api/expenses/search", params=query)).status_code == 404
