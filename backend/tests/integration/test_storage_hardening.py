"""Prepared 006 private-receipt-storage rehearsal on disposable PostgreSQL."""

from __future__ import annotations

import uuid

import asyncpg
import pytest

from tests.integration.conftest import apply_sql_file

pytestmark = [pytest.mark.postgres_integration, pytest.mark.asyncio]

USER = uuid.UUID("11111111-1111-4111-8111-111111111111")
OUTSIDER = uuid.UUID("22222222-2222-4222-8222-222222222222")
GROUP = uuid.UUID("33333333-3333-4333-8333-333333333333")
OTHER_GROUP = uuid.UUID("44444444-4444-4444-8444-444444444444")
OBJECT = uuid.UUID("55555555-5555-4555-8555-555555555555")


async def _ensure_roles_and_storage_stub(pg: asyncpg.Connection) -> None:
    await pg.execute("create schema if not exists storage")
    for role in ("anon", "authenticated", "service_role"):
        if not await pg.fetchval("select 1 from pg_roles where rolname = $1", role):
            await pg.execute(f"create role {role}")
        await pg.execute(f"grant usage on schema public, auth, storage to {role}")
    await pg.execute(
        """
        create or replace function auth.uid()
        returns uuid language sql stable
        as $$ select nullif(current_setting('app.current_user_id', true), '')::uuid $$
        """
    )
    await pg.execute("grant execute on function auth.uid() to anon, authenticated, service_role")
    await pg.execute(
        """
        create table if not exists storage.buckets (
          id text primary key,
          name text not null,
          public boolean not null default false,
          file_size_limit bigint,
          allowed_mime_types text[]
        )
        """
    )
    await pg.execute(
        """
        create table if not exists storage.objects (
          id uuid primary key,
          bucket_id text not null,
          name text not null,
          owner text,
          metadata jsonb not null default '{}'::jsonb
        )
        """
    )
    await pg.execute(
        """
        create or replace function storage.foldername(name text)
        returns text[] language sql immutable
        as $$ select (string_to_array(name, '/'))[1:1] $$
        """
    )
    await pg.execute("delete from storage.objects")
    await pg.execute("delete from storage.buckets")
    await pg.execute(
        """
        do $$
        declare r record;
        begin
          for r in select policyname, tablename from pg_policies where schemaname = 'storage'
          loop
            execute format('drop policy if exists %I on storage.%I', r.policyname, r.tablename);
          end loop;
        end $$;
        """
    )
    await pg.execute("alter table storage.objects enable row level security")
    await pg.execute("alter table storage.buckets enable row level security")
    # Live permissive policies from the audit, recreated for the rehearsal.
    await pg.execute(
        """
        create policy "Enable insert for all users" on storage.objects
          for insert to public with check (true);
        create policy "Enable read access for all users" on storage.objects
          for select to public using (true);
        create policy "Enable update for all users" on storage.objects
          for update to public using (true) with check (true);
        create policy "Enable read access for all users" on storage.buckets
          for select to public using (true);
        """
    )
    await pg.execute("grant all on storage.objects, storage.buckets to public")


async def _seed_member(pg: asyncpg.Connection) -> None:
    await pg.execute(
        "insert into auth.users(id, email) values ($1, $2)", USER, "member@example.test"
    )
    await pg.execute(
        'insert into public."user"(id, username, realname) values ($1, $2, $3)',
        USER,
        "member",
        "member",
    )
    await pg.execute('insert into public."group"(id, name) values ($1, $2)', GROUP, "Trip")
    await pg.execute(
        "insert into public.user_group(user_id, group_id) values ($1, $2)", USER, GROUP
    )


async def _as_actor(pg: asyncpg.Connection, role: str, actor: uuid.UUID | None) -> None:
    await pg.execute(f"set role {role}")
    value = "" if actor is None else str(actor)
    await pg.execute("select set_config('app.current_user_id', $1, false)", value)


async def _expect_denied(pg: asyncpg.Connection, sql: str, *args: object) -> None:
    await pg.execute("begin")
    denied = False
    try:
        await pg.execute(sql, *args)
    except asyncpg.PostgresError:
        denied = True
    finally:
        await pg.execute("rollback")
    assert denied, "operation should have been denied by 006"


async def test_receipts_bucket_is_private_and_scoped(pg: asyncpg.Connection) -> None:
    await _ensure_roles_and_storage_stub(pg)
    await _seed_member(pg)
    await apply_sql_file(pg, "004_expense_rls_grants_proposal.sql")
    await apply_sql_file(pg, "006_private_receipt_storage.sql")

    bucket = await pg.fetchrow(
        "select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'receipts'"
    )
    assert bucket["public"] is False
    assert bucket["file_size_limit"] == 5242880
    assert set(bucket["allowed_mime_types"]) == {"image/jpeg", "image/png", "image/webp"}

    policies = {
        (row["tablename"], row["policyname"])
        for row in await pg.fetch("select tablename, policyname from pg_policies where schemaname = 'storage'")
    }
    assert policies == {
        ("objects", "expense_contract_receipt_insert"),
        ("buckets", "expense_contract_receipt_bucket_select"),
    }

    valid_path = f"{GROUP}/{OBJECT}.jpg"
    await _as_actor(pg, "authenticated", USER)
    await pg.execute(
        "insert into storage.objects(id, bucket_id, name, owner) values ($1, $2, $3, $4)",
        OBJECT,
        "receipts",
        valid_path,
        str(USER),
    )
    # No client SELECT grant/policy; signed URLs come from the backend.
    await _expect_denied(pg, "select id from storage.objects")
    await _expect_denied(
        pg,
        "update storage.objects set name = name where id = $1",
        OBJECT,
    )
    await _expect_denied(
        pg,
        "delete from storage.objects where id = $1",
        OBJECT,
    )
    await _expect_denied(
        pg,
        "insert into storage.objects(id, bucket_id, name, owner) values ($1, $2, $3, $4)",
        uuid.UUID("66666666-6666-4666-8666-666666666666"),
        "receipts",
        f"{OTHER_GROUP}/{uuid.uuid4()}.jpg",
        str(USER),
    )
    await _expect_denied(
        pg,
        "insert into storage.objects(id, bucket_id, name, owner) values ($1, $2, $3, $4)",
        uuid.UUID("77777777-7777-4777-8777-777777777777"),
        "receipts",
        f"{GROUP}/{uuid.uuid4()}.jpg",
        str(OUTSIDER),
    )
    await pg.execute("reset role")
