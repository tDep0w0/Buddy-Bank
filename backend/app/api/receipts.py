from __future__ import annotations

import uuid
import requests

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.api.deps import AuthenticatedUser, get_current_user
from app.api.expense_guards import require_group_open
from app.db.deps import get_db
from app.db.models import Expense, UserGroup
from app.services.ai_service import analyze_receipt, analyze_receipt_v1
from app.services.receipt_storage import create_receipt_signed_url, require_receipt_owner, validate_receipt_path

router = APIRouter(tags=["receipts"])

SIGNED_URL_TTL_SECONDS = 300


async def is_group_member(
    db: AsyncSession, user_id: uuid.UUID, group_id: uuid.UUID
) -> bool:
    result = await db.execute(
        select(UserGroup.user_id).where(
            UserGroup.group_id == group_id, UserGroup.user_id == user_id, UserGroup.active
        )
    )
    return result.scalar_one_or_none() is not None


async def is_receipt_attached(
    db: AsyncSession, group_id: uuid.UUID, path: str
) -> bool:
    """True when the exact object path is referenced by a group expense."""

    result = await db.execute(
        select(Expense.id).where(
            Expense.group_id == group_id, Expense.receipt_image_url == path
        ).limit(1)
    )
    return result.scalar_one_or_none() is not None


async def _authorize(
    db: AsyncSession, actor: AuthenticatedUser, group_id: uuid.UUID, path: str
) -> str:
    if not await is_group_member(db, actor.id, group_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this group.",
        )
    return validate_receipt_path(path, group_id)


@router.get("/signed-url")
async def get_receipt_signed_url(
    group_id: uuid.UUID,
    path: str,
    draft: bool = False,
    _current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Issue a fresh signed URL for an attached or caller-owned draft receipt.

    Any current group member may view a receipt that is already attached to a
    group expense. The path must be referenced by an expense in that group;
    unbound objects require explicit draft mode and verified object ownership.
    """

    validated_path = await _authorize(db, _current_user, group_id, path)
    attached = await is_receipt_attached(db, group_id, validated_path)
    if not attached and not draft:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Receipt is not attached to an expense in this group.",
        )
    if not attached:
        await require_group_open(db, group_id)
        await require_receipt_owner(db, validated_path, _current_user.id)
    signed_url = await run_in_threadpool(
        create_receipt_signed_url,
        validated_path,
        group_id,
        SIGNED_URL_TTL_SECONDS,
    )
    return {"signedUrl": signed_url, "expiresIn": SIGNED_URL_TTL_SECONDS}


@router.post("/")
async def get_receipt_analysis(
    group_id: uuid.UUID,
    path: str,
    include_date: bool = False,
    version: int | None = None,
    _current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Analyze an unbound receipt uploaded by the caller.

    Ownership is required here because this is the scan/attach step, before any
    expense references the object.
    """

    if version is not None and version != 1:
        raise HTTPException(status_code=422, detail="Only receipt schema version 1 is supported.")
    validated_path = await _authorize(db, _current_user, group_id, path)
    await require_group_open(db, group_id)
    await require_receipt_owner(db, validated_path, _current_user.id)
    signed_url = await run_in_threadpool(
        create_receipt_signed_url,
        validated_path,
        group_id,
        SIGNED_URL_TTL_SECONDS,
    )
    if version is not None:
        try:
            return await run_in_threadpool(analyze_receipt_v1, signed_url)
        except requests.Timeout as exc:
            raise HTTPException(status_code=504, detail="Receipt analysis timed out. Try again or enter the items manually.") from exc
        except (requests.RequestException, ValueError, KeyError, IndexError, TypeError, RecursionError) as exc:
            raise HTTPException(status_code=502, detail="Receipt analysis could not return a valid result. Retry or enter the items manually.") from exc
    if include_date:
        return await run_in_threadpool(analyze_receipt, signed_url, include_date=True)
    return await run_in_threadpool(analyze_receipt, signed_url)
