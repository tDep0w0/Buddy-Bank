import subprocess
from uuid import uuid4

import asyncpg
import pytest

from tests.integration.conftest import REPO_ROOT
from tests.integration.test_group_lifecycle import accept, client, create, payload
from tests.integration.test_postgres_concurrency import A, B, _seed_identity
from tests.integration.test_storage_hardening import _as_actor, _ensure_roles_and_storage_stub

pytestmark = [pytest.mark.postgres_integration, pytest.mark.asyncio]


async def test_exact_fresh_schema_boots_group_and_ledger(pg, session_factory):
    # The guarded fixture already established that this is a disposable DB.
    await pg.execute("drop schema public cascade; create schema public")
    await _ensure_roles_and_storage_stub(pg)
    # A fresh provider has no customer policies (the upgrade stub has legacy policies).
    for row in await pg.fetch("select quote_ident(policyname) as name, quote_ident(tablename) as tab from pg_policies where schemaname = 'storage'"):
        await pg.execute(f'drop policy {row["name"]} on storage.{row["tab"]}')
    sql = subprocess.check_output(["bash", str(REPO_ROOT / "scripts/render-supabase-test-schema.sh")], text=True)
    await pg.execute(sql)
    assert dict(await pg.fetch("select id, public from storage.buckets")) == {"avatars": True, "receipts": False}
    await _seed_identity(pg, legacy_group=False)
    with pytest.raises(asyncpg.PostgresError, match="must not have Auth accounts"):
        await pg.execute(sql)
    await pg.execute("rollback")
    async with client(session_factory, A) as a, client(session_factory, B) as b:
        group = await create(a, B)
        await accept(b, group)
        expense = await a.post("/expenses/", json={**payload(group), "occurred_on": "2024-02-29"})
        assert expense.status_code == 200, expense.text
        assert expense.json()["amount"] == "10.00"
        assert expense.json()["occurred_on"] == "2024-02-29"
        balances = (await a.get(group + "/management")).json()["members"]
        assert sorted(m["balance"] for m in balances) == ["-10.00", "10.00"]

    await _as_actor(pg, "anon", None)
    try:
        assert not await pg.fetchval('select has_table_privilege(current_user, \'public."user"\', \'select\')')
    finally:
        await pg.execute("reset role")
    await _as_actor(pg, "authenticated", A)
    try:
        assert await pg.fetchval('select count(*) from public."user" where id = $1', B) == 1
        with pytest.raises(asyncpg.InsufficientPrivilegeError):
            await pg.execute('update public."user" set username = $1 where id = $2', "denied", uuid4())
    finally:
        await pg.execute("reset role")
