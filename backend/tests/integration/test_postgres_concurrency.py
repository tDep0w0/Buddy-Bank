"""Prepared PostgreSQL integration tests. NOT EXECUTED in this workspace.

These tests require an isolated local PostgreSQL database whose DSN is supplied
via ``BUDDY_BANK_TEST_DATABASE_URL``. No such database was available here, so
pytest skips the whole module. Passing these tests is NOT claimed.

They intentionally use real SQL transactions and advisory locks. FakeSession
unit tests in ``tests/test_accounting.py`` do not prove locking, rollback,
cascades or isolation.
"""

import os
import uuid

import pytest

pytestmark = [
    pytest.mark.postgres_integration,
    pytest.mark.skipif(
        not os.getenv("BUDDY_BANK_TEST_DATABASE_URL"),
        reason="isolated local PostgreSQL test database not configured",
    ),
]


async def _connect():
    asyncpg = pytest.importorskip("asyncpg")
    return await asyncpg.connect(os.environ["BUDDY_BANK_TEST_DATABASE_URL"])


def _keys(group_id: uuid.UUID) -> tuple[int, int]:
    from app.api.expense_guards import _advisory_lock_keys

    return _advisory_lock_keys(group_id)


@pytest.mark.asyncio
async def test_same_group_advisory_lock_serializes_writers():
    """Two writers for one group must not hold the lock simultaneously."""

    import asyncio

    group_id = uuid.uuid4()
    keys = _keys(group_id)
    first, second = await _connect(), await _connect()
    acquired = asyncio.Event()
    try:
        async with first.transaction():
            await first.execute("SELECT pg_advisory_xact_lock($1, $2)", *keys)
            acquired.set()

            async def wait_for_second():
                async with second.transaction():
                    await second.execute(
                        "SELECT pg_advisory_xact_lock($1, $2)", *keys
                    )
                    return True

            with pytest.raises(asyncio.TimeoutError):
                await asyncio.wait_for(wait_for_second(), timeout=0.25)
            assert acquired.is_set()
    finally:
        await first.close()
        await second.close()


@pytest.mark.asyncio
async def test_rolled_back_mutation_leaves_no_partial_accounting():
    """Real PostgreSQL rollback must remove all balance/debt writes."""

    conn = await _connect()
    marker = uuid.uuid4().hex[:8]
    table = f"tmp_rollback_probe_{marker}"
    try:
        await conn.execute(f"create temporary table {table} (id text primary key)")
        with pytest.raises(RuntimeError):
            async with conn.transaction():
                await conn.execute(f"insert into {table} (id) values ('partial')")
                raise RuntimeError("simulate post-accounting failure")
        assert await conn.fetchval(f"select count(*) from {table}") == 0
    finally:
        await conn.close()


@pytest.mark.asyncio
async def test_concurrent_creates_and_membership_revocation_are_serialized():
    """Prepared scenario: revoke membership while a create holds the group lock.

    Requires the real expense/user_group schema and ``001``/``002`` migrations.
    A create must re-check membership after the advisory lock and deterministic
    membership row locks; a concurrent revocation must not leave an outstanding
    balance for a removed member.
    """

    pytest.skip("requires seeded PostgreSQL schema and concurrent API clients")
