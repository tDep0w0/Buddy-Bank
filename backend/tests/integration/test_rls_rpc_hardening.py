"""Adversarial RLS/RPC tests on a disposable local PostgreSQL.

Mirrors the audited Supabase role model with local `anon`, `authenticated` and
`service_role` roles plus an auth.uid() stub. All mutations are confined to a
database whose DSN passes the loopback/disposable guard in conftest.py.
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
G1 = uuid.UUID("44444444-4444-4444-8444-444444444444")
G2 = uuid.UUID("55555555-5555-4555-8555-555555555555")
E1 = uuid.UUID("66666666-6666-4666-8666-666666666666")
E2 = uuid.UUID("77777777-7777-4777-8777-777777777777")

FINANCIAL_TABLES = (
    '"group"',
    "expense",
    "expense_split",
    "receipt_item",
    "user_group",
    "debt",
)


async def _ensure_roles_and_auth(pg: asyncpg.Connection) -> None:
    for role in ("anon", "authenticated", "service_role"):
        if not await pg.fetchval("select 1 from pg_roles where rolname = $1", role):
            await pg.execute(f"create role {role}")
        await pg.execute(f"grant usage on schema public to {role}")
    await pg.execute("grant usage on schema auth to anon, authenticated, service_role")
    await pg.execute(
        """
        create or replace function auth.uid()
        returns uuid language sql stable
        as $$ select nullif(current_setting('app.current_user_id', true), '')::uuid $$
        """
    )


async def _apply_hardening(pg: asyncpg.Connection) -> None:
    await apply_sql_file(pg, "004_expense_rls_grants_proposal.sql")
    await apply_sql_file(pg, "005_harden_rpcs.sql")


async def _prepare(pg: asyncpg.Connection) -> None:
    await _ensure_roles_and_auth(pg)
    await _apply_hardening(pg)


async def _set_actor(pg: asyncpg.Connection, actor: uuid.UUID | None) -> None:
    value = "" if actor is None else str(actor)
    await pg.execute("select set_config('app.current_user_id', $1, false)", value)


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


async def _seed_group(
    pg: asyncpg.Connection, group_id: uuid.UUID, name: str, members: tuple[uuid.UUID, ...]
) -> None:
    await pg.execute('insert into public."group"(id, name) values ($1, $2)', group_id, name)
    for member in members:
        await pg.execute(
            "insert into public.user_group(user_id, group_id) values ($1, $2)", member, group_id
        )


async def _seed_expense(
    pg: asyncpg.Connection, expense_id: uuid.UUID, group_id: uuid.UUID, payer: uuid.UUID
) -> None:
    await pg.execute(
        "insert into public.expense(id, group_id, payer_id, amount) values ($1, $2, $3, 1)",
        expense_id,
        group_id,
        payer,
    )


async def _expect_db_error(pg: asyncpg.Connection, sql: str, *args, match: str) -> None:
    with pytest.raises(asyncpg.PostgresError, match=match):
        await pg.execute(sql, *args)
    await pg.execute("rollback")


async def test_harden_005_rejects_spoofed_identities(pg: asyncpg.Connection) -> None:
    await _prepare(pg)
    await _seed_user(pg, A, "alice")
    await _seed_user(pg, B, "bob")
    await _set_actor(pg, A)

    await _expect_db_error(
        pg,
        "select public.create_group($1, $2, null, null)",
        B,
        "spoofed",
        match="creator must be the authenticated user",
    )
    await _expect_db_error(
        pg,
        "select public.accept_friend_request($1, $2)",
        B,
        A,
        match="receiver must be the authenticated user",
    )
    await _expect_db_error(
        pg,
        "select public.update_group($1, $2, $3, null, null)",
        B,
        G1,
        "x",
        match="user must be the authenticated user",
    )


async def test_harden_005_preserves_legitimate_workflows(pg: asyncpg.Connection) -> None:
    await _prepare(pg)
    await _seed_user(pg, A, "alice")
    await _seed_user(pg, B, "bob")
    await pg.execute(
        "insert into public.friend_request(sender_id, receiver_id) values ($1, $2)", B, A
    )
    await _set_actor(pg, A)

    group_id = await pg.fetchval(
        "select public.create_group($1, $2, null, $3::uuid[])", A, "Trip", [B]
    )
    assert await pg.fetch(
        "select user_id from public.user_group where group_id = $1 order by user_id", group_id
    )

    await pg.execute("select public.accept_friend_request($1, $2)", A, B)
    assert await pg.fetchval(
        "select count(*) from public.friend "
        "where user1_id = least($1::uuid,$2::uuid) and user2_id = greatest($1::uuid,$2::uuid)",
        A,
        B,
    ) == 1
    assert await pg.fetchval("select count(*) from public.friend_request") == 0

    returned = await pg.fetchval(
        "select public.update_group($1, $2, $3, null, $4::uuid[])", A, group_id, "Renamed", [B]
    )
    assert returned == group_id
    assert await pg.fetchval('select name from public."group" where id = $1', group_id) == "Renamed"

    assert not await pg.fetchval(
        "select has_function_privilege('anon', 'public.create_group(uuid,text,text,uuid[])', 'EXECUTE')"
    )
    assert await pg.fetchval(
        "select has_function_privilege('authenticated', 'public.create_group(uuid,text,text,uuid[])', 'EXECUTE')"
    )


async def test_harden_005_blocks_member_removal(pg: asyncpg.Connection) -> None:
    await _prepare(pg)
    await _seed_user(pg, A, "alice")
    await _seed_user(pg, B, "bob")
    await _set_actor(pg, A)
    group_id = await pg.fetchval(
        "select public.create_group($1, $2, null, $3::uuid[])", A, "Trip", [B]
    )

    await _expect_db_error(
        pg,
        "select public.update_group($1, $2, $3, null, $4::uuid[])",
        A,
        group_id,
        "Renamed",
        [A],
        match="removing members is disabled",
    )
    assert await pg.fetchval(
        "select count(*) from public.user_group where group_id = $1", group_id
    ) == 2


async def test_004_scoped_reads_and_no_direct_writes(pg: asyncpg.Connection) -> None:
    await _prepare(pg)
    await _seed_user(pg, A, "alice")
    await _seed_user(pg, B, "bob")
    await _seed_user(pg, C, "cara")
    await _seed_group(pg, G1, "G1", (A, B))
    await _seed_group(pg, G2, "G2", (C,))
    await _seed_expense(pg, E1, G1, A)
    await _seed_expense(pg, E2, G2, C)

    await _set_actor(pg, A)
    await pg.execute("set role authenticated")
    try:
        visible = await pg.fetch("select id from public.expense")
        assert [row["id"] for row in visible] == [E1]

        await _expect_db_error(
            pg,
            "insert into public.expense(id, group_id, payer_id, amount) values ($1,$2,$3,1)",
            uuid.uuid4(),
            G1,
            A,
            match="permission denied|insufficient privilege",
        )
        await _expect_db_error(
            pg,
            "update public.user_group set balance = 1 where user_id = $1 and group_id = $2",
            A,
            G1,
            match="permission denied|insufficient privilege",
        )
        await _expect_db_error(
            pg,
            "delete from public.debt where group_id = $1",
            G1,
            match="permission denied|insufficient privilege",
        )
    finally:
        await pg.execute("reset role")
        await _set_actor(pg, None)


async def test_004_drops_live_permissive_policies_and_grants(pg: asyncpg.Connection) -> None:
    await _ensure_roles_and_auth(pg)
    for table in FINANCIAL_TABLES:
        await pg.execute(
            f'create policy "Enable read access for all users" on public.{table} '
            "for select to public using (true)"
        )
        await pg.execute(f"grant all on public.{table} to anon, authenticated")

    await _apply_hardening(pg)

    remaining = await pg.fetch(
        """
        select tablename, policyname
          from pg_policies
         where schemaname = 'public'
           and tablename in ('group','expense','expense_split','receipt_item','user_group','debt')
         order by tablename, policyname
        """
    )
    assert all(row["policyname"].startswith("expense_contract_") for row in remaining)
    assert not await pg.fetchval(
        "select has_table_privilege('authenticated', 'public.expense', 'INSERT')"
    )
    assert not await pg.fetchval("select has_table_privilege('anon', 'public.expense', 'SELECT')")
    assert await pg.fetchval(
        "select has_table_privilege('service_role', 'public.expense', 'INSERT')"
    )


async def test_004_blocks_direct_group_deletion(pg: asyncpg.Connection) -> None:
    await _prepare(pg)
    await _seed_group(pg, G1, "Empty", ())
    await _expect_db_error(
        pg,
        'delete from public."group" where id = $1',
        G1,
        match="direct group deletion is disabled",
    )
    assert await pg.fetchval('select count(*) from public."group" where id = $1', G1) == 1
