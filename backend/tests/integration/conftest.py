"""Shared fixtures for production-path PostgreSQL integration tests.

These tests only run when ``BUDDY_BANK_TEST_DATABASE_URL`` points to a
disposable PostgreSQL database on loopback whose name starts with
``buddy_bank_test``. A production or remote DSN is refused, not skipped.
"""

from __future__ import annotations

import os
from pathlib import Path
from urllib.parse import urlparse

import asyncpg
import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.api import expenses as expense_routes
from app.api import friends as friend_routes
from app.api import settlements as settlement_routes
from app.api.deps import AuthenticatedUser, get_current_user
from app.db.deps import get_db
from fastapi import FastAPI

REPO_ROOT = Path(__file__).resolve().parents[3]
SQL_DIR = REPO_ROOT / "supabase" / "sql"
TEST_DB_PREFIX = "buddy_bank_test"
LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}

SCHEMA_SQL = """
create schema if not exists auth;
create schema if not exists public;
create type expense_category as enum
  ('general', 'fd', 'transport', 'shopping', 'entertainment');

create table auth.users (
  id uuid primary key,
  email text
);

create table public."user" (
  id uuid primary key,
  username text not null unique,
  realname text not null,
  created_at timestamptz not null default now(),
  image_url text,
  constraint users_id_fkey foreign key (id) references auth.users(id)
    on delete cascade on update cascade
);

create table public."group" (
  id uuid primary key,
  name text not null,
  created_at timestamptz not null default now(),
  image_url text
);

create table public.user_group (
  user_id uuid not null,
  group_id uuid not null,
  balance double precision not null default 0,
  expense double precision not null default 0,
  primary key (user_id, group_id),
  constraint user_group_user_id_fkey foreign key (user_id)
    references public."user"(id) on delete cascade on update cascade,
  constraint user_group_group_id_fkey foreign key (group_id)
    references public."group"(id) on delete cascade on update cascade
);

create table public.expense (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  group_id uuid not null,
  payer_id uuid not null,
  amount double precision not null,
  category expense_category not null default 'general',
  description text,
  receipt_image_url text,
  constraint expense_group_id_fkey foreign key (group_id)
    references public."group"(id) on delete cascade on update cascade,
  constraint expenses_payer_id_fkey foreign key (payer_id)
    references public."user"(id) on delete cascade on update cascade
);

create table public.receipt_item (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null,
  name text not null,
  price double precision not null,
  created_at timestamptz not null default now(),
  constraint receipt_items_expense_id_fkey foreign key (expense_id)
    references public.expense(id) on delete cascade on update cascade
);

create table public.expense_split (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null,
  receipt_item_id uuid,
  user_id uuid not null,
  amount double precision not null,
  created_at timestamptz not null default now(),
  constraint expense_split_expense_id_fkey foreign key (expense_id)
    references public.expense(id) on delete cascade on update cascade,
  constraint expense_split_receipt_item_id_fkey foreign key (receipt_item_id)
    references public.receipt_item(id) on delete cascade on update cascade,
  constraint expense_splits_user_id_fkey foreign key (user_id)
    references public."user"(id) on delete cascade on update cascade
);

create table public.debt (
  group_id uuid not null,
  lender_id uuid not null,
  borrower_id uuid not null,
  amount double precision not null,
  is_paid boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (group_id, lender_id, borrower_id),
  constraint debts_group_id_fkey foreign key (group_id)
    references public."group"(id) on delete cascade on update cascade,
  constraint debts_lender_id_fkey foreign key (lender_id)
    references public."user"(id) on delete cascade on update cascade,
  constraint debts_borrower_id_fkey foreign key (borrower_id)
    references public."user"(id) on delete cascade on update cascade
);

create table public.friend (
  user1_id uuid not null,
  user2_id uuid not null,
  check (user1_id < user2_id),
  primary key (user2_id, user1_id),
  constraint Friends_user1_id_fkey foreign key (user1_id)
    references public."user"(id) on delete cascade on update cascade,
  constraint Friends_user2_id_fkey foreign key (user2_id)
    references public."user"(id) on delete cascade on update cascade
);

create table public.friend_request (
  sender_id uuid not null,
  receiver_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (sender_id, receiver_id),
  constraint friend_request_sender_id_fkey foreign key (sender_id)
    references public."user"(id),
  constraint friend_request_receiver_id_fkey foreign key (receiver_id)
    references public."user"(id)
);
"""


def require_test_database_url() -> str:
    """Return a validated disposable DSN, skipping or failing before any connect."""

    raw = os.getenv("BUDDY_BANK_TEST_DATABASE_URL")
    if not raw:
        pytest.skip(
            "BUDDY_BANK_TEST_DATABASE_URL is not set; no isolated PostgreSQL "
            "database was configured"
        )

    parsed = urlparse(raw)
    host = (parsed.hostname or "").lower()
    database = parsed.path.lstrip("/")
    if parsed.scheme not in {"postgresql", "postgresql+asyncpg"} or parsed.query or parsed.fragment:
        pytest.fail("test DSN must be PostgreSQL without override parameters or fragments")
    if host not in LOOPBACK_HOSTS:
        pytest.fail(
            f"refusing non-loopback PostgreSQL host {host!r}; integration tests "
            "may only use a disposable local database"
        )
    if not database.startswith(TEST_DB_PREFIX):
        pytest.fail(
            f"refusing database {database!r}; name must start with "
            f"{TEST_DB_PREFIX!r}"
        )
    return raw


def _asyncpg_dsn(dsn: str) -> str:
    return dsn.replace("postgresql+asyncpg://", "postgresql://", 1)


def _sqlalchemy_dsn(dsn: str) -> str:
    if dsn.startswith("postgresql+asyncpg://"):
        return dsn
    if dsn.startswith("postgresql://"):
        return dsn.replace("postgresql://", "postgresql+asyncpg://", 1)
    pytest.fail("BUDDY_BANK_TEST_DATABASE_URL must be a postgresql:// DSN")


async def apply_sql_file(connection: asyncpg.Connection, filename: str) -> None:
    sql = (SQL_DIR / filename).read_text(encoding="utf-8")
    await connection.execute(sql)


async def reset_schema(connection: asyncpg.Connection) -> None:
    if await connection.fetchval("""
        select exists(select 1 from information_schema.columns
          where table_schema = 'auth' and table_name = 'users' and column_name = 'encrypted_password')
    """):
        pytest.fail("refusing to reset a database with a real Supabase Auth schema")
    await connection.execute("drop schema if exists public cascade")
    await connection.execute("drop schema if exists auth cascade")
    await connection.execute(SCHEMA_SQL)


@pytest.fixture
def test_database_url() -> str:
    return require_test_database_url()


@pytest_asyncio.fixture
async def pg(test_database_url: str):
    """A fresh disposable schema. Yields the raw asyncpg connection."""

    connection = await asyncpg.connect(_asyncpg_dsn(test_database_url))
    try:
        await reset_schema(connection)
        yield connection
    finally:
        try:
            await connection.execute("rollback")
        except asyncpg.PostgresError:
            pass
        await connection.close()


@pytest_asyncio.fixture
async def session_factory(test_database_url: str):
    engine = create_async_engine(
        _sqlalchemy_dsn(test_database_url),
        poolclass=NullPool,
        echo=False,
    )
    factory = async_sessionmaker(engine, expire_on_commit=False)
    try:
        yield factory
    finally:
        await engine.dispose()


def make_expense_client(factory, actor_id):
    """Mount the real expense router with a production-shaped get_db override."""

    app = FastAPI()
    app.include_router(expense_routes.router, prefix="/api/expenses")

    async def override_db():
        async with factory() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    async def override_user() -> AuthenticatedUser:
        return AuthenticatedUser(id=actor_id, email="integration@example.com")

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_user] = override_user
    transport = ASGITransport(app=app)
    return AsyncClient(transport=transport, base_url="http://integration")


def make_settlement_client(factory, actor_id, *, raise_app_exceptions=True):
    """Mount the real settlement router with a production-shaped transaction."""

    app = FastAPI()
    app.include_router(settlement_routes.router, prefix="/api/groups")

    async def override_db():
        async with factory() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    async def override_user() -> AuthenticatedUser:
        return AuthenticatedUser(id=actor_id, email="integration@example.com")

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_user] = override_user
    transport = ASGITransport(app=app, raise_app_exceptions=raise_app_exceptions)
    return AsyncClient(transport=transport, base_url="http://integration")


def make_friend_client(factory, actor_id):
    """Mount the real friendship/direct-context router for integration tests."""

    app = FastAPI()
    app.include_router(friend_routes.router, prefix="/api/friends")

    async def override_db():
        async with factory() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    async def override_user() -> AuthenticatedUser:
        return AuthenticatedUser(id=actor_id, email="integration@example.com")

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_user] = override_user
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://integration")
