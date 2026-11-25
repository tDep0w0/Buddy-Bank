from __future__ import annotations

import logging
import uuid
from typing import Any

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict
from starlette.concurrency import run_in_threadpool
from supabase import AuthApiError, AuthError, AuthRetryableError, AuthUnknownError

from app.core.config import supabase

logger = logging.getLogger(__name__)

_INVALID_REQUEST_CHALLENGE = 'Bearer error="invalid_request"'
_INVALID_TOKEN_CHALLENGE = 'Bearer error="invalid_token"'
_INVALID_CREDENTIAL_CODES = frozenset(
    {"bad_jwt", "invalid_jwt", "invalid_credentials", "otp_expired"}
)

# auto_error=False keeps 401 shape/details under our control while still
# advertising a standard HTTP Bearer scheme in the generated OpenAPI schema.
bearer_scheme = HTTPBearer(auto_error=False, scheme_name="BearerAuth")


class AuthenticatedUser(BaseModel):
    """Verified identity derived only from Supabase-validated credentials."""

    model_config = ConfigDict(frozen=True)

    id: uuid.UUID
    email: str | None = None


def _unauthorized(detail: str, challenge: str) -> HTTPException:
    return HTTPException(
        status_code=401,
        detail=detail,
        headers={"WWW-Authenticate": challenge},
    )


def _service_unavailable() -> HTTPException:
    return HTTPException(
        status_code=503,
        detail="Authentication service unavailable",
    )


def _extract_bearer_token(
    authorization: str | None,
    credentials: HTTPAuthorizationCredentials | None,
) -> str:
    if not authorization:
        raise _unauthorized(
            "Missing authorization credentials", _INVALID_REQUEST_CHALLENGE
        )

    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized(
            "Malformed authorization credentials", _INVALID_REQUEST_CHALLENGE
        )

    token = credentials.credentials
    if not token or any(char.isspace() for char in token):
        raise _unauthorized(
            "Malformed authorization credentials", _INVALID_REQUEST_CHALLENGE
        )

    return token


def _is_invalid_credentials_error(exc: AuthError) -> bool:
    status = getattr(exc, "status", None)
    code = getattr(exc, "code", None)

    if isinstance(exc, AuthApiError):
        return isinstance(status, int) and 400 <= status < 500

    if code in _INVALID_CREDENTIAL_CODES:
        return True

    return isinstance(status, int) and 400 <= status < 500


def _to_authenticated_user(response: Any) -> AuthenticatedUser:
    user = getattr(response, "user", None)
    if user is None and isinstance(response, dict):
        user = response.get("user")

    if user is None:
        raise _unauthorized("Invalid or expired credentials", _INVALID_TOKEN_CHALLENGE)

    raw_id = getattr(user, "id", None)
    if raw_id is None and isinstance(user, dict):
        raw_id = user.get("id")

    try:
        user_id = uuid.UUID(str(raw_id))
    except (ValueError, TypeError, AttributeError):
        raise _unauthorized(
            "Invalid or expired credentials", _INVALID_TOKEN_CHALLENGE
        ) from None

    raw_email = getattr(user, "email", None)
    if raw_email is None and isinstance(user, dict):
        raw_email = user.get("email")

    return AuthenticatedUser(
        id=user_id,
        email=str(raw_email) if raw_email is not None else None,
    )


async def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> AuthenticatedUser:
    token = _extract_bearer_token(
        request.headers.get("Authorization"), credentials
    )

    try:
        response = await run_in_threadpool(supabase.auth.get_user, token)
    except (AuthRetryableError, AuthUnknownError) as exc:
        logger.warning("Supabase auth service failure: %s", type(exc).__name__)
        raise _service_unavailable() from None
    except AuthError as exc:
        if _is_invalid_credentials_error(exc):
            raise _unauthorized(
                "Invalid or expired credentials", _INVALID_TOKEN_CHALLENGE
            ) from None
        logger.warning("Supabase auth service failure: %s", type(exc).__name__)
        raise _service_unavailable() from None
    except Exception as exc:
        logger.error("Unexpected Supabase auth failure: %s", type(exc).__name__)
        raise _service_unavailable() from None

    return _to_authenticated_user(response)
