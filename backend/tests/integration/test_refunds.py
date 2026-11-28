import asyncio
from decimal import Decimal
from uuid import uuid4

import pytest

from tests.integration.conftest import make_expense_client, make_settlement_client
from tests.integration.test_advanced_expenses import shares
from tests.integration.test_expense_edit import revision
from tests.integration.test_postgres_concurrency import A, B, C, GROUP, _balances, _payload, _setup_post_migration, _settlement_payload

pytestmark = [pytest.mark.postgres_integration, pytest.mark.asyncio]


def headers(expense):
    return {**revision(expense), "Idempotency-Key": str(uuid4())}


def body(*recipients):
    return {"occurred_on": "2025-01-01", "recipients": shares(*recipients), "note": "Returned"}


async def test_multiple_payer_partial_and_full_refunds(pg, session_factory):
    await _setup_post_migration(pg)
    async with make_expense_client(session_factory, A) as alice, make_expense_client(session_factory, B) as bob:
        created = (await alice.post("/api/expenses/", json={**_payload(), "payers": shares((A, "7.00"), (C, "3.00"))})).json()
        url = f"/api/expenses/{created['id']}"
        post = f"{url}/refunds"
        first = body((C, "2.00"))
        key = headers(created)
        assert (await bob.post(post, json=first, headers=key)).status_code == 403
        assert (await alice.post(post, json=body((C, "3.01")), headers=headers(created))).status_code == 422
        result = await alice.post(post, json=first, headers=key)
        assert result.status_code == 200, result.text
        assert result.json()["reductions"] == shares((B, "2.00"))
        assert await _balances(pg) == {A: Decimal(7), B: Decimal(-8), C: Decimal(1)}
        replay = await alice.post(post, json=first, headers=key)
        assert replay.json() == result.json()
        assert (await alice.post(post, json=body((A, "1.00")), headers=key)).status_code == 409
        assert (await alice.post(post, json=first, headers=headers(created))).status_code == 412
        current = (await alice.get(url)).json()
        assert (await alice.delete(url, headers=revision(current))).status_code == 409
        assert (await alice.put(url, json=_payload(), headers=revision(current))).status_code == 409
        final = await alice.post(post, json=body((A, "7.00"), (C, "1.00")), headers=headers(current))
        assert final.status_code == 200, final.text
        assert (await bob.get(url)).json()["refunded_amount"] == "10.00"
        assert len((await bob.get(post)).json()) == 2
        with pytest.raises(Exception, match="immutable"):
            await pg.execute("update public.expense_refund set note = 'edited'")
    assert await _balances(pg) == {A: Decimal(0), B: Decimal(0), C: Decimal(0)}


@pytest.mark.parametrize("other", ["refund", "edit"])
async def test_refund_races_after_settlement(pg, session_factory, other):
    await _setup_post_migration(pg)
    async with (make_expense_client(session_factory, A) as alice,
                make_settlement_client(session_factory, B) as bob,
                make_settlement_client(session_factory, A) as lender):
        created = (await alice.post("/api/expenses/", json=_payload())).json()
        report = await bob.post(f"/api/groups/{GROUP}/payment-reports", json=_settlement_payload())
        assert report.is_success
        confirmation = await lender.post(
            f"/api/groups/{GROUP}/payment-reports/{report.json()['id']}/confirm"
        )
        assert confirmation.is_success
        url = f"/api/expenses/{created['id']}"
        post = f"{url}/refunds"
        request = body((A, "10.00"))
        second = alice.post(post, json=request, headers=headers(created)) if other == "refund" else alice.put(
            url, json={**_payload(), "description": "Revised"}, headers=revision(created))
        refund, competitor = await asyncio.gather(alice.post(post, json=request, headers=headers(created)), second)
        assert sorted([refund.status_code, competitor.status_code]) == [200, 412]
        if other == "refund" or refund.is_success:
            assert await _balances(pg) == {A: Decimal(-10), B: Decimal(10), C: Decimal(0)}
        else:
            assert sum((await _balances(pg)).values()) == 0
        assert await pg.fetchval("select amount from public.settlement") == Decimal(10)
