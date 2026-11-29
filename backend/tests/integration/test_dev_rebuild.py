import subprocess
from uuid import UUID

import asyncpg
import pytest

from tests.integration.conftest import REPO_ROOT
from tests.integration.test_storage_hardening import _ensure_roles_and_storage_stub


pytestmark = [pytest.mark.postgres_integration, pytest.mark.asyncio]


async def test_rebuild_preserves_auth_and_realtime_and_removes_legacy_data(pg):
    await _ensure_roles_and_storage_stub(pg)
    await pg.execute("""
        create function public.update_group(uuid, uuid, text, text, uuid[])
          returns int language sql as 'select 1';
        create function public.create_group(uuid, text, text, uuid[])
          returns int language sql as 'select 1';
        create function public.accept_friend_request(uuid, uuid)
          returns int language sql as 'select 1';
        drop publication if exists supabase_realtime;
        create publication supabase_realtime for table public."user", public."group",
          public.friend, public.friend_request;
        insert into storage.buckets(id, name, public) values ('receipts', 'receipts', true);
        insert into public."group"(id, name) values (gen_random_uuid(), 'legacy');
    """)
    ids = [UUID(int=i) for i in range(1, 9)]
    await pg.executemany("insert into auth.users(id) values($1)", [(i,) for i in ids])
    sql = subprocess.check_output(
        ["python3", str(REPO_ROOT / "scripts/render-buddy-bank-rebuild.py")], text=True
    )

    async def execute(expected):
        for key, values in (("expected_auth", expected), ("preserved_auth", ids[:3])):
            await pg.fetchval("select set_config($1,$2,true)", f"buddy_bank.{key}",
                              "{" + ",".join(map(str, values)) + "}")
        await pg.execute(sql)

    with pytest.raises(asyncpg.RaiseError, match="Unexpected Auth account scope"):
        async with pg.transaction():
            await execute(ids[:-1] + [UUID(int=9)])
    assert await pg.fetchval('select count(*) from public."group"') == 1

    async with pg.transaction():
        await execute(ids)
        assert await pg.fetchval('select count(*) from public."group"') == 0
    assert [r["id"] for r in await pg.fetch("select id from auth.users order by id")] == ids
    assert [r["id"] for r in await pg.fetch('select id from public."user" order by id')] == ids[:3]
    assert not await pg.fetchval("select public from storage.buckets where id = 'receipts'")
    assert await pg.fetchval("select count(*) from pg_tables where schemaname='public'") == 17
    assert await pg.fetchval("select count(*) from pg_publication_tables where pubname='supabase_realtime'") == 4
