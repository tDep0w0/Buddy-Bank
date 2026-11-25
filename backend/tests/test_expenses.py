import datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from supabase import AuthApiError

import app.services.expense as expense_service
from app.api import expenses
from app.api.expense_guards import MUTATION_DISABLED_DETAIL
from app.db.deps import get_db
from app.db.models import ExpenseCategory
from app.main import app as main_app
from app.schemas.expense import ExpenseRead

USER_ID = UUID("11111111-1111-4111-8111-111111111111")
GROUP_A = UUID("22222222-2222-4222-8222-222222222222")
GROUP_B = UUID("33333333-3333-4333-8333-333333333333")
EXPENSE_ID = UUID("44444444-4444-4444-8444-444444444444")
AUTH_HEADERS = {"Authorization": "Bearer valid-token"}


def _valid_supabase_response() -> SimpleNamespace:
    return SimpleNamespace(user=SimpleNamespace(id=str(USER_ID), email="user@example.com"))


def _payload(group_id: UUID) -> dict:
    return {
        "payer_id": str(USER_ID),
        "group_id": str(group_id),
        "amount": 10.0,
        "description": "coffee",
        "category": "fd",
        "splits": [{"user_id": str(USER_ID), "amount": 10.0}],
    }


def _expense_read(group_id: UUID = GROUP_A) -> ExpenseRead:
    return ExpenseRead(
        id=EXPENSE_ID,
        payer_id=USER_ID,
        group_id=group_id,
        amount=10.0,
        description="coffee",
        category=ExpenseCategory.FD,
        created_at=datetime.datetime(2026, 1, 1),
        splits=[],
        items=[],
    )


class FakeResult:
    def __init__(self, scalar):
        self._scalar = scalar

    def scalar_one_or_none(self):
        return self._scalar


class FakeSession:
    """Minimal AsyncSession double: authorization SQL still runs against it."""

    def __init__(self, memberships, stored_expenses):
        self.memberships = memberships
        self.stored_expenses = stored_expenses
        self.for_update_calls = 0

    async def execute(self, stmt):
        sql = str(stmt)
        if "FOR UPDATE" in sql:
            self.for_update_calls += 1

        params = stmt.compile().params
        if "user_id_1" in params:
            pair = (params["user_id_1"], params["group_id_1"])
            member = SimpleNamespace(user_id=pair[0], group_id=pair[1]) if pair in self.memberships else None
            return FakeResult(member)

        if "id_1" in params:
            return FakeResult(self.stored_expenses.get(params["id_1"]))

        raise AssertionError(f"Unexpected SQL: {sql}")


def _session(member_groups=(), expense_group: UUID | None = None) -> FakeSession:
    memberships = {(USER_ID, group_id) for group_id in member_groups}
    stored_expenses = (
        {EXPENSE_ID: SimpleNamespace(id=EXPENSE_ID, group_id=expense_group)}
        if expense_group is not None
        else {}
    )
    return FakeSession(memberships, stored_expenses)


@pytest.fixture
def make_expenses_client():
    def _make(session: FakeSession) -> TestClient:
        app = FastAPI()
        app.include_router(expenses.router, prefix="/api/expenses")

        async def override_db():
            yield session

        app.dependency_overrides[get_db] = override_db
        return TestClient(app)

    return _make


def test_create_expense_missing_auth(make_expenses_client, patch_supabase):
    patch_supabase(
        lambda token: pytest.fail("Supabase must not be called without credentials")
    )

    response = make_expenses_client(_session()).post(
        "/api/expenses/", json=_payload(GROUP_A)
    )

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == 'Bearer error="invalid_request"'


def test_create_expense_invalid_auth(
    make_expenses_client, patch_supabase, monkeypatch
):
    def get_user(token):
        raise AuthApiError("Invalid JWT", 401, "invalid_jwt")

    patch_supabase(get_user)
    add_mock = AsyncMock()
    monkeypatch.setattr(expenses, "add_expense", add_mock)

    response = make_expenses_client(_session({GROUP_A})).post(
        "/api/expenses/", json=_payload(GROUP_A), headers=AUTH_HEADERS
    )

    assert response.status_code == 401
    add_mock.assert_not_awaited()


def test_create_expense_allows_member(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    session = _session({GROUP_A})
    add_mock = AsyncMock(return_value=_expense_read(GROUP_A))
    monkeypatch.setattr(expenses, "add_expense", add_mock)

    response = make_expenses_client(session).post(
        "/api/expenses/", json=_payload(GROUP_A), headers=AUTH_HEADERS
    )

    assert response.status_code == 200
    assert response.json()["group_id"] == str(GROUP_A)
    add_mock.assert_awaited_once()
    assert session.for_update_calls >= 1


def test_create_expense_rejects_non_member(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    add_mock = AsyncMock()
    monkeypatch.setattr(expenses, "add_expense", add_mock)

    response = make_expenses_client(_session()).post(
        "/api/expenses/", json=_payload(GROUP_A), headers=AUTH_HEADERS
    )

    assert response.status_code == 403
    assert response.json()["detail"] == "Not authorized for this group"
    add_mock.assert_not_awaited()


def test_create_expense_client_group_id_manipulation_rejected(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    add_mock = AsyncMock()
    monkeypatch.setattr(expenses, "add_expense", add_mock)

    response = make_expenses_client(_session({GROUP_A})).post(
        "/api/expenses/", json=_payload(GROUP_B), headers=AUTH_HEADERS
    )

    assert response.status_code == 403
    add_mock.assert_not_awaited()


def test_read_expense_allows_member(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    get_mock = AsyncMock(return_value=_expense_read(GROUP_A))
    monkeypatch.setattr(expenses, "get_expense", get_mock)

    response = make_expenses_client(
        _session({GROUP_A}, GROUP_A)
    ).get(f"/api/expenses/{EXPENSE_ID}", headers=AUTH_HEADERS)

    assert response.status_code == 200
    assert response.json()["id"] == str(EXPENSE_ID)
    assert get_mock.await_count == 1


def test_read_expense_rejects_non_member(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    get_mock = AsyncMock()
    monkeypatch.setattr(expenses, "get_expense", get_mock)

    response = make_expenses_client(
        _session({GROUP_B}, GROUP_A)
    ).get(f"/api/expenses/{EXPENSE_ID}", headers=AUTH_HEADERS)

    assert response.status_code == 403
    get_mock.assert_not_awaited()


def test_read_expense_not_found(make_expenses_client, patch_supabase, monkeypatch):
    patch_supabase(lambda token: _valid_supabase_response())
    get_mock = AsyncMock()
    monkeypatch.setattr(expenses, "get_expense", get_mock)

    response = make_expenses_client(
        _session({GROUP_A}, None)
    ).get(f"/api/expenses/{EXPENSE_ID}", headers=AUTH_HEADERS)

    assert response.status_code == 404
    get_mock.assert_not_awaited()


def test_read_expense_belonging_to_another_group_rejected(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    get_mock = AsyncMock()
    monkeypatch.setattr(expenses, "get_expense", get_mock)

    response = make_expenses_client(
        _session({GROUP_A}, GROUP_B)
    ).get(f"/api/expenses/{EXPENSE_ID}", headers=AUTH_HEADERS)

    assert response.status_code == 403
    get_mock.assert_not_awaited()


@pytest.mark.parametrize("method", ["put", "delete"])
def test_mutation_on_nonexistent_expense_returns_404(
    make_expenses_client, patch_supabase, monkeypatch, method
):
    patch_supabase(lambda token: _valid_supabase_response())
    update_mock = AsyncMock()
    delete_mock = AsyncMock()
    monkeypatch.setattr(expense_service, "update_expense", update_mock)
    monkeypatch.setattr(expense_service, "delete_expense", delete_mock)

    client = make_expenses_client(_session({GROUP_A}, None))
    kwargs = {"json": _payload(GROUP_A)} if method == "put" else {}
    response = getattr(client, method)(
        f"/api/expenses/{EXPENSE_ID}", headers=AUTH_HEADERS, **kwargs
    )

    assert response.status_code == 404
    update_mock.assert_not_awaited()
    delete_mock.assert_not_awaited()


def test_update_non_member_never_invokes_service(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    update_mock = AsyncMock()
    monkeypatch.setattr(expense_service, "update_expense", update_mock)

    response = make_expenses_client(
        _session({GROUP_B}, GROUP_A)
    ).put(
        f"/api/expenses/{EXPENSE_ID}",
        json=_payload(GROUP_A),
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 403
    update_mock.assert_not_awaited()


def test_update_member_gets_explicit_disabled_response(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    update_mock = AsyncMock()
    monkeypatch.setattr(expense_service, "update_expense", update_mock)

    response = make_expenses_client(
        _session({GROUP_A}, GROUP_A)
    ).put(
        f"/api/expenses/{EXPENSE_ID}",
        json=_payload(GROUP_A),
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 501
    assert response.json()["detail"] == MUTATION_DISABLED_DETAIL
    update_mock.assert_not_awaited()


def test_update_cross_group_attempt_rejected(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    update_mock = AsyncMock()
    monkeypatch.setattr(expense_service, "update_expense", update_mock)

    response = make_expenses_client(
        _session({GROUP_A, GROUP_B}, GROUP_A)
    ).put(
        f"/api/expenses/{EXPENSE_ID}",
        json=_payload(GROUP_B),
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 403
    assert response.json()["detail"] == "Cross-group expense reassignment is not allowed"
    update_mock.assert_not_awaited()


def test_delete_non_member_never_invokes_service(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    delete_mock = AsyncMock()
    monkeypatch.setattr(expense_service, "delete_expense", delete_mock)

    response = make_expenses_client(
        _session({GROUP_B}, GROUP_A)
    ).delete(f"/api/expenses/{EXPENSE_ID}", headers=AUTH_HEADERS)

    assert response.status_code == 403
    delete_mock.assert_not_awaited()


def test_delete_member_gets_explicit_disabled_response(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    delete_mock = AsyncMock()
    monkeypatch.setattr(expense_service, "delete_expense", delete_mock)

    response = make_expenses_client(
        _session({GROUP_A}, GROUP_A)
    ).delete(f"/api/expenses/{EXPENSE_ID}", headers=AUTH_HEADERS)

    assert response.status_code == 501
    assert response.json()["detail"] == MUTATION_DISABLED_DETAIL
    delete_mock.assert_not_awaited()


def test_expense_router_mounted_in_main_app_with_bearer_security():
    routes = {
        (route.path, method)
        for route in main_app.routes
        for method in getattr(route, "methods", set())
    }
    assert {
        ("/api/expenses/", "POST"),
        ("/api/expenses/{expense_id}", "GET"),
        ("/api/expenses/{expense_id}", "PUT"),
        ("/api/expenses/{expense_id}", "DELETE"),
    }.issubset(routes)

    schema = main_app.openapi()
    for path, methods in {
        "/api/expenses/": ("post",),
        "/api/expenses/{expense_id}": ("get", "put", "delete"),
    }.items():
        for method in methods:
            assert schema["paths"][path][method]["security"] == [
                {"BearerAuth": []}
            ]
