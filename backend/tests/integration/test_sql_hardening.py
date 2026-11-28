"""Regression tests for hardened 002 preflight checks.

Runs only on a disposable local PostgreSQL via ``BUDDY_BANK_TEST_DATABASE_URL``.
Cases seed an isolated schema, apply the report function, verify the expected
check rows, then confirm whether 002 converts or safely leaves all six monetary
columns as ``double precision``.
"""

from __future__ import annotations

import uuid

import asyncpg
import pytest

from tests.integration.conftest import apply_sql_file

pytestmark = [pytest.mark.postgres_integration, pytest.mark.asyncio]

A = uuid.UUID("11111111-1111-4111-8111-111111111111")
B = uuid.UUID("22222222-2222-4222-8222-222222222222")
C = uuid.UUID("33333333-3333-4333-8333-333333333333")
D = uuid.UUID("dddddddd-dddd-4ddd-8ddd-dddddddddddd")
GROUP = uuid.UUID("44444444-4444-4444-8444-444444444444")
EXPENSE = uuid.UUID("55555555-5555-4555-8555-555555555555")
ITEM = uuid.UUID("66666666-6666-4666-8666-666666666666")

MONEY_COLUMNS = (
    ("expense", "amount"),
    ("receipt_item", "price"),
    ("expense_split", "amount"),
    ("user_group", "balance"),
    ("user_group", "expense"),
    ("debt", "amount"),
)


async def _seed_user(pg: asyncpg.Connection, user_id: uuid.UUID, name: str) -> None:
    await pg.execute(
        "insert into auth.users(id, email) values ($1, $2)", user_id, f"{name}@example.test"
    )
    await pg.execute(
        'insert into public."user"(id, username, realname) values ($1, $2, $3)',
        user_id,
        name,
        name,
    )


async def _seed_consistent_ledger(pg: asyncpg.Connection) -> None:
    """Unpaid A -> C 10 and historical paid A -> B 1; all checks reconcile."""

    for user_id, name in ((A, "alice"), (B, "bob"), (C, "cara")):
        await _seed_user(pg, user_id, name)
    await pg.execute('insert into public."group"(id, name) values ($1, $2)', GROUP, "Trip")
    await pg.execute(
        "insert into public.user_group(user_id, group_id, balance, expense) values "
        "($1, $4, 10, 0), ($2, $4, 0, 1), ($3, $4, -10, 10)",
        A,
        B,
        C,
        GROUP,
    )
    await pg.execute(
        "insert into public.expense(id, group_id, payer_id, amount) values ($1, $2, $3, 11)",
        EXPENSE,
        GROUP,
        A,
    )
    await pg.execute(
        "insert into public.receipt_item(id, expense_id, name, price) values ($1, $2, $3, 11)",
        ITEM,
        EXPENSE,
        "shared",
    )
    await pg.execute(
        "insert into public.expense_split(expense_id, receipt_item_id, user_id, amount) "
        "values ($1, null, $2, 1), ($1, null, $3, 10), "
        "($1, $4, $2, 1), ($1, $4, $3, 10)",
        EXPENSE,
        B,
        C,
        ITEM,
    )
    await pg.execute(
        "insert into public.debt(group_id, lender_id, borrower_id, amount, is_paid) "
        "values ($1, $2, $3, 10, false), ($1, $2, $4, 1, true)",
        GROUP,
        A,
        C,
        B,
    )


async def _money_types(pg: asyncpg.Connection) -> dict[str, tuple]:
    rows = await pg.fetch(
        """
        select table_name, column_name, data_type, numeric_precision, numeric_scale
          from information_schema.columns
         where table_schema = 'public'
           and ((table_name = 'expense' and column_name = 'amount')
             or (table_name = 'receipt_item' and column_name = 'price')
             or (table_name = 'expense_split' and column_name = 'amount')
             or (table_name = 'user_group' and column_name in ('balance', 'expense'))
             or (table_name = 'debt' and column_name = 'amount'))
        """
    )
    return {
        f"{row['table_name']}.{row['column_name']}": (
            row["data_type"],
            row["numeric_precision"],
            row["numeric_scale"],
        )
        for row in rows
    }


def _assert_float8(types: dict[str, tuple]) -> None:
    assert len(types) == len(MONEY_COLUMNS)
    assert all(value == ("double precision", 53, None) for value in types.values())


async def _report_checks(pg: asyncpg.Connection) -> set[str]:
    await apply_sql_file(pg, "002_expense_money_numeric_reconciliation.sql")
    rows = await pg.fetch(
        "select distinct check_name from public.expense_money_002_reconciliation_report()"
    )
    return {row["check_name"] for row in rows}


async def test_hardened_002_accepts_consistent_ledger(pg: asyncpg.Connection) -> None:
    await _seed_consistent_ledger(pg)
    assert await _report_checks(pg) == set()
    await apply_sql_file(pg, "002_expense_money_numeric.sql")
    types = await _money_types(pg)
    assert len(types) == len(MONEY_COLUMNS)
    assert all(value[0] == "numeric" for value in types.values())


async def test_hardened_002_accepts_expenses_without_item_rows(
    pg: asyncpg.Connection,
) -> None:
    """Missing item splits are not flags for expenses that never had items."""

    await _seed_consistent_ledger(pg)
    await pg.execute(
        "insert into public.expense(id, group_id, payer_id, amount) "
        "values ($1, $2, $3, 5)",
        uuid.UUID("77777777-7777-4777-8777-777777777777"),
        GROUP,
        A,
    )
    await pg.execute(
        "insert into public.expense_split(expense_id, receipt_item_id, user_id, amount) "
        "values ($1, null, $2, 5)",
        uuid.UUID("77777777-7777-4777-8777-777777777777"),
        A,
    )
    await pg.execute(
        "update public.user_group set expense = expense + 5 "
        "where group_id = $1 and user_id = $2",
        GROUP,
        A,
    )

    assert await _report_checks(pg) == set()
    await apply_sql_file(pg, "002_expense_money_numeric.sql")
    assert all(
        value[0] == "numeric" for value in (await _money_types(pg)).values()
    )


async def test_hardened_002_accepts_legacy_zero_top_level_split(
    pg: asyncpg.Connection,
) -> None:
    """A zero canonical row with no item allocation is a preserved no-op."""

    await _seed_consistent_ledger(pg)
    await pg.execute(
        "insert into public.expense_split(expense_id, receipt_item_id, user_id, amount) "
        "values ($1, null, $2, 0)",
        EXPENSE,
        A,
    )

    assert await _report_checks(pg) == {"accepted_zero_top_level_split"}
    await apply_sql_file(pg, "002_expense_money_numeric.sql")
    assert all(
        value[0] == "numeric" for value in (await _money_types(pg)).values()
    )


async def test_hardened_002_rejects_zero_top_level_split_with_item_allocation(
    pg: asyncpg.Connection,
) -> None:
    """A zero canonical row backed by item allocations is not a no-op."""

    await _seed_consistent_ledger(pg)
    await pg.execute("update public.expense set amount = 12 where id = $1", EXPENSE)
    await pg.execute("update public.receipt_item set price = 12 where id = $1", ITEM)
    await pg.execute(
        "update public.user_group set balance = -11, expense = 11 "
        "where group_id = $1 and user_id = $2",
        GROUP,
        C,
    )
    await pg.execute(
        "update public.debt set amount = 11 where group_id = $1 and is_paid = false",
        GROUP,
    )
    await pg.execute(
        "update public.expense_split set amount = 11 "
        "where expense_id = $1 and user_id = $2",
        EXPENSE,
        C,
    )
    await pg.execute(
        "insert into public.expense_split(expense_id, receipt_item_id, user_id, amount) "
        "values ($1, null, $2, 0), ($1, $3, $2, 1)",
        EXPENSE,
        A,
        ITEM,
    )

    checks = await _report_checks(pg)
    assert "zero_top_level_split_with_item_allocation" in checks

    with pytest.raises(
        asyncpg.PostgresError, match="zero top-level splits have item allocations"
    ):
        await apply_sql_file(pg, "002_expense_money_numeric.sql")
    await pg.execute("rollback")
    _assert_float8(await _money_types(pg))


@pytest.mark.parametrize(
    ("case", "check_name", "error"),
    [
        ("negative_spend", "negative_member_spend", "members have negative spend"),
        ("self_debt", "unpaid_self_debt", "unpaid debts have invalid participants"),
        (
            "missing_member",
            "unpaid_debt_missing_member",
            "unpaid debts have invalid participants",
        ),
        (
            "zero_endpoints",
            "unpaid_debt_zero_borrower_balance",
            "unpaid debts disagree with strict balance direction",
        ),
        (
            "flipped_direction",
            "unpaid_debt_positive_borrower_balance",
            "debts disagree with member balances",
        ),
        (
            "paid_history",
            "paid_debt_history_invalid",
            "paid debt rows violate historical policy",
        ),
    ],
)
async def test_hardened_002_rejects_invalid_ledger_without_conversion(
    pg: asyncpg.Connection, case: str, check_name: str, error: str
) -> None:
    await _seed_consistent_ledger(pg)

    if case == "negative_spend":
        await pg.execute(
            "update public.user_group set expense = -10 where user_id = $1 and group_id = $2",
            C,
            GROUP,
        )
    elif case == "self_debt":
        await pg.execute(
            "insert into public.debt(group_id, lender_id, borrower_id, amount, is_paid) "
            "values ($1, $2, $2, 1, false)",
            GROUP,
            B,
        )
    elif case == "missing_member":
        await _seed_user(pg, D, "dana")
        await pg.execute(
            "insert into public.debt(group_id, lender_id, borrower_id, amount, is_paid) "
            "values ($1, $2, $3, 1, false)",
            GROUP,
            D,
            A,
        )
    elif case == "zero_endpoints":
        await pg.execute(
            "update public.user_group set balance = 0 where group_id = $1", GROUP
        )
    elif case == "flipped_direction":
        await pg.execute(
            "update public.user_group set balance = case when user_id = $2 then -10 "
            "when user_id = $3 then 10 else 0 end where group_id = $1",
            GROUP,
            A,
            C,
        )
    elif case == "paid_history":
        await pg.execute(
            "update public.debt set borrower_id = lender_id where is_paid = true"
        )

    checks = await _report_checks(pg)
    assert check_name in checks, f"report missed {check_name}: {sorted(checks)}"

    with pytest.raises(asyncpg.PostgresError, match=error):
        await apply_sql_file(pg, "002_expense_money_numeric.sql")
    await pg.execute("rollback")
    _assert_float8(await _money_types(pg))
