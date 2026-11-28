"""Production-path PostgreSQL integration tests.

These tests exercise the real expense router, services, ORM mappings and SQL
migrations against a disposable isolated PostgreSQL database. They refuse to
connect to a non-loopback host or a database whose name does not start with
``buddy_bank_test``. When no DSN is configured they are skipped, and a skip is
never reported as a pass.

Run with:
  cd backend
  BUDDY_BANK_TEST_DATABASE_URL='postgresql+asyncpg://postgres:test_password@127.0.0.1:55432/buddy_bank_test' \
    ./venv/bin/python -m pytest tests/integration -q -ra -W default
"""

from __future__ import annotations

import uuid
from decimal import Decimal

import asyncpg
import pytest

from app.api import expense_guards as guards
from tests.integration.conftest import (
    apply_sql_file,
    make_expense_client,
    make_settlement_client,
    reset_schema,
)

pytestmark = [pytest.mark.postgres_integration, pytest.mark.asyncio]

A = uuid.UUID("11111111-1111-4111-8111-111111111111")
B = uuid.UUID("22222222-2222-4222-8222-222222222222")
C = uuid.UUID("33333333-3333-4333-8333-333333333333")
GROUP = uuid.UUID("44444444-4444-4444-8444-444444444444")
EXPENSE = uuid.UUID("55555555-5555-4555-8555-555555555555")
ITEM_ONE = uuid.UUID("66666666-6666-4666-8666-666666666666")
ITEM_TWO = uuid.UUID("77777777-7777-4777-8777-777777777777")
SPLIT_TOP_B = uuid.UUID("88888888-8888-4888-8888-888888888888")
SPLIT_TOP_C = uuid.UUID("99999999-9999-4999-8999-999999999999")
SPLIT_ITEM_B = uuid.UUID("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")
SPLIT_ITEM_C = uuid.UUID("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")


async def _seed_identity(conn: asyncpg.Connection, *, legacy_group: bool = True) -> None:
    await conn.executemany(
        "insert into auth.users (id, email) values ($1, $2)",
        [(user_id, f"{user_id}@example.com") for user_id in (A, B, C)],
    )
    await conn.executemany(
        'insert into public."user" (id, username, realname) values ($1, $2, $3)',
        [(A, "alice", "Alice"), (B, "bob", "Bob"), (C, "carol", "Carol")],
    )
    if legacy_group:
        await conn.execute(
            'insert into public."group" (id, name) values ($1, $2)', GROUP, "Trip"
        )


async def _seed_members(conn: asyncpg.Connection) -> None:
    await conn.executemany(
        "insert into public.user_group (user_id, group_id, balance, expense) "
        "values ($1, $2, 0, 0)",
        [(user_id, GROUP) for user_id in (A, B, C)],
    )


async def _setup_post_migration(conn: asyncpg.Connection, *, through_009: bool = False) -> None:
    await apply_sql_file(conn, "001_add_expense_created_by.sql")
    await apply_sql_file(conn, "002_expense_money_numeric.sql")
    await apply_sql_file(conn, "003_protect_financial_history_on_account_deletion.sql")
    from tests.integration.test_storage_hardening import _ensure_roles_and_storage_stub
    await _ensure_roles_and_storage_stub(conn)
    await apply_sql_file(conn, "004_expense_rls_grants_proposal.sql")
    await apply_sql_file(conn, "005_harden_rpcs.sql")
    await apply_sql_file(conn, "006_private_receipt_storage.sql")
    await apply_sql_file(conn, "007_settlements.sql")
    await _seed_identity(conn)
    await _seed_members(conn)
    await apply_sql_file(conn, "009_expense_create_requests.sql")
    if through_009:
        return
    await apply_sql_file(conn, "010_expense_occurrence_date.sql")
    await apply_sql_file(conn, "011_group_lifecycle.sql")
    await apply_sql_file(conn, "012_expense_payers_and_rules.sql")
    await apply_sql_file(conn, "013_expense_refunds.sql")
    await apply_sql_file(conn, "014_friendship_lifecycle.sql")
    await apply_sql_file(conn, "015_direct_expense_context.sql")
    await apply_sql_file(conn, "016_settlement_lifecycle.sql")
    await apply_sql_file(conn, "017_financial_activity.sql")
    await apply_sql_file(conn, "018_pending_financial_lifecycle_guards.sql")


def _payload(
    *,
    payer: uuid.UUID = A,
    amount: str = "10.00",
    splits=None,
    items=None,
) -> dict:
    return {
        "payer_id": str(payer),
        "group_id": str(GROUP),
        "amount": amount,
        "description": "shared taxi",
        "category": "transport",
        "splits": splits
        if splits is not None
        else [{"user_id": str(B), "amount": "10.00"}],
        "items": items,
    }


async def _money_columns(conn: asyncpg.Connection) -> list[tuple[str, str, int | None, int | None]]:
    rows = await conn.fetch(
        """
        select table_name, column_name, numeric_precision, numeric_scale
          from information_schema.columns
         where table_schema = 'public'
           and ((table_name = 'expense' and column_name = 'amount')
             or (table_name = 'receipt_item' and column_name = 'price')
             or (table_name = 'expense_split' and column_name = 'amount')
             or (table_name = 'user_group' and column_name in ('balance', 'expense'))
             or (table_name = 'debt' and column_name = 'amount'))
         order by table_name, column_name
        """
    )
    return [
        (row["table_name"], row["column_name"], row["numeric_precision"], row["numeric_scale"])
        for row in rows
    ]


async def _balances(conn: asyncpg.Connection) -> dict[uuid.UUID, Decimal]:
    rows = await conn.fetch(
        "select user_id, balance from public.user_group where group_id = $1", GROUP
    )
    return {row["user_id"]: row["balance"] for row in rows}


async def test_migration_001_and_002_accept_consistent_ledger(pg, session_factory):
    # Seed the pre-migration double-precision schema with values whose rounded
    # totals already satisfy every accounting invariant, including the reviewed
    # historical paid-debt policy (lender >= 0, borrower <= 0).
    await _seed_identity(pg)
    await pg.execute(
        "insert into public.user_group (user_id, group_id, balance, expense) values "
        "($1,$2,10.00,0.00), ($3,$2,-10.00,6.00), ($4,$2,0.00,4.00)",
        A,
        GROUP,
        B,
        C,
    )
    await pg.execute(
        "insert into public.expense (id, group_id, payer_id, amount, category, description) "
        "values ($1,$2,$3,10.004,'fd','legacy')",
        EXPENSE,
        GROUP,
        A,
    )
    await pg.executemany(
        "insert into public.receipt_item (id, expense_id, name, price) values ($1,$2,$3,$4)",
        [(ITEM_ONE, EXPENSE, "one", 6.004), (ITEM_TWO, EXPENSE, "two", 4.00)],
    )
    await pg.executemany(
        "insert into public.expense_split "
        "(id, expense_id, receipt_item_id, user_id, amount) values ($1,$2,$3,$4,$5)",
        [
            (SPLIT_TOP_B, EXPENSE, None, B, 6.00),
            (SPLIT_TOP_C, EXPENSE, None, C, 4.00),
            (SPLIT_ITEM_B, EXPENSE, ITEM_ONE, B, 6.00),
            (SPLIT_ITEM_C, EXPENSE, ITEM_TWO, C, 4.00),
        ],
    )
    await pg.executemany(
        "insert into public.debt "
        "(group_id, lender_id, borrower_id, amount, is_paid) values ($1,$2,$3,$4,$5)",
        [
            (GROUP, A, B, 10.00, False),
            (GROUP, A, C, 1.00, True),
        ],
    )

    await apply_sql_file(pg, "001_add_expense_created_by.sql")
    await apply_sql_file(pg, "002_expense_money_numeric.sql")

    columns = await _money_columns(pg)
    assert len(columns) == 6
    assert all(precision == 12 and scale == 2 for _, _, precision, scale in columns)

    stored_amount = await pg.fetchval("select amount from public.expense where id = $1", EXPENSE)
    assert isinstance(stored_amount, Decimal)
    assert stored_amount == Decimal("10.00")
    assert sum((await _balances(pg)).values(), Decimal("0.00")) == Decimal("0.00")


async def test_migration_002_rejects_inconsistent_ledger_without_conversion(pg):
    await _seed_identity(pg)
    await pg.execute(
        "insert into public.user_group (user_id, group_id, balance, expense) values "
        "($1,$2,10.00,0.00), ($3,$2,-6.00,6.00), ($4,$2,-4.00,4.00)",
        A,
        GROUP,
        B,
        C,
    )
    await pg.execute(
        "insert into public.expense (id, group_id, payer_id, amount, category, description) "
        "values ($1,$2,$3,10.00,'fd','legacy')",
        EXPENSE,
        GROUP,
        A,
    )
    await pg.executemany(
        "insert into public.expense_split "
        "(id, expense_id, receipt_item_id, user_id, amount) values ($1,$2,$3,$4,$5)",
        [
            (SPLIT_TOP_B, EXPENSE, None, B, 5.00),  # Deliberate 1.00 mismatch.
            (SPLIT_TOP_C, EXPENSE, None, C, 4.00),
        ],
    )
    await pg.executemany(
        "insert into public.debt "
        "(group_id, lender_id, borrower_id, amount, is_paid) values ($1,$2,$3,$4,$5)",
        [(GROUP, A, B, 6.00, False), (GROUP, A, C, 4.00, False)],
    )
    await apply_sql_file(pg, "001_add_expense_created_by.sql")

    with pytest.raises(asyncpg.PostgresError, match="disagree with top-level splits"):
        await apply_sql_file(pg, "002_expense_money_numeric.sql")
    await pg.execute("rollback")

    columns = await _money_columns(pg)
    assert all(precision == 53 and scale is None for _, _, precision, scale in columns)
    assert await pg.fetchval("select amount from public.expense where id = $1", EXPENSE) == 10.00


async def test_decimal_persistence_and_response_transport(pg, session_factory):
    await _setup_post_migration(pg)
    payload = _payload(
        amount="12.34",
        splits=[{"user_id": str(B), "amount": "5.00"}, {"user_id": str(C), "amount": "7.34"}],
        items=[
            {
                "name": "shared",
                "price": "12.34",
                "splits": [
                    {"user_id": str(B), "amount": "5.00"},
                    {"user_id": str(C), "amount": "7.34"},
                ],
            }
        ],
    )

    async with make_expense_client(session_factory, A) as client:
        response = await client.post("/api/expenses/", json=payload)

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["amount"] == "12.34"
    assert body["items"][0]["price"] == "12.34"
    assert body["created_by"] == str(A)

    expense_id = uuid.UUID(body["id"])
    stored = await pg.fetchrow(
        "select amount, created_by from public.expense where id = $1", expense_id
    )
    assert isinstance(stored["amount"], Decimal)
    assert stored["amount"] == Decimal("12.34")
    assert stored["created_by"] == A
    assert await pg.fetchval(
        "select price from public.receipt_item where expense_id = $1", expense_id
    ) == Decimal("12.34")
    assert await _balances(pg) == {A: Decimal("12.34"), B: Decimal("-5.00"), C: Decimal("-7.34")}


async def test_create_update_delete_apply_single_cent_ledger(pg, session_factory):
    await _setup_post_migration(pg)

    async with make_expense_client(session_factory, A) as client:
        created = await client.post("/api/expenses/", json=_payload(amount="10.00"))
        assert created.status_code == 200, created.text
        expense_id = uuid.UUID(created.json()["id"])

        updated = await client.put(
            f"/api/expenses/{expense_id}",
            json=_payload(amount="4.00", splits=[{"user_id": str(C), "amount": "4.00"}]),
        )
        assert updated.status_code == 200, updated.text
        assert updated.json()["amount"] == "4.00"
        assert updated.json()["created_by"] == str(A)
        assert await _balances(pg) == {
            A: Decimal("4.00"),
            B: Decimal("0.00"),
            C: Decimal("-4.00"),
        }

        deleted = await client.delete(f"/api/expenses/{expense_id}")

    assert deleted.status_code == 204
    assert deleted.content == b""
    assert await pg.fetchval("select count(*) from public.expense") == 0
    assert await pg.fetchval("select count(*) from public.expense_split") == 0
    assert await _balances(pg) == {A: Decimal("0.00"), B: Decimal("0.00"), C: Decimal("0.00")}
    assert await pg.fetchval("select count(*) from public.debt where is_paid = false") == 0


async def test_legacy_paid_debt_is_preserved_and_does_not_block_current_debt(pg, session_factory):
    await _setup_post_migration(pg)
    await pg.execute(
        "insert into public.debt "
        "(group_id, lender_id, borrower_id, amount, is_paid) values ($1,$2,$3,$4,true)",
        GROUP,
        A,
        B,
        Decimal("5.00"),
    )

    async with make_expense_client(session_factory, A) as client:
        response = await client.post(
            "/api/expenses/",
            json=_payload(
                amount="5.00", splits=[{"user_id": str(B), "amount": "5.00"}]
            ),
        )

    assert response.status_code == 200, response.text
    assert await pg.fetchval("select count(*) from public.expense") == 1
    assert await pg.fetchval("select count(*) from public.expense_split") == 1
    assert await _balances(pg) == {A: Decimal("5.00"), B: Decimal("-5.00"), C: Decimal("0.00")}
    assert await pg.fetchval(
        "select count(*) from public.debt where is_paid = true and amount = 5.00"
    ) == 1
    assert await pg.fetchval(
        "select count(*) from public.debt where is_paid = false and amount = 5.00"
    ) == 1


async def test_concurrent_creates_serialize_group_balances(pg, session_factory):
    await _setup_post_migration(pg)

    async def create(actor, payer, debtor, amount):
        async with make_expense_client(session_factory, actor) as client:
            return await client.post(
                "/api/expenses/",
                json=_payload(
                    payer=payer,
                    amount=amount,
                    splits=[{"user_id": str(debtor), "amount": amount}],
                ),
            )

    first, second = await __import__("asyncio").gather(
        create(A, A, B, "3.00"),
        create(B, B, A, "2.00"),
    )

    assert first.status_code == 200, first.text
    assert second.status_code == 200, second.text
    assert await pg.fetchval("select count(*) from public.expense") == 2
    assert await _balances(pg) == {A: Decimal("1.00"), B: Decimal("-1.00"), C: Decimal("0.00")}


async def test_concurrent_update_and_delete_leave_consistent_ledger(pg, session_factory):
    await _setup_post_migration(pg)

    async with make_expense_client(session_factory, A) as client:
        created = await client.post("/api/expenses/", json=_payload(amount="10.00"))
        expense_id = uuid.UUID(created.json()["id"])

        async def update():
            async with make_expense_client(session_factory, A) as update_client:
                return await update_client.put(
                    f"/api/expenses/{expense_id}",
                    json=_payload(
                        amount="4.00",
                        splits=[{"user_id": str(B), "amount": "4.00"}],
                    ),
                )

        async def delete():
            async with make_expense_client(session_factory, A) as delete_client:
                return await delete_client.delete(f"/api/expenses/{expense_id}")

        updated, deleted = await __import__("asyncio").gather(update(), delete())

    assert updated.status_code in (200, 404), updated.text
    assert deleted.status_code == 204, deleted.text
    assert await pg.fetchval("select count(*) from public.expense") == 0
    assert await _balances(pg) == {A: Decimal("0.00"), B: Decimal("0.00"), C: Decimal("0.00")}
    assert await pg.fetchval("select count(*) from public.debt where is_paid = false") == 0


async def test_membership_revocation_race_uses_shared_lock_protocol(
    pg, session_factory, test_database_url
):
    await _setup_post_migration(pg)

    async def revoke_b() -> str | None:
        connection = await asyncpg.connect(
            test_database_url.replace("postgresql+asyncpg://", "postgresql://", 1)
        )
        try:
            high, low = guards._advisory_lock_keys(GROUP)
            async with connection.transaction():
                await connection.execute(
                    "select pg_advisory_xact_lock($1, $2)", high, low
                )
                members = await connection.fetch(
                    "select user_id, balance, expense from public.user_group "
                    "where group_id = $1 order by user_id for update",
                    GROUP,
                )
                row = next(row for row in members if row["user_id"] == B)
                if row["balance"] == 0 and row["expense"] == 0:
                    await connection.execute(
                        "delete from public.user_group where group_id = $1 and user_id = $2",
                        GROUP,
                        B,
                    )
                    return "deleted"
                return "retained-nonzero-ledger"
        finally:
            await connection.close()

    async def create_as_b():
        async with make_expense_client(session_factory, B) as client:
            return await client.post(
                "/api/expenses/",
                json=_payload(
                    payer=B,
                    amount="5.00",
                    splits=[{"user_id": str(A), "amount": "5.00"}],
                ),
            )

    created, revocation = await __import__("asyncio").gather(create_as_b(), revoke_b())

    assert created.status_code in (200, 403), created.text
    assert revocation in ("deleted", "retained-nonzero-ledger")
    assert await pg.fetchval("select count(*) from public.expense") == (1 if created.status_code == 200 else 0)
    assert sum((await _balances(pg)).values(), Decimal("0.00")) == Decimal("0.00")


async def test_owner_is_revalidated_against_fresh_context_after_lock(
    pg, session_factory, monkeypatch, test_database_url
):
    await _setup_post_migration(pg)

    async with make_expense_client(session_factory, A) as client:
        created = await client.post("/api/expenses/", json=_payload(amount="10.00"))
    expense_id = uuid.UUID(created.json()["id"])

    original_load = guards.load_expense_context
    calls = 0

    async def stale_first_read(db, requested_id):
        nonlocal calls
        context = await original_load(db, requested_id)
        if calls == 0:
            calls += 1
            connection = await asyncpg.connect(
                test_database_url.replace("postgresql+asyncpg://", "postgresql://", 1)
            )
            try:
                await connection.execute(
                    "update public.expense set created_by = $1 where id = $2",
                    B,
                    expense_id,
                )
            finally:
                await connection.close()
        return context

    monkeypatch.setattr(guards, "load_expense_context", stale_first_read)

    async with make_expense_client(session_factory, A) as client:
        response = await client.put(
            f"/api/expenses/{expense_id}",
            json=_payload(amount="4.00", splits=[{"user_id": str(B), "amount": "4.00"}]),
        )

    assert calls == 1
    assert response.status_code == 403
    assert response.json()["detail"] == "Only the expense creator may modify this expense"
    assert await pg.fetchval("select amount from public.expense where id = $1", expense_id) == Decimal("10.00")


async def test_protective_fk_blocks_account_deletion_with_financial_history(
    pg, session_factory
):
    await _setup_post_migration(pg)

    async with make_expense_client(session_factory, A) as client:
        created = await client.post("/api/expenses/", json=_payload(amount="10.00"))
    assert created.status_code == 200, created.text
    expense_id = uuid.UUID(created.json()["id"])

    with pytest.raises(asyncpg.ForeignKeyViolationError):
        await pg.execute("delete from auth.users where id = $1", A)

    assert await pg.fetchval("select count(*) from public.expense where id = $1", expense_id) == 1
    assert await pg.fetchval("select count(*) from public.expense_split where expense_id = $1", expense_id) == 1
    assert await pg.fetchval("select count(*) from public.user_group where user_id = $1", A) == 1

    # A profile with no financial references can still actually be deleted.
    await pg.execute("delete from public.user_group where user_id = $1", C)
    await pg.execute("delete from auth.users where id = $1", C)
    assert await pg.fetchval('select count(*) from public."user" where id = $1', C) == 0


def _settlement_payload(*, lender=A, amount="10.00", key=None):
    return {
        "lender_id": str(lender),
        "amount": amount,
        "idempotency_key": str(key or uuid.uuid4()),
    }


async def _report(session_factory, payload, *, borrower=B):
    """Borrower report; no financial effect yet."""

    async with make_settlement_client(session_factory, borrower) as client:
        return await client.post(
            f"/api/groups/{GROUP}/payment-reports", json=payload
        )


async def _settle(session_factory, payload, *, borrower=B, lender=A):
    """Report plus the recipient confirmation that applies the effect once."""

    report = await _report(session_factory, payload, borrower=borrower)
    if report.status_code != 200:
        return report
    async with make_settlement_client(session_factory, lender) as client:
        return await client.post(
            f"/api/groups/{GROUP}/payment-reports/{report.json()['id']}/confirm"
        )


async def _create_debt(pg, session_factory, amount="10.00"):
    await _setup_post_migration(pg)
    async with make_expense_client(session_factory, A) as client:
        result = await client.post(
            "/api/expenses/",
            json=_payload(amount=amount, splits=[{"user_id": str(B), "amount": amount}]),
        )
    assert result.status_code == 200, result.text
    return result


async def test_successful_full_settlement_records_history_and_zero_sum(pg, session_factory):
    await _create_debt(pg, session_factory)
    key = uuid.uuid4()

    response = await _settle(session_factory, _settlement_payload(key=key))

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["amount"] == "10.00"
    assert body["borrower_id"] == str(B)
    assert body["recorded_by"] == str(B)
    assert body["idempotency_key"] == str(key)
    assert await _balances(pg) == {
        A: Decimal("0.00"), B: Decimal("0.00"), C: Decimal("0.00")
    }
    assert await pg.fetchval("select count(*) from public.settlement") == 1
    assert await pg.fetchval("select count(*) from public.debt where is_paid = false") == 0
    assert sum((await _balances(pg)).values(), Decimal("0.00")) == Decimal("0.00")

    async with make_settlement_client(session_factory, C) as client:
        history = await client.get(f"/api/groups/{GROUP}/settlements")
    assert history.status_code == 200
    assert [row["id"] for row in history.json()] == [body["id"]]


async def test_settlement_requires_authenticated_borrower_and_group_membership(pg, session_factory):
    await _create_debt(pg, session_factory)

    # A is the lender, so it cannot record B's payment. The body cannot nominate
    # a different borrower, and a nonmember cannot call the group endpoint.
    async with make_settlement_client(session_factory, A) as lender_client:
        lender_response = await lender_client.post(
            f"/api/groups/{GROUP}/payment-reports",
            json=_settlement_payload(lender=B),
        )
        spoof_response = await lender_client.post(
            f"/api/groups/{GROUP}/payment-reports",
            json={**_settlement_payload(lender=B), "borrower_id": str(B)},
        )

    outsider = uuid.UUID("dddddddd-dddd-4ddd-8ddd-dddddddddddd")
    await pg.execute("insert into auth.users (id, email) values ($1, $2)", outsider, "out@example.com")
    await pg.execute(
        'insert into public."user" (id, username, realname) values ($1, $2, $3)',
        outsider,
        "outsider",
        "Outsider",
    )
    async with make_settlement_client(session_factory, outsider) as outsider_client:
        outsider_response = await outsider_client.post(
            f"/api/groups/{GROUP}/payment-reports",
            json=_settlement_payload(),
        )

    assert lender_response.status_code == 409
    assert spoof_response.status_code == 422
    assert outsider_response.status_code == 403
    assert await pg.fetchval("select count(*) from public.settlement") == 0
    assert await _balances(pg) == {A: Decimal("10.00"), B: Decimal("-10.00"), C: Decimal("0.00")}


async def test_settlement_rejects_self_payment_and_invalid_amounts(pg, session_factory):
    await _create_debt(pg, session_factory)
    async with make_settlement_client(session_factory, B) as client:
        self_response = await client.post(
            f"/api/groups/{GROUP}/payment-reports",
            json=_settlement_payload(lender=B),
        )
        invalid_responses = [
            await client.post(f"/api/groups/{GROUP}/payment-reports", json=_settlement_payload(amount=amount))
            for amount in ("0.00", "-1.00", "0.001", "NaN", "10000000000.00", 10.0)
        ]

    assert self_response.status_code == 422
    assert all(response.status_code == 422 for response in invalid_responses)
    assert await pg.fetchval("select count(*) from public.settlement") == 0
    assert await _balances(pg) == {A: Decimal("10.00"), B: Decimal("-10.00"), C: Decimal("0.00")}


async def test_settlement_idempotency_replays_and_rejects_key_reuse(pg, session_factory):
    await _create_debt(pg, session_factory)
    key = uuid.uuid4()
    first = await _report(session_factory, _settlement_payload(key=key))
    replay = await _report(session_factory, _settlement_payload(key=key))
    mismatch = await _report(session_factory, _settlement_payload(amount="9.00", key=key))
    confirmed = await _settle(session_factory, _settlement_payload(key=key))

    assert first.status_code == replay.status_code == 200
    assert first.json() == replay.json()
    assert mismatch.status_code == 409
    assert confirmed.status_code == 200, confirmed.text
    assert await pg.fetchval("select count(*) from public.settlement") == 1
    assert sum((await _balances(pg)).values(), Decimal("0.00")) == Decimal("0.00")


async def test_concurrent_full_settlement_cannot_overpay(pg, session_factory):
    await _create_debt(pg, session_factory)

    async def settle():
        return await _settle(session_factory, _settlement_payload())

    first, second = await __import__("asyncio").gather(settle(), settle())
    assert sorted([first.status_code, second.status_code]) == [200, 409]
    assert await pg.fetchval("select count(*) from public.settlement") == 1
    assert await _balances(pg) == {A: Decimal("0.00"), B: Decimal("0.00"), C: Decimal("0.00")}


async def test_concurrent_expense_and_settlement_share_group_lock(pg, session_factory):
    await _create_debt(pg, session_factory)

    async def settle():
        return await _settle(session_factory, _settlement_payload())

    async def create_expense():
        async with make_expense_client(session_factory, A) as client:
            return await client.post(
                "/api/expenses/",
                json=_payload(amount="2.00", splits=[{"user_id": str(B), "amount": "2.00"}]),
            )

    settled, created = await __import__("asyncio").gather(settle(), create_expense())
    assert settled.status_code in (200, 409), settled.text
    assert created.status_code == 200, created.text
    balances = await _balances(pg)
    assert sum(balances.values(), Decimal("0.00")) == Decimal("0.00")
    current = await pg.fetchval("select coalesce(sum(amount), 0) from public.debt where is_paid = false")
    assert current == (Decimal("2.00") if settled.status_code == 200 else Decimal("12.00"))
    assert await pg.fetchval("select count(*) from public.settlement") == (1 if settled.status_code == 200 else 0)


async def test_settlement_insert_failure_rolls_back_balances_and_debts(pg, session_factory):
    await _create_debt(pg, session_factory)
    await pg.execute(
        "create function public.reject_settlement_insert() returns trigger language plpgsql as "
        "$$ begin raise exception 'forced settlement insert failure'; end $$"
    )
    await pg.execute(
        "create trigger reject_settlement before insert on public.settlement "
        "for each row execute function public.reject_settlement_insert()"
    )

    async with make_settlement_client(session_factory, B, raise_app_exceptions=False) as client:
        response = await client.post(
            f"/api/groups/{GROUP}/payment-reports", json=_settlement_payload()
        )

    assert response.status_code == 500
    assert await _balances(pg) == {A: Decimal("10.00"), B: Decimal("-10.00"), C: Decimal("0.00")}
    assert await pg.fetchval("select count(*) from public.settlement") == 0
    assert await pg.fetchval("select count(*) from public.debt where is_paid = false") == 1


async def test_settlement_followed_by_new_expense_and_legacy_paid_history(pg, session_factory):
    await _setup_post_migration(pg)
    await pg.execute(
        "insert into public.debt (group_id, lender_id, borrower_id, amount, is_paid) "
        "values ($1,$2,$3,5.00,true)",
        GROUP,
        A,
        B,
    )
    async with make_expense_client(session_factory, A) as client:
        created = await client.post(
            "/api/expenses/", json=_payload(amount="5.00", splits=[{"user_id": str(B), "amount": "5.00"}])
        )
    assert created.status_code == 200, created.text

    settled = await _settle(session_factory, _settlement_payload(amount="5.00"))
    assert settled.status_code == 200, settled.text
    assert await pg.fetchval("select count(*) from public.debt where is_paid = true and amount = 5.00") == 1
    assert await pg.fetchval("select count(*) from public.settlement") == 1
    assert await pg.fetchval("select count(*) from public.debt where is_paid = false") == 0

    async with make_expense_client(session_factory, A) as client:
        after = await client.post(
            "/api/expenses/", json=_payload(amount="3.00", splits=[{"user_id": str(B), "amount": "3.00"}])
        )
    assert after.status_code == 200, after.text
    assert await pg.fetchval("select count(*) from public.debt where is_paid = false and amount = 3.00") == 1
    assert await pg.fetchval("select count(*) from public.settlement") == 1
    assert await pg.fetchval("select count(*) from public.debt where is_paid = true") == 1


async def test_migration_preserves_legacy_paid_debt_without_fabricating_settlement(pg):
    await apply_sql_file(pg, "001_add_expense_created_by.sql")
    await apply_sql_file(pg, "002_expense_money_numeric.sql")
    await apply_sql_file(pg, "003_protect_financial_history_on_account_deletion.sql")
    await _seed_identity(pg)
    await _seed_members(pg)
    await pg.execute(
        "update public.user_group set balance = case user_id "
        "when $1 then 2.31 when $2 then -0.43 else -0.70 end where group_id = $3",
        A,
        B,
        GROUP,
    )
    await pg.execute(
        "insert into public.debt (group_id, lender_id, borrower_id, amount, is_paid) "
        "values ($1,$2,$3,70.00,true)",
        GROUP,
        A,
        B,
    )

    # Mirror Supabase roles before 004/006 so both migrations' grants are tested.
    for role in ("anon", "authenticated", "service_role"):
        if not await pg.fetchval("select 1 from pg_roles where rolname = $1", role):
            await pg.execute(f"create role {role}")
        await pg.execute(f"grant usage on schema public to {role}")
    await pg.execute("grant usage on schema auth to anon, authenticated, service_role")
    await pg.execute(
        "create or replace function auth.uid() returns uuid language sql stable "
        "as $$ select nullif(current_setting('app.current_user_id', true), '')::uuid $$"
    )
    await apply_sql_file(pg, "004_expense_rls_grants_proposal.sql")
    await apply_sql_file(pg, "005_harden_rpcs.sql")
    await apply_sql_file(pg, "007_settlements.sql")

    preserved = await pg.fetchrow("select amount, is_paid from public.debt where group_id = $1", GROUP)
    assert preserved["amount"] == Decimal("70.00")
    assert preserved["is_paid"] is True
    assert await pg.fetchval("select count(*) from public.settlement") == 0
    assert await pg.fetchval("select id is not null from public.debt where group_id = $1", GROUP)
    preserved_balances = await pg.fetch(
        "select user_id, balance from public.user_group where group_id = $1 order by user_id",
        GROUP,
    )
    assert [(row["user_id"], row["balance"]) for row in preserved_balances] == [
        (A, Decimal("2.31")),
        (B, Decimal("-0.43")),
        (C, Decimal("-0.70")),
    ]

    debt_schema = await pg.fetchrow(
        """
        select c.relrowsecurity,
               (select array_agg(a.attname order by k.ordinality)
                  from pg_index i
                  cross join lateral unnest(i.indkey) with ordinality k(attnum, ordinality)
                  join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
                 where i.indrelid = 'public.debt'::regclass and i.indisprimary) as pk,
               (select pg_get_expr(i.indpred, i.indrelid)
                  from pg_index i join pg_class ix on ix.oid = i.indexrelid
                 where i.indrelid = 'public.debt'::regclass
                   and ix.relname = 'debt_current_obligation_key') as current_predicate
          from pg_class c where c.oid = 'public.debt'::regclass
        """
    )
    assert debt_schema["relrowsecurity"] is True
    assert debt_schema["pk"] == ["id"]
    assert "is_paid = false" in debt_schema["current_predicate"]
    assert await pg.fetchval(
        "select has_table_privilege('authenticated', 'public.debt', 'SELECT')"
    ) is True
    assert await pg.fetchval(
        "select has_table_privilege('authenticated', 'public.debt', 'INSERT')"
    ) is False
    assert await pg.fetchval(
        "select has_table_privilege('anon', 'public.debt', 'SELECT')"
    ) is False

    settlement_access = await pg.fetchrow(
        """
        select c.relrowsecurity,
               has_table_privilege('anon', 'public.settlement', 'SELECT') as anon_read,
               has_table_privilege('authenticated', 'public.settlement', 'SELECT') as member_read,
               has_table_privilege('authenticated', 'public.settlement', 'INSERT') as member_write,
               has_table_privilege('service_role', 'public.settlement', 'SELECT') as backend_read,
               has_table_privilege('service_role', 'public.settlement', 'INSERT') as backend_write,
               exists (select 1 from pg_policy p where p.polrelid = c.oid) as has_policy
          from pg_class c where c.oid = 'public.settlement'::regclass
        """
    )
    assert settlement_access["relrowsecurity"] is True
    assert settlement_access["anon_read"] is False
    assert settlement_access["member_read"] is False
    assert settlement_access["member_write"] is False
    assert settlement_access["backend_read"] is True
    assert settlement_access["backend_write"] is True
    assert settlement_access["has_policy"] is False
