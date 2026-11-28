from decimal import Decimal
from uuid import uuid4

import pytest

from app.api import expenses as expense_routes
from app.api import finance as finance_routes
from app.api import friends as friend_routes
from app.api import groups as group_routes
from app.api import settlements as settlement_routes
from app.api.deps import AuthenticatedUser, get_current_user
from app.db.deps import get_db
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from tests.integration.conftest import make_settlement_client
from tests.integration.test_expense_edit import revision
from tests.integration.test_advanced_expenses import shares
from tests.integration.test_postgres_concurrency import (
    A, B, C, GROUP, _balances, _create_debt, _setup_post_migration,
)

pytestmark = [pytest.mark.postgres_integration, pytest.mark.asyncio]


def full_client(factory, actor):
    app = FastAPI()
    app.include_router(expense_routes.router, prefix="/api/expenses")
    app.include_router(friend_routes.router, prefix="/api/friends")
    app.include_router(finance_routes.router, prefix="/api/finance")
    app.include_router(group_routes.router, prefix="/api/groups")
    app.include_router(settlement_routes.router, prefix="/api/groups")

    async def identity():
        return AuthenticatedUser(id=actor, email=None)

    async def database():
        async with factory() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    app.dependency_overrides.update({get_current_user: identity, get_db: database})
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://integration")


def report_body(lender, amount, key=None, **metadata):
    return {
        "lender_id": str(lender), "amount": amount,
        "idempotency_key": str(key or uuid4()), **metadata,
    }


async def outstanding(pg):
    rows = await pg.fetch(
        "select borrower_id, lender_id, amount from public.debt where group_id = $1 and not is_paid",
        GROUP,
    )
    return {(str(row["borrower_id"]), str(row["lender_id"])): Decimal(str(row["amount"])) for row in rows}


async def events(pg):
    return [row["event_type"] for row in await pg.fetch(
        "select event_type from public.financial_activity where group_id = $1 order by created_at, id", GROUP
    )]


async def payment_events(pg):
    return [event for event in await events(pg)
            if event.startswith(("payment_", "correction_"))]


async def test_legacy_immediate_settlement_endpoint_cannot_change_balances(pg, session_factory):
    await _create_debt(pg, session_factory, amount="100.00")
    async with make_settlement_client(session_factory, B) as borrower:
        response = await borrower.post(f"/api/groups/{GROUP}/settlements", json=report_body(
            A, "40.00", payment_method="cash", note="asserted payment"
        ))
        assert response.status_code == 410, response.text
        assert "payment-reports" in response.json()["detail"]
    assert await _balances(pg) == {A: Decimal(100), B: Decimal(-100), C: Decimal(0)}
    assert await outstanding(pg) == {(str(B), str(A)): Decimal(100)}
    assert await pg.fetchval("select count(*) from public.settlement") == 0
    assert await payment_events(pg) == []


async def test_pending_report_changes_no_balance_and_only_recipient_confirms(pg, session_factory):
    await _create_debt(pg, session_factory, amount="100.00")
    async with (make_settlement_client(session_factory, B) as borrower,
                make_settlement_client(session_factory, A) as lender):
        created = await borrower.post(f"/api/groups/{GROUP}/payment-reports", json=report_body(
            A, "40.00", payment_method="venmo", note="Sent yesterday"
        ))
        assert created.status_code == 200, created.text
        report_id = created.json()["id"]
        assert created.json()["status"] == "reported"
        assert created.json()["financial_effect_applied"] is False
        assert await _balances(pg) == {A: Decimal(100), B: Decimal(-100), C: Decimal(0)}
        assert await outstanding(pg) == {(str(B), str(A)): Decimal(100)}

        assert (await borrower.post(f"/api/groups/{GROUP}/payment-reports/{report_id}/confirm")).status_code == 403
        confirmed = await lender.post(f"/api/groups/{GROUP}/payment-reports/{report_id}/confirm")
        assert confirmed.status_code == 200, confirmed.text
        assert confirmed.json()["confirmed_by"] == str(A)
        replay = await lender.post(f"/api/groups/{GROUP}/payment-reports/{report_id}/confirm")
        assert replay.json() == confirmed.json()
    assert await _balances(pg) == {A: Decimal(60), B: Decimal(-60), C: Decimal(0)}
    assert await payment_events(pg) == ["payment_reported", "payment_confirmed"]


async def test_dispute_cancel_and_terminal_transitions_are_conflicts(pg, session_factory):
    await _create_debt(pg, session_factory, amount="100.00")
    async with (make_settlement_client(session_factory, B) as borrower,
                make_settlement_client(session_factory, A) as lender):
        first = (await borrower.post(f"/api/groups/{GROUP}/payment-reports", json=report_body(A, "30.00"))).json()
        assert (await lender.post(f"/api/groups/{GROUP}/payment-reports/{first['id']}/dispute")).status_code == 200
        assert (await borrower.post(f"/api/groups/{GROUP}/payment-reports/{first['id']}/cancel")).status_code == 409
        second = (await borrower.post(f"/api/groups/{GROUP}/payment-reports", json=report_body(A, "30.00"))).json()
        assert (await borrower.post(f"/api/groups/{GROUP}/payment-reports/{second['id']}/cancel")).status_code == 200
        assert (await lender.post(f"/api/groups/{GROUP}/payment-reports/{second['id']}/confirm")).status_code == 409
    assert await _balances(pg) == {A: Decimal(100), B: Decimal(-100), C: Decimal(0)}
    assert set(await payment_events(pg)) == {"payment_reported", "payment_disputed", "payment_cancelled"}


async def test_overpayment_and_cumulative_pending_reservations_are_rejected(pg, session_factory):
    await _create_debt(pg, session_factory, amount="100.00")
    async with (make_settlement_client(session_factory, B) as borrower,
                make_settlement_client(session_factory, A) as lender):
        assert (await borrower.post(f"/api/groups/{GROUP}/payment-reports", json=report_body(A, "100.01"))).status_code == 409
        assert (await borrower.post(f"/api/groups/{GROUP}/payment-reports", json=report_body(A, "60.00"))).status_code == 200
        assert (await borrower.post(f"/api/groups/{GROUP}/payment-reports", json=report_body(A, "50.00"))).status_code == 409
        assert (await borrower.post(f"/api/groups/{GROUP}/payment-reports", json=report_body(A, "50.00"))).status_code == 409
    assert await _balances(pg) == {A: Decimal(100), B: Decimal(-100), C: Decimal(0)}


async def test_conflict_after_refund_never_truncates_the_reported_amount(pg, session_factory):
    created = await _create_debt(pg, session_factory, amount="100.00")
    expense = created.json()
    async with full_client(session_factory, A) as alice, make_settlement_client(session_factory, B) as borrower:
        report = await borrower.post(f"/api/groups/{GROUP}/payment-reports", json=report_body(A, "80.00"))
        assert report.status_code == 200
        refund = await alice.post(
            f"/api/expenses/{expense['id']}/refunds",
            json={"occurred_on": "2026-01-03", "recipients": shares((A, "30.00")), "note": "Partial return"},
            headers={**revision(expense), "Idempotency-Key": str(uuid4())},
        )
        assert refund.status_code == 200, refund.text
        assert await outstanding(pg) == {(str(B), str(A)): Decimal(70)}
        conflict = await alice.post(f"/api/groups/{GROUP}/payment-reports/{report.json()['id']}/confirm")
        assert conflict.status_code == 409
        assert "reconcile" in conflict.json()["detail"]
    assert await _balances(pg) == {A: Decimal(70), B: Decimal(-70), C: Decimal(0)}


async def test_correction_is_requested_by_either_party_and_approved_by_the_other(pg, session_factory):
    await _create_debt(pg, session_factory, amount="100.00")
    async with (make_settlement_client(session_factory, B) as borrower,
                make_settlement_client(session_factory, A) as lender):
        reported = await borrower.post(f"/api/groups/{GROUP}/payment-reports", json=report_body(A, "100.00"))
        assert reported.status_code == 200, reported.text
        paid = await lender.post(
            f"/api/groups/{GROUP}/payment-reports/{reported.json()['id']}/confirm"
        )
        assert paid.status_code == 200, paid.text
        settlement_id = paid.json()["id"]
        assert (await _balances(pg))[B] == Decimal(0)
        created = await borrower.post(
            f"/api/groups/{GROUP}/settlements/{settlement_id}/corrections",
            json={"reason": "Transfer was returned", "idempotency_key": str(uuid4())},
        )
        assert created.status_code == 200, created.text
        correction_id = created.json()["id"]
        assert (await borrower.post(
            f"/api/groups/{GROUP}/settlements/{settlement_id}/corrections/{correction_id}/approve"
        )).status_code == 403
        approved = await lender.post(
            f"/api/groups/{GROUP}/settlements/{settlement_id}/corrections/{correction_id}/approve"
        )
        assert approved.status_code == 200, approved.text
        replay = await lender.post(
            f"/api/groups/{GROUP}/settlements/{settlement_id}/corrections/{correction_id}/approve"
        )
        assert replay.json() == approved.json()
        assert (await lender.get(f"/api/groups/{GROUP}/settlements")).json()[0]["status"] == "reversed"
        assert (await borrower.post(
            f"/api/groups/{GROUP}/settlements/{settlement_id}/corrections",
            json={"reason": "Again", "idempotency_key": str(uuid4())},
        )).status_code == 409
    # Reversal restores the original borrower -> lender obligation exactly.
    assert await _balances(pg) == {A: Decimal(100), B: Decimal(-100), C: Decimal(0)}
    assert set(await payment_events(pg)) == {
        "payment_reported", "payment_confirmed", "correction_requested", "correction_approved"
    }


async def test_correction_can_be_rejected_and_history_unchanged(pg, session_factory):
    await _create_debt(pg, session_factory, amount="100.00")
    async with (make_settlement_client(session_factory, B) as borrower,
                make_settlement_client(session_factory, A) as lender):
        reported = await borrower.post(f"/api/groups/{GROUP}/payment-reports", json=report_body(A, "100.00"))
        paid = await lender.post(
            f"/api/groups/{GROUP}/payment-reports/{reported.json()['id']}/confirm"
        )
        settlement_id = paid.json()["id"]
        created = await borrower.post(
            f"/api/groups/{GROUP}/settlements/{settlement_id}/corrections",
            json={"reason": "Please review", "idempotency_key": str(uuid4())},
        )
        correction_id = created.json()["id"]
        assert (await borrower.post(
            f"/api/groups/{GROUP}/settlements/{settlement_id}/corrections/{correction_id}/reject"
        )).status_code == 403
        rejected = await lender.post(
            f"/api/groups/{GROUP}/settlements/{settlement_id}/corrections/{correction_id}/reject"
        )
        assert rejected.status_code == 200, rejected.text
        assert rejected.json()["status"] == "rejected"
    assert await _balances(pg) == {A: Decimal(0), B: Decimal(0), C: Decimal(0)}
    assert "correction_rejected" in await payment_events(pg)


async def test_legacy_applied_settlement_is_preserved_and_reversible(pg, session_factory):
    await _create_debt(pg, session_factory, amount="100.00")
    legacy_id = uuid4()
    await pg.execute(
        """insert into public.settlement
           (id, group_id, borrower_id, lender_id, amount, recorded_by, idempotency_key)
           values ($1, $2, $3, $4, 100.00, $3, $5)""",
        legacy_id, GROUP, B, A, uuid4(),
    )
    # The fixture represents an already-applied legacy payment: balances and
    # derived debt are settled, but no confirmation evidence exists.
    await pg.execute("update public.user_group set balance = 0 where group_id = $1", GROUP)
    async with (make_settlement_client(session_factory, B) as borrower,
                make_settlement_client(session_factory, A) as lender):
        history = (await borrower.get(f"/api/groups/{GROUP}/settlements")).json()
        legacy = next(row for row in history if row["id"] == str(legacy_id))
        assert legacy["status"] == "applied_legacy"
        assert legacy["confirmed_by"] is None
        assert legacy["occurred_on"] is None
        correction = await borrower.post(
            f"/api/groups/{GROUP}/settlements/{legacy_id}/corrections",
            json={"reason": "Legacy record was incorrect", "idempotency_key": str(uuid4())},
        )
        assert correction.status_code == 200, correction.text
        approved = await lender.post(
            f"/api/groups/{GROUP}/settlements/{legacy_id}/corrections/{correction.json()['id']}/approve"
        )
        assert approved.status_code == 200, approved.text
    assert await _balances(pg) == {A: Decimal(100), B: Decimal(-100), C: Decimal(0)}


async def test_group_debts_and_activity_scoping(pg, session_factory):
    await _create_debt(pg, session_factory, amount="25.00")
    async with full_client(session_factory, A) as alice:
        debts = await alice.get(f"/api/groups/{GROUP}/debts")
        assert debts.status_code == 200, debts.text
        assert [(d["borrower_id"], d["lender_id"], d["amount"], d["can_record"]) for d in debts.json()] == [
            (str(B), str(A), "25.00", False)
        ]
        activity = await alice.get(f"/api/groups/{GROUP}/activity")
        assert activity.status_code == 200, activity.text
        assert [event["event_type"] for event in activity.json()] == ["expense_created"]
        global_activity = await alice.get("/api/finance/activity?limit=5")
        assert global_activity.status_code == 200, global_activity.text
        assert global_activity.json()[0]["group_id"] == str(GROUP)

        # A paid legacy row is history, never a current debt.
        await pg.execute("update public.debt set is_paid = true where group_id = $1", GROUP)
        assert (await alice.get(f"/api/groups/{GROUP}/debts")).json() == []
        assert (await alice.get("/api/friends/summary")).json()["you_owe"] == "0.00"
        outsider = (await alice.get("/api/friends/status/" + str(uuid4()))).status_code
        assert outsider == 404
    async with full_client(session_factory, uuid4()) as stranger:
        assert (await stranger.get(f"/api/groups/{GROUP}/activity")).status_code == 404
        assert (await stranger.get("/api/finance/activity")).json() == []


async def test_global_pending_reports_separate_incoming_from_outgoing(pg, session_factory):
    await _create_debt(pg, session_factory, amount="50.00")
    async with (full_client(session_factory, B) as borrower,
                full_client(session_factory, A) as lender):
        report = await borrower.post(f"/api/groups/{GROUP}/payment-reports", json=report_body(A, "20.00"))
        assert report.status_code == 200, report.text
        pending = await borrower.get(f"/api/groups/{GROUP}/payment-reports?status=reported")
        assert pending.status_code == 200, pending.text
        assert [row["id"] for row in pending.json()] == [report.json()["id"]]
        incoming = (await lender.get("/api/finance/payment-reports/incoming")).json()
        outgoing = (await borrower.get("/api/finance/payment-reports/outgoing")).json()
        assert len(incoming) == len(outgoing) == 1
        assert incoming[0]["can_confirm"] is True and incoming[0]["can_cancel"] is False
        assert outgoing[0]["can_confirm"] is False and outgoing[0]["can_cancel"] is True
        confirmed = await lender.post(
            f"/api/groups/{GROUP}/payment-reports/{report.json()['id']}/confirm"
        )
        assert confirmed.status_code == 200, confirmed.text
        assert (await lender.get("/api/finance/payment-reports/incoming")).json() == []
        assert (await borrower.get("/api/finance/payment-reports/outgoing")).json() == []
