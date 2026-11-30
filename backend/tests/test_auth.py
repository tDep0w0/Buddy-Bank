import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from uuid import UUID

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from supabase import AuthApiError, AuthRetryableError

from app.api import expenses, receipts, users
from app.api.deps import AuthenticatedUser, get_current_user
from app.main import app as main_app

VALID_USER_ID = UUID("11111111-1111-4111-8111-111111111111")
VALID_GROUP_ID = UUID("22222222-2222-4222-8222-222222222222")
AUTH_HEADERS = {"Authorization": "Bearer valid-token"}
RECEIPT_PATH = (
    "22222222-2222-4222-8222-222222222222/"
    "99999999-9999-4999-8999-999999999999.jpg"
)
SIGNED_RECEIPT_URL = (
    "http://127.0.0.1:54321/storage/v1/object/sign/receipts/"
    "22222222-2222-4222-8222-222222222222/"
    "99999999-9999-4999-8999-999999999999.jpg?token=test"
)


def _valid_supabase_response() -> SimpleNamespace:
    return SimpleNamespace(
        user=SimpleNamespace(id=str(VALID_USER_ID), email="user@example.com")
    )


@pytest.fixture
def auth_client() -> TestClient:
    app = FastAPI()

    @app.get("/protected")
    async def protected(current_user: AuthenticatedUser = Depends(get_current_user)):
        return {"id": str(current_user.id), "email": current_user.email}

    return TestClient(app)


def test_missing_authorization(auth_client, patch_supabase):
    patch_supabase(
        lambda token: pytest.fail("Supabase must not be called without credentials")
    )

    response = auth_client.get("/protected")

    assert response.status_code == 401
    assert response.json()["detail"] == "Missing authorization credentials"
    assert response.headers["www-authenticate"] == 'Bearer error="invalid_request"'


@pytest.mark.parametrize(
    "authorization",
    ["Token abc", "Bearer", "Bearer first second"],
)
def test_malformed_authorization(auth_client, patch_supabase, authorization):
    patch_supabase(
        lambda token: pytest.fail("Supabase must not be called for malformed headers")
    )

    response = auth_client.get(
        "/protected", headers={"Authorization": authorization}
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Malformed authorization credentials"
    assert response.headers["www-authenticate"] == 'Bearer error="invalid_request"'


def test_invalid_token(auth_client, patch_supabase):
    def get_user(token):
        assert token == "bad-token"
        raise AuthApiError("Invalid JWT", 401, "invalid_jwt")

    patch_supabase(get_user)

    response = auth_client.get(
        "/protected", headers={"Authorization": "Bearer bad-token"}
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid or expired credentials"
    assert response.headers["www-authenticate"] == 'Bearer error="invalid_token"'


def test_expired_token(auth_client, patch_supabase):
    def get_user(token):
        assert token == "expired-token"
        raise AuthApiError("JWT expired", 401, None)

    patch_supabase(get_user)

    response = auth_client.get(
        "/protected", headers={"Authorization": "Bearer expired-token"}
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid or expired credentials"
    assert response.headers["www-authenticate"] == 'Bearer error="invalid_token"'


def test_valid_token(auth_client, patch_supabase):
    calls = []

    def get_user(token):
        calls.append(token)
        return _valid_supabase_response()

    patch_supabase(get_user)

    response = auth_client.get("/protected", headers=AUTH_HEADERS)

    assert response.status_code == 200
    assert response.json() == {
        "id": str(VALID_USER_ID),
        "email": "user@example.com",
    }
    assert calls == ["valid-token"]


@pytest.mark.parametrize("response_value", [None, SimpleNamespace(user=None)])
def test_supabase_returns_no_user(auth_client, patch_supabase, response_value):
    patch_supabase(lambda token: response_value)

    response = auth_client.get("/protected", headers=AUTH_HEADERS)

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid or expired credentials"
    assert response.headers["www-authenticate"] == 'Bearer error="invalid_token"'


@pytest.mark.parametrize(
    "error",
    [
        AuthRetryableError("upstream unavailable", 503),
        TimeoutError("network timeout"),
        AuthApiError("internal error", 500, None),
    ],
)
def test_supabase_service_failure_is_not_invalid_credentials(
    auth_client, patch_supabase, error
):
    def get_user(token):
        raise error

    patch_supabase(get_user)

    response = auth_client.get("/protected", headers=AUTH_HEADERS)

    assert response.status_code == 503
    assert response.json()["detail"] == "Authentication service unavailable"
    assert "www-authenticate" not in response.headers


def test_unauthenticated_receipt_request_rejected_before_signing(
    receipts_client, monkeypatch
):
    ai_mock = Mock(return_value=[{"item": "coffee", "price": 5.0}])
    signer_mock = Mock(return_value=SIGNED_RECEIPT_URL)
    member_mock = AsyncMock(return_value=True)
    monkeypatch.setattr(receipts, "analyze_receipt", ai_mock)
    monkeypatch.setattr(receipts, "create_receipt_signed_url", signer_mock)
    monkeypatch.setattr(receipts, "is_group_member", member_mock)

    response = receipts_client.post(
        f"/api/receipts/?group_id={VALID_GROUP_ID}&path={RECEIPT_PATH}"
    )

    assert response.status_code == 401
    member_mock.assert_not_awaited()
    signer_mock.assert_not_called()
    ai_mock.assert_not_called()


def test_archived_receipt_draft_rejected_before_signing(receipts_client, patch_supabase, monkeypatch):
    from fastapi import HTTPException

    patch_supabase(lambda token: _valid_supabase_response())
    monkeypatch.setattr(receipts, "is_group_member", AsyncMock(return_value=True))
    monkeypatch.setattr(receipts, "is_receipt_attached", AsyncMock(return_value=False))
    monkeypatch.setattr(receipts, "require_group_open", AsyncMock(side_effect=HTTPException(409, "Archived")))
    signer = Mock()
    monkeypatch.setattr(receipts, "create_receipt_signed_url", signer)
    suffix = f"group_id={VALID_GROUP_ID}&path={RECEIPT_PATH}"
    assert receipts_client.get(f"/api/receipts/signed-url?{suffix}&draft=true", headers=AUTH_HEADERS).status_code == 409
    assert receipts_client.post(f"/api/receipts/?{suffix}&include_date=true", headers=AUTH_HEADERS).status_code == 409
    signer.assert_not_called()


def test_authenticated_receipt_request_reaches_ai(
    receipts_client, patch_supabase, monkeypatch
):
    calls = []

    def get_user(token):
        calls.append(token)
        return _valid_supabase_response()

    patch_supabase(get_user)
    monkeypatch.setattr(receipts, "is_group_member", AsyncMock(return_value=True))
    signer_mock = Mock(return_value=SIGNED_RECEIPT_URL)
    monkeypatch.setattr(receipts, "create_receipt_signed_url", signer_mock)
    ai_mock = Mock(return_value=[{"item": "coffee", "price": 5.0}])
    monkeypatch.setattr(receipts, "analyze_receipt", ai_mock)

    response = receipts_client.post(
        f"/api/receipts/?group_id={VALID_GROUP_ID}&path={RECEIPT_PATH}",
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 200
    assert response.json() == [{"item": "coffee", "price": 5.0}]
    signer_mock.assert_called_once_with(
        RECEIPT_PATH,
        VALID_GROUP_ID,
        receipts.SIGNED_URL_TTL_SECONDS,
    )
    ai_mock.assert_called_once_with(SIGNED_RECEIPT_URL)
    assert calls == ["valid-token"]


def test_receipt_signed_url_is_fresh_after_authorization(
    receipts_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    monkeypatch.setattr(receipts, "is_group_member", AsyncMock(return_value=True))
    monkeypatch.setattr(receipts, "is_receipt_attached", AsyncMock(return_value=True))
    signer_mock = Mock(return_value=SIGNED_RECEIPT_URL)
    monkeypatch.setattr(receipts, "create_receipt_signed_url", signer_mock)

    response = receipts_client.get(
        f"/api/receipts/signed-url?group_id={VALID_GROUP_ID}&path={RECEIPT_PATH}",
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 200
    assert response.json() == {
        "signedUrl": SIGNED_RECEIPT_URL,
        "expiresIn": receipts.SIGNED_URL_TTL_SECONDS,
    }
    signer_mock.assert_called_once_with(
        RECEIPT_PATH, VALID_GROUP_ID, receipts.SIGNED_URL_TTL_SECONDS
    )


def test_non_owner_member_can_view_attached_receipt(
    receipts_client, patch_supabase, monkeypatch
):
    """Attached receipts are group-readable, not uploader-only."""

    patch_supabase(lambda token: _valid_supabase_response())
    monkeypatch.setattr(receipts, "is_group_member", AsyncMock(return_value=True))
    monkeypatch.setattr(receipts, "is_receipt_attached", AsyncMock(return_value=True))
    signer_mock = Mock(return_value=SIGNED_RECEIPT_URL)
    monkeypatch.setattr(receipts, "create_receipt_signed_url", signer_mock)

    response = receipts_client.get(
        f"/api/receipts/signed-url?group_id={VALID_GROUP_ID}&path={RECEIPT_PATH}",
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 200
    assert signer_mock.call_args.args[3:] == ()


def test_signed_url_rejects_unbound_receipt(
    receipts_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    monkeypatch.setattr(receipts, "is_group_member", AsyncMock(return_value=True))
    monkeypatch.setattr(receipts, "is_receipt_attached", AsyncMock(return_value=False))
    signer_mock = Mock(return_value=SIGNED_RECEIPT_URL)
    monkeypatch.setattr(receipts, "create_receipt_signed_url", signer_mock)

    response = receipts_client.get(
        f"/api/receipts/signed-url?group_id={VALID_GROUP_ID}&path={RECEIPT_PATH}",
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 404
    signer_mock.assert_not_called()


def test_draft_signed_url_requires_the_authenticated_object_owner(
    receipts_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    monkeypatch.setattr(receipts, "is_group_member", AsyncMock(return_value=True))
    monkeypatch.setattr(receipts, "is_receipt_attached", AsyncMock(return_value=False))
    signer = Mock(return_value=SIGNED_RECEIPT_URL)
    monkeypatch.setattr(receipts, "create_receipt_signed_url", signer)
    url = f"/api/receipts/signed-url?group_id={VALID_GROUP_ID}&path={RECEIPT_PATH}&draft=true"

    assert receipts_client.get(url, headers=AUTH_HEADERS).status_code == 200
    signer.assert_called_once_with(RECEIPT_PATH, VALID_GROUP_ID, receipts.SIGNED_URL_TTL_SECONDS)
    monkeypatch.setattr(receipts, "require_receipt_owner", AsyncMock(side_effect=receipts.HTTPException(403, "Another owner")))
    assert receipts_client.get(url, headers=AUTH_HEADERS).status_code == 403
    assert signer.call_count == 1


def test_receipt_request_rejects_non_member(
    receipts_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    monkeypatch.setattr(receipts, "is_group_member", AsyncMock(return_value=False))
    signer_mock = Mock(return_value=SIGNED_RECEIPT_URL)
    monkeypatch.setattr(receipts, "create_receipt_signed_url", signer_mock)

    response = receipts_client.post(
        f"/api/receipts/?group_id={VALID_GROUP_ID}&path={RECEIPT_PATH}",
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 403
    signer_mock.assert_not_called()


@pytest.mark.parametrize(
    "path",
    ["http://example.com/receipt.jpg", "../../other/file.jpg", "/absolute.jpg"],
)
def test_receipt_request_rejects_untrusted_paths(
    receipts_client, patch_supabase, monkeypatch, path
):
    patch_supabase(lambda token: _valid_supabase_response())
    monkeypatch.setattr(receipts, "is_group_member", AsyncMock(return_value=True))
    signer_mock = Mock(return_value=SIGNED_RECEIPT_URL)
    monkeypatch.setattr(receipts, "create_receipt_signed_url", signer_mock)

    response = receipts_client.post(
        f"/api/receipts/?group_id={VALID_GROUP_ID}&path={path}",
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 422
    signer_mock.assert_not_called()


def test_receipt_request_rejects_another_group_path(
    receipts_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    monkeypatch.setattr(receipts, "is_group_member", AsyncMock(return_value=True))
    signer_mock = Mock(return_value=SIGNED_RECEIPT_URL)
    monkeypatch.setattr(receipts, "create_receipt_signed_url", signer_mock)
    other_path = (
        "33333333-3333-4333-8333-333333333333/"
        "99999999-9999-4999-8999-999999999999.jpg"
    )

    response = receipts_client.post(
        f"/api/receipts/?group_id={VALID_GROUP_ID}&path={other_path}",
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 403
    signer_mock.assert_not_called()


def test_signed_url_request_rejects_another_group_path(
    receipts_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    monkeypatch.setattr(receipts, "is_group_member", AsyncMock(return_value=True))
    signer_mock = Mock(return_value=SIGNED_RECEIPT_URL)
    monkeypatch.setattr(receipts, "create_receipt_signed_url", signer_mock)
    other_path = (
        "33333333-3333-4333-8333-333333333333/"
        "99999999-9999-4999-8999-999999999999.jpg"
    )

    response = receipts_client.get(
        f"/api/receipts/signed-url?group_id={VALID_GROUP_ID}&path={other_path}",
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 403
    signer_mock.assert_not_called()


def test_unauthenticated_user_search_rejected(main_client, monkeypatch):
    search_mock = AsyncMock(return_value=[])
    monkeypatch.setattr(users, "search_user", search_mock)

    response = main_client.post("/api/users/?q=alice")

    assert response.status_code == 401
    search_mock.assert_not_awaited()


def test_authenticated_user_search_preserves_contract(
    main_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    expected = [
        {
            "id": str(UUID("33333333-3333-4333-8333-333333333333")),
            "realname": "Alice",
            "username": "alice",
            "image_url": None,
            "status": "normal",
        }
    ]
    search_mock = AsyncMock(return_value=expected)
    monkeypatch.setattr(users, "search_user", search_mock)

    response = main_client.post("/api/users/?q=alice", headers=AUTH_HEADERS)

    assert response.status_code == 200
    assert response.json() == expected
    search_mock.assert_awaited_once_with(user_id=str(VALID_USER_ID), q="alice")


def test_only_one_post_users_route_exists():
    routes = [
        route
        for route in main_app.routes
        if getattr(route, "path", None) == "/api/users/"
        and "POST" in getattr(route, "methods", set())
    ]

    assert len(routes) == 1


def test_receipt_ai_call_runs_outside_event_loop(
    receipts_client, patch_supabase, monkeypatch
):
    patch_supabase(lambda token: _valid_supabase_response())
    monkeypatch.setattr(receipts, "is_group_member", AsyncMock(return_value=True))
    monkeypatch.setattr(
        receipts, "create_receipt_signed_url", Mock(return_value=SIGNED_RECEIPT_URL)
    )
    observed = {}

    def fake_analyze(image_url):
        try:
            asyncio.get_running_loop()
            observed["inside_event_loop"] = True
        except RuntimeError:
            observed["inside_event_loop"] = False
        return [{"item": "coffee", "price": 5.0}]

    monkeypatch.setattr(receipts, "analyze_receipt", fake_analyze)

    response = receipts_client.post(
        f"/api/receipts/?group_id={VALID_GROUP_ID}&path={RECEIPT_PATH}",
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 200
    assert observed == {"inside_event_loop": False}


def test_openapi_advertises_bearer_security():
    schema = main_app.openapi()

    scheme = schema["components"]["securitySchemes"]["BearerAuth"]
    assert scheme["type"] == "http"
    assert scheme["scheme"] == "bearer"

    for path in ("/api/receipts/", "/api/users/"):
        assert schema["paths"][path]["post"]["security"] == [{"BearerAuth": []}]
    assert schema["paths"]["/api/receipts/signed-url"]["get"]["security"] == [
        {"BearerAuth": []}
    ]


EXPENSE_PAYLOAD = {
    "payer_id": str(VALID_USER_ID),
    "group_id": str(VALID_GROUP_ID),
    "amount": 10.0,
    "description": "coffee",
    "category": "fd",
    "splits": [{"user_id": str(VALID_USER_ID), "amount": 10.0}],
}


@pytest.mark.parametrize(
    ("method", "path", "kwargs"),
    [
        ("post", "/api/expenses/", {"json": EXPENSE_PAYLOAD}),
        ("get", f"/api/expenses/{VALID_GROUP_ID}", {}),
        ("put", f"/api/expenses/{VALID_GROUP_ID}", {"json": EXPENSE_PAYLOAD}),
        ("delete", f"/api/expenses/{VALID_GROUP_ID}", {}),
    ],
)
def test_expense_routes_require_auth(expenses_client, method, path, kwargs):
    response = getattr(expenses_client, method)(path, **kwargs)

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == 'Bearer error="invalid_request"'


def test_expenses_router_is_mounted_in_main_app():
    paths = [getattr(route, "path", "") for route in main_app.routes]

    assert any(path.startswith("/api/expenses") for path in paths)


def _patch_structured_receipt_dependencies(monkeypatch, patch_supabase, analyzer):
    import requests

    patch_supabase(lambda token: _valid_supabase_response())
    monkeypatch.setattr(receipts, "is_group_member", AsyncMock(return_value=True))
    monkeypatch.setattr(receipts, "require_group_open", AsyncMock())
    monkeypatch.setattr(receipts, "create_receipt_signed_url", Mock(return_value=SIGNED_RECEIPT_URL))
    monkeypatch.setattr(receipts, "analyze_receipt_v1", analyzer)
    return f"/api/receipts/?group_id={VALID_GROUP_ID}&path={RECEIPT_PATH}&version=1"


def test_structured_receipt_endpoint_uses_versioned_analyzer(receipts_client, patch_supabase, monkeypatch):
    from app.schemas.receipt import ReceiptExtraction

    suggestion = ReceiptExtraction.model_validate({
        "version": 1, "merchant": "Cafe", "location": None, "occurred_on": "2025-02-03",
        "date_status": "known", "currency": "USD",
        "items": [{"name": "Coffee", "quantity": 1, "unit_price": "3.00", "line_total": "3.00", "discount": None}],
        "subtotal": "3.00", "tax": "0.00", "tip": "0.00", "fees": None, "discount": None,
        "grand_total": "3.00", "warnings": [],
    })
    analyzer = Mock(return_value=suggestion)
    url = _patch_structured_receipt_dependencies(monkeypatch, patch_supabase, analyzer)
    response = receipts_client.post(url, headers=AUTH_HEADERS)
    assert response.status_code == 200
    assert response.json()["version"] == 1
    analyzer.assert_called_once_with(SIGNED_RECEIPT_URL)


@pytest.mark.parametrize("failure,status", [("timeout", 504), ("malformed", 502)])
def test_structured_receipt_failures_are_actionable(receipts_client, patch_supabase, monkeypatch, failure, status):
    import requests

    def fail(url):
        if failure == "timeout":
            raise requests.Timeout("slow provider")
        raise ValueError("unexpected provider response")

    url = _patch_structured_receipt_dependencies(monkeypatch, patch_supabase, fail)
    response = receipts_client.post(url, headers=AUTH_HEADERS)
    assert response.status_code == status
    assert "manually" in response.json()["detail"]
