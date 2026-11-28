import asyncio
from decimal import Decimal
from uuid import uuid4

import pytest
import pytest_asyncio

from app.api import expenses
from app.services.expense_requests import ExpenseRequestConflict
from tests.integration.conftest import apply_sql_file, make_expense_client
from tests.integration.test_postgres_concurrency import A, B, _balances, _payload, _setup_post_migration

pytestmark = [pytest.mark.postgres_integration, pytest.mark.asyncio]


@pytest_asyncio.fixture
async def create_requests(pg):
    await _setup_post_migration(pg)
    for role in ("anon", "authenticated", "service_role"):
        if not await pg.fetchval("select exists(select from pg_roles where rolname = $1)", role):
            await pg.execute(f"create role {role}")
    await apply_sql_file(pg, "009_expense_create_requests.sql")
    return pg


async def test_concurrent_replay_does_not_duplicate_contributions(create_requests, session_factory):
    pg = create_requests
    headers = {"Idempotency-Key": str(uuid4())}
    async with make_expense_client(session_factory, A) as first, make_expense_client(session_factory, A) as second:
        responses = await asyncio.gather(
            first.post("/api/expenses/", json=_payload(), headers=headers),
            second.post("/api/expenses/", json=_payload(), headers=headers),
        )
        assert [result.status_code for result in responses] == [200, 200]
        assert responses[0].json() == responses[1].json()
        assert responses[0].json()["amount"] == "10.00"
        assert (await first.post("/api/expenses/", json={**_payload(), "description": "different"}, headers=headers)).status_code == 409
    assert await pg.fetchval("select count(*) from public.expense") == 1
    assert await pg.fetchval("select count(*) from public.expense_create_request") == 1
    balances = await _balances(pg)
    assert balances[A] == Decimal("10.00") and balances[B] == Decimal("-10.00")
    assert sum(balances.values()) == Decimal("0.00")


async def test_failed_transaction_rolls_back_expense_and_replay(create_requests, session_factory, monkeypatch):
    pg = create_requests
    headers = {"Idempotency-Key": str(uuid4())}
    original = expenses.save_replay

    async def fail_after_insert(*args):
        await original(*args)
        raise ExpenseRequestConflict

    async with make_expense_client(session_factory, A) as client:
        with monkeypatch.context() as patch:
            patch.setattr(expenses, "save_replay", fail_after_insert)
            assert (await client.post("/api/expenses/", json=_payload(), headers=headers)).status_code == 409
        assert await pg.fetchval("select count(*) from public.expense_create_request") == 0
        assert await pg.fetchval("select count(*) from public.expense") == 0
        assert all(balance == 0 for balance in (await _balances(pg)).values())
        assert (await client.post("/api/expenses/", json=_payload(), headers=headers)).status_code == 200


async def test_replay_survives_deletion_but_is_not_shared_between_actors(create_requests, session_factory):
    headers = {"Idempotency-Key": str(uuid4())}
    async with make_expense_client(session_factory, A) as alice, make_expense_client(session_factory, B) as bob:
        created = await alice.post("/api/expenses/", json=_payload(), headers=headers)
        assert created.status_code == 200
        assert (await alice.delete(f"/api/expenses/{created.json()['id']}")).status_code == 204
        replay = await alice.post("/api/expenses/", json=_payload(), headers=headers)
        assert replay.json() == created.json()
        separate = await bob.post("/api/expenses/", json=_payload(), headers=headers)
        assert separate.status_code == 200
        assert separate.json()["created_by"] == str(B)
        assert separate.json()["id"] != created.json()["id"]


async def test_client_roles_cannot_access_replay_snapshots(create_requests):
    for role in ("anon", "authenticated", "service_role"):
        assert not await create_requests.fetchval(
            "select has_table_privilege($1, 'public.expense_create_request', 'SELECT, INSERT, UPDATE, DELETE')", role
        )
