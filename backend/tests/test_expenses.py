import datetime
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import UUID

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from supabase import AuthApiError

from app.api import expenses
from app.api.expense_guards import validate_participants
from app.db.deps import get_db
from app.db.models import ExpenseCategory
from app.main import app as main_app
from app.schemas.expense import ExpenseRead
from app.services.debt import DebtBalanceInvariantError, DebtRefreshConflict
from app.services.money import MonetaryValueError

USER_ID = UUID("11111111-1111-4111-8111-111111111111")
MEMBER_ID = UUID("55555555-5555-4555-8555-555555555555")
FOREIGN_ID = UUID("66666666-6666-4666-8666-666666666666")
GROUP_A = UUID("22222222-2222-4222-8222-222222222222")
GROUP_B = UUID("33333333-3333-4333-8333-333333333333")
EXPENSE_ID = UUID("44444444-4444-4444-8444-444444444444")
AUTH_HEADERS = {"Authorization": "Bearer valid-token"}


def _valid_supabase_response() -> SimpleNamespace:
    return SimpleNamespace(user=SimpleNamespace(id=str(USER_ID), email="user@example.com"))


def _split(user_id: UUID = USER_ID, amount: float = 10.0) -> dict:
    return {"user_id": str(user_id), "amount": amount}


def _payload(
    group_id: UUID = GROUP_A,
    *,
    payer_id: UUID = USER_ID,
    splits: list[dict] | None = None,
    items: list[dict] | None = None,
) -> dict:
    payload = {
        "payer_id": str(payer_id),
        "group_id": str(group_id),
        "amount": 10.0,
        "description": "coffee",
        "category": "fd",
        "splits": splits if splits is not None else [_split()],
    }
    if items is not None:
        payload["items"] = items
    return payload


def _expense_read(group_id: UUID = GROUP_A) -> ExpenseRead:
    return ExpenseRead(
        id=EXPENSE_ID,
        payer_id=USER_ID,
        group_id=group_id,
        created_by=USER_ID,
        amount=10.0,
        description="coffee",
        category=ExpenseCategory.FD,
        created_at=datetime.datetime(2026, 1, 1),
        splits=[],
        items=[],
    )


class FakeResult:
    def __init__(self, *, scalar=None, scalars=None, rows=None):
        self._scalar = scalar
        self._scalars = scalars or []
        self._rows = rows or []

    def scalar_one_or_none(self):
        return self._scalar

    def scalars(self):
        return SimpleNamespace(all=lambda: self._scalars)

    def first(self):
        return self._rows[0] if self._rows else None


class FakeSession:
    """SQL-aware double: authorization SQL still executes; no DB guarantees."""

    def __init__(self, memberships, stored_expenses, context_sequence=None):
        self.memberships = memberships
        self.stored_expenses = stored_expenses
        self.context_sequence = context_sequence
        self.context_reads = 0
        self.query_log: list[str] = []
        self.params_log: list[dict] = []
        self.for_update_calls = 0

    async def execute(self, stmt, params=None):
        sql = str(stmt)
        bound = dict(params or stmt.compile().params)
        self.params_log.append(bound)

        if "pg_advisory_xact_lock" in sql:
            self.query_log.append("advisory_lock")
            return FakeResult(scalar=1)

        if "FOR UPDATE" in sql:
            self.for_update_calls += 1

        if "lock_group_id" in bound:
            self.query_log.append("lock_members")
            group_id = bound["lock_group_id"]
            return FakeResult(scalars=sorted(self.memberships.get(group_id, set())))

        if "actor_id" in bound and "check_group_id" in bound:
            self.query_log.append("member_check")
            actor, group = bound["actor_id"], bound["check_group_id"]
            scalar = actor if actor in self.memberships.get(group, set()) else None
            return FakeResult(scalar=scalar)

        if "expense_context_id" in bound:
            self.query_log.append("expense_context")
            if self.context_sequence is not None:
                index = min(self.context_reads, len(self.context_sequence) - 1)
                context = self.context_sequence[index]
            else:
                context = self.stored_expenses.get(bound["expense_context_id"])
            self.context_reads += 1
            if context is None:
                return FakeResult()
            row = (
                context.id,
                context.group_id,
                context.payer_id,
                context.amount,
                context.created_by,
            )
            return FakeResult(rows=[row])

        raise AssertionError(f"Unexpected SQL: {sql}")


def _session(
    member_groups=(),
    expense_group: UUID | None = None,
    *,
    expense_payer: UUID = USER_ID,
    created_by: UUID | None = USER_ID,
    amount: float = 10.0,
) -> FakeSession:
    memberships = {group: {USER_ID, MEMBER_ID} for group in member_groups}
    stored_expenses = (
        {
            EXPENSE_ID: SimpleNamespace(
                id=EXPENSE_ID,
                group_id=expense_group,
                payer_id=expense_payer,
                created_by=created_by,
                amount=amount,
            )
        }
        if expense_group is not None
        else {}
    )
    return FakeSession(memberships, stored_expenses)


def _context(
    group_id: UUID,
    *,
    created_by: UUID | None = USER_ID,
    payer_id: UUID = USER_ID,
) -> SimpleNamespace:
    return SimpleNamespace(
        id=EXPENSE_ID,
        group_id=group_id,
        payer_id=payer_id,
        amount=Decimal("10.00"),
        created_by=created_by,
    )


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
        "/api/expenses/", json=_payload()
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
        "/api/expenses/", json=_payload(), headers=AUTH_HEADERS
    )

    assert response.status_code == 401
    add_mock.assert_not_awaited()


def test_create_expense_allows_member(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    session = _session({GROUP_A})
    add_mock = AsyncMock(return_value=_expense_read())
    monkeypatch.setattr(expenses, "add_expense", add_mock)

    response = make_expenses_client(session).post(
        "/api/expenses/", json=_payload(), headers=AUTH_HEADERS
    )

    assert response.status_code == 200
    assert response.json()["group_id"] == str(GROUP_A)
    add_mock.assert_awaited_once()
    assert add_mock.await_args.args[1] == USER_ID
    assert session.query_log.index("advisory_lock") < session.query_log.index(
        "lock_members"
    )


def test_create_expense_rejects_non_member(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    add_mock = AsyncMock()
    monkeypatch.setattr(expenses, "add_expense", add_mock)

    response = make_expenses_client(_session()).post(
        "/api/expenses/", json=_payload(), headers=AUTH_HEADERS
    )

    assert response.status_code == 403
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


def test_create_expense_rejects_client_supplied_creator(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    add_mock = AsyncMock()
    monkeypatch.setattr(expenses, "add_expense", add_mock)

    response = make_expenses_client(_session({GROUP_A})).post(
        "/api/expenses/",
        json={**_payload(), "created_by": str(FOREIGN_ID)},
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 422
    add_mock.assert_not_awaited()


@pytest.mark.parametrize("bad_amount", [-1, 0, "NaN", "10.001"])
def test_create_expense_rejects_invalid_money(
    make_expenses_client, patch_supabase, monkeypatch, bad_amount
):
    patch_supabase(lambda token: _valid_supabase_response())
    add_mock = AsyncMock()
    monkeypatch.setattr(expenses, "add_expense", add_mock)

    response = make_expenses_client(_session({GROUP_A})).post(
        "/api/expenses/",
        json={**_payload(), "amount": bad_amount},
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 422
    add_mock.assert_not_awaited()


def test_create_expense_rejects_context_precision_amount(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    add_mock = AsyncMock()
    monkeypatch.setattr(expenses, "add_expense", add_mock)

    response = make_expenses_client(_session({GROUP_A})).post(
        "/api/expenses/",
        json={**_payload(), "amount": "1e26"},
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 422
    add_mock.assert_not_awaited()


def test_monetary_service_error_maps_to_422(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    add_mock = AsyncMock(side_effect=MonetaryValueError("cumulative overflow"))
    monkeypatch.setattr(expenses, "add_expense", add_mock)

    response = make_expenses_client(_session({GROUP_A})).post(
        "/api/expenses/", json=_payload(), headers=AUTH_HEADERS
    )

    assert response.status_code == 422
    assert response.json()["detail"] == "cumulative overflow"


def test_create_expense_rejects_negative_split(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    add_mock = AsyncMock()
    monkeypatch.setattr(expenses, "add_expense", add_mock)

    response = make_expenses_client(_session({GROUP_A})).post(
        "/api/expenses/",
        json=_payload(splits=[_split(USER_ID, -10.0)]),
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 422
    add_mock.assert_not_awaited()


def test_create_expense_rejects_foreign_payer(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    add_mock = AsyncMock()
    monkeypatch.setattr(expenses, "add_expense", add_mock)

    response = make_expenses_client(_session({GROUP_A})).post(
        "/api/expenses/",
        json=_payload(payer_id=FOREIGN_ID),
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 403
    add_mock.assert_not_awaited()


def test_create_expense_rejects_foreign_top_level_split(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    add_mock = AsyncMock()
    monkeypatch.setattr(expenses, "add_expense", add_mock)

    response = make_expenses_client(_session({GROUP_A})).post(
        "/api/expenses/",
        json=_payload(splits=[_split(FOREIGN_ID, 10.0)]),
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 403
    add_mock.assert_not_awaited()


def test_create_expense_rejects_foreign_item_split(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    add_mock = AsyncMock()
    monkeypatch.setattr(expenses, "add_expense", add_mock)

    response = make_expenses_client(_session({GROUP_A})).post(
        "/api/expenses/",
        json=_payload(
            items=[
                {
                    "name": "coffee",
                    "price": 10.0,
                    "splits": [_split(FOREIGN_ID, 10.0)],
                }
            ]
        ),
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 422
    add_mock.assert_not_awaited()


def test_validate_participants_directly_rejects_foreign_item_split():
    payload = SimpleNamespace(
        payer_id=USER_ID,
        splits=[SimpleNamespace(user_id=USER_ID, amount=10.0)],
        items=[
            SimpleNamespace(
                splits=[SimpleNamespace(user_id=FOREIGN_ID, amount=10.0)]
            )
        ],
    )

    with pytest.raises(HTTPException) as exc_info:
        validate_participants(payload, {USER_ID, MEMBER_ID})

    assert exc_info.value.status_code == 403


def test_create_expense_allows_payer_different_and_not_in_splits(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    add_mock = AsyncMock(return_value=_expense_read())
    monkeypatch.setattr(expenses, "add_expense", add_mock)

    response = make_expenses_client(_session({GROUP_A})).post(
        "/api/expenses/",
        json=_payload(payer_id=MEMBER_ID, splits=[_split(USER_ID, 10.0)]),
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 200
    add_mock.assert_awaited_once()


def test_read_expense_allows_member_without_write_locks(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    session = _session({GROUP_A}, GROUP_A)
    get_mock = AsyncMock(return_value=_expense_read(GROUP_A))
    monkeypatch.setattr(expenses, "get_expense", get_mock)

    response = make_expenses_client(session).get(
        f"/api/expenses/{EXPENSE_ID}", headers=AUTH_HEADERS
    )

    assert response.status_code == 200
    assert response.json()["id"] == str(EXPENSE_ID)
    assert get_mock.await_count == 1
    assert session.for_update_calls == 0
    assert "advisory_lock" not in session.query_log


def test_read_expense_not_found(make_expenses_client, patch_supabase, monkeypatch):
    patch_supabase(lambda token: _valid_supabase_response())
    get_mock = AsyncMock()
    monkeypatch.setattr(expenses, "get_expense", get_mock)

    response = make_expenses_client(_session({GROUP_A})).get(
        f"/api/expenses/{EXPENSE_ID}", headers=AUTH_HEADERS
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Expense not found"
    get_mock.assert_not_awaited()


def test_read_foreign_group_expense_returns_generic_404(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    get_mock = AsyncMock()
    monkeypatch.setattr(expenses, "get_expense", get_mock)

    response = make_expenses_client(_session({GROUP_A}, GROUP_B)).get(
        f"/api/expenses/{EXPENSE_ID}", headers=AUTH_HEADERS
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Expense not found"
    get_mock.assert_not_awaited()


@pytest.mark.parametrize("method", ["put", "delete"])
def test_mutation_on_nonexistent_expense_returns_404(
    make_expenses_client, patch_supabase, monkeypatch, method
):
    patch_supabase(lambda token: _valid_supabase_response())
    update_mock = AsyncMock()
    delete_mock = AsyncMock()
    monkeypatch.setattr(expenses, "update_expense", update_mock)
    monkeypatch.setattr(expenses, "delete_expense", delete_mock)

    client = make_expenses_client(_session({GROUP_A}))
    kwargs = {"json": _payload()} if method == "put" else {}
    response = getattr(client, method)(
        f"/api/expenses/{EXPENSE_ID}", headers=AUTH_HEADERS, **kwargs
    )

    assert response.status_code == 404
    update_mock.assert_not_awaited()
    delete_mock.assert_not_awaited()


@pytest.mark.parametrize("method", ["put", "delete"])
def test_mutation_foreign_group_expense_returns_generic_404(
    make_expenses_client, patch_supabase, monkeypatch, method
):
    patch_supabase(lambda token: _valid_supabase_response())
    update_mock = AsyncMock()
    delete_mock = AsyncMock()
    monkeypatch.setattr(expenses, "update_expense", update_mock)
    monkeypatch.setattr(expenses, "delete_expense", delete_mock)

    client = make_expenses_client(_session({GROUP_A}, GROUP_B))
    kwargs = {"json": _payload()} if method == "put" else {}
    response = getattr(client, method)(
        f"/api/expenses/{EXPENSE_ID}", headers=AUTH_HEADERS, **kwargs
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Expense not found"
    update_mock.assert_not_awaited()
    delete_mock.assert_not_awaited()


def test_update_lock_order_and_cross_group_attempt_rejected(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    session = _session({GROUP_A, GROUP_B}, GROUP_A)
    update_mock = AsyncMock()
    monkeypatch.setattr(expenses, "update_expense", update_mock)

    response = make_expenses_client(session).put(
        f"/api/expenses/{EXPENSE_ID}",
        json=_payload(GROUP_B),
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 403
    assert response.json()["detail"] == "Cross-group expense reassignment is not allowed"
    update_mock.assert_not_awaited()
    assert session.query_log.index("advisory_lock") < session.query_log.index(
        "lock_members"
    )


@pytest.mark.parametrize("method", ["put", "delete"])
@pytest.mark.parametrize("creator", [MEMBER_ID, None], ids=["non-owner", "legacy-null"])
def test_non_creator_mutations_are_forbidden(
    make_expenses_client, patch_supabase, monkeypatch, method, creator
):
    patch_supabase(lambda token: _valid_supabase_response())
    update_mock = AsyncMock()
    delete_mock = AsyncMock()
    monkeypatch.setattr(expenses, "update_expense", update_mock)
    monkeypatch.setattr(expenses, "delete_expense", delete_mock)

    client = make_expenses_client(
        _session({GROUP_A}, GROUP_A, created_by=creator)
    )
    kwargs = {"json": _payload()} if method == "put" else {}
    response = getattr(client, method)(
        f"/api/expenses/{EXPENSE_ID}", headers=AUTH_HEADERS, **kwargs
    )

    assert response.status_code == 403
    assert response.json()["detail"] == "Only the expense creator may modify this expense"
    update_mock.assert_not_awaited()
    delete_mock.assert_not_awaited()


def test_update_owner_calls_accounting_service(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    session = _session({GROUP_A}, GROUP_A)
    update_mock = AsyncMock(return_value=_expense_read())
    monkeypatch.setattr(expenses, "update_expense", update_mock)

    response = make_expenses_client(session).put(
        f"/api/expenses/{EXPENSE_ID}", json=_payload(), headers=AUTH_HEADERS
    )

    assert response.status_code == 200
    update_mock.assert_awaited_once()
    assert update_mock.await_args.args[0] == EXPENSE_ID
    assert session.query_log.index("advisory_lock") < session.query_log.index(
        "lock_members"
    )


def test_mutation_reloads_expense_context_after_lock_and_rejects_stale_group(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    session = _session({GROUP_A, GROUP_B}, GROUP_A)
    session.context_sequence = [
        _context(GROUP_A),
        _context(GROUP_B),
    ]
    update_mock = AsyncMock(return_value=_expense_read())
    delete_mock = AsyncMock(return_value=True)
    monkeypatch.setattr(expenses, "update_expense", update_mock)
    monkeypatch.setattr(expenses, "delete_expense", delete_mock)

    response = make_expenses_client(session).put(
        f"/api/expenses/{EXPENSE_ID}", json=_payload(), headers=AUTH_HEADERS
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Expense not found"
    assert session.context_reads == 2
    update_mock.assert_not_awaited()
    delete_mock.assert_not_awaited()


def test_mutation_authorizes_creator_from_fresh_context(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    session = _session({GROUP_A}, GROUP_A)
    session.context_sequence = [
        _context(GROUP_A, created_by=USER_ID),
        _context(GROUP_A, created_by=MEMBER_ID),
    ]
    update_mock = AsyncMock(return_value=_expense_read())
    monkeypatch.setattr(expenses, "update_expense", update_mock)

    response = make_expenses_client(session).put(
        f"/api/expenses/{EXPENSE_ID}", json=_payload(), headers=AUTH_HEADERS
    )

    assert response.status_code == 403
    assert response.json()["detail"] == "Only the expense creator may modify this expense"
    assert session.context_reads == 2
    update_mock.assert_not_awaited()


@pytest.mark.parametrize(
    "payload",
    [
        _payload(payer_id=FOREIGN_ID),
        _payload(splits=[_split(FOREIGN_ID, 10.0)]),
        _payload(
            splits=[_split(FOREIGN_ID, 10.0)],
            items=[
                {
                    "name": "coffee",
                    "price": 10.0,
                    "splits": [_split(FOREIGN_ID, 10.0)],
                }
            ],
        ),
    ],
    ids=["foreign-payer", "foreign-top-level-split", "foreign-item-split"],
)
def test_update_rejects_foreign_participants_before_mutation(
    make_expenses_client, patch_supabase, monkeypatch, payload
):
    patch_supabase(lambda token: _valid_supabase_response())
    update_mock = AsyncMock()
    monkeypatch.setattr(expenses, "update_expense", update_mock)

    response = make_expenses_client(_session({GROUP_A}, GROUP_A)).put(
        f"/api/expenses/{EXPENSE_ID}", json=payload, headers=AUTH_HEADERS
    )

    assert response.status_code == 403
    assert response.json()["detail"] == "Expense participant is not a member of this group"
    update_mock.assert_not_awaited()


def test_delete_owner_calls_accounting_service(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    delete_mock = AsyncMock(return_value=True)
    monkeypatch.setattr(expenses, "delete_expense", delete_mock)

    response = make_expenses_client(_session({GROUP_A}, GROUP_A)).delete(
        f"/api/expenses/{EXPENSE_ID}", headers=AUTH_HEADERS
    )

    assert response.status_code == 204
    delete_mock.assert_awaited_once()
    assert delete_mock.await_args.args[0] == EXPENSE_ID


def test_paid_debt_conflict_returns_409(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    update_mock = AsyncMock(
        side_effect=DebtRefreshConflict(GROUP_A, [(MEMBER_ID, USER_ID)])
    )
    monkeypatch.setattr(expenses, "update_expense", update_mock)

    response = make_expenses_client(_session({GROUP_A}, GROUP_A)).put(
        f"/api/expenses/{EXPENSE_ID}", json=_payload(), headers=AUTH_HEADERS
    )

    assert response.status_code == 409
    assert "paid debt rows" in response.json()["detail"]


def test_debt_balance_invariant_returns_409(
    make_expenses_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    update_mock = AsyncMock(
        side_effect=DebtBalanceInvariantError("group balances do not sum to zero")
    )
    monkeypatch.setattr(expenses, "update_expense", update_mock)

    response = make_expenses_client(_session({GROUP_A}, GROUP_A)).put(
        f"/api/expenses/{EXPENSE_ID}", json=_payload(), headers=AUTH_HEADERS
    )

    assert response.status_code == 409
    assert "sum to zero" in response.json()["detail"]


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
