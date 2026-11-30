import os
from types import SimpleNamespace
from uuid import UUID

# Dummy configuration only: keeps config validation happy without creating a
# production .env file or contacting any external service.
os.environ.setdefault("DB_USER", "test_user")
os.environ.setdefault("DB_PASSWORD", "test_password")
os.environ.setdefault("DB_HOST", "localhost")
os.environ.setdefault("DB_PORT", "5432")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("SUPABASE_URL", "http://127.0.0.1:54321")
os.environ.setdefault("SUPABASE_KEY", "test-supabase-key")
os.environ.setdefault("OPENROUTER_API_KEY", "test-openrouter-key")

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api import deps
from app.api.deps import AuthenticatedUser
from app.db.deps import get_db

VALID_USER_ID = UUID("11111111-1111-4111-8111-111111111111")
VALID_GROUP_ID = UUID("22222222-2222-4222-8222-222222222222")


@pytest.fixture
def valid_user() -> AuthenticatedUser:
    return AuthenticatedUser(id=VALID_USER_ID, email="user@example.com")


@pytest.fixture
def patch_supabase(monkeypatch):
    def _patch(get_user):
        fake_client = SimpleNamespace(auth=SimpleNamespace(get_user=get_user))
        monkeypatch.setattr(deps, "supabase", fake_client)

    return _patch


@pytest.fixture
def main_client() -> TestClient:
    from app.main import app

    with TestClient(app) as client:
        yield client


@pytest.fixture
def receipts_client() -> TestClient:
    from app.api import receipts

    app = FastAPI()
    app.include_router(receipts.router, prefix="/api/receipts")

    async def execute(_statement, params):
        if "receipt_path" in params:
            return SimpleNamespace(one_or_none=lambda: (str(VALID_USER_ID),))
        assert params == {"open_group_id": VALID_GROUP_ID}
        return SimpleNamespace(scalar_one_or_none=lambda: None)

    async def fake_db():
        yield SimpleNamespace(execute=execute)

    app.dependency_overrides[get_db] = fake_db

    with TestClient(app) as client:
        yield client


@pytest.fixture
def expenses_client() -> TestClient:
    from app.api import expenses

    app = FastAPI()
    app.include_router(expenses.router, prefix="/api/expenses")

    async def fail_get_db():
        raise AssertionError("get_db must not run before authentication")
        yield  # pragma: no cover

    app.dependency_overrides[get_db] = fail_get_db

    with TestClient(app) as client:
        yield client
