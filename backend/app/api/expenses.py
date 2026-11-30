from datetime import date
from typing import Literal

from fastapi import APIRouter, Body, Depends, Header, HTTPException, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.api.deps import AuthenticatedUser, get_current_user
from app.api.expense_guards import (
    require_create_membership,
    require_expense_owner,
    require_group_open,
    require_read_context,
    require_write_context,
    is_group_member,
    validate_participants,
)
from app.db.deps import get_db
from app.db.models import ExpenseCategory
from app.schemas.expense import ExpenseCreate, ExpenseRead
from app.schemas.refund import RefundCreate, RefundRead
from app.services.accounting import ExpenseValidationError
from app.services.debt import DebtBalanceInvariantError
from app.services.money import MonetaryValueError
from app.services.expense_requests import ExpenseRequestConflict, load_replay, payload_hash, save_replay
from app.services.receipt_storage import require_receipt_owner, validate_receipt_object, validate_receipt_path
from app.services.refund import fingerprint, read_refunds, record_refund, replay_refund
from app.services.expense import (
    add_expense,
    delete_expense,
    get_expense,
    list_expenses,
    update_expense,
)

import uuid

router = APIRouter(tags=["expenses"])


def _not_found() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND, detail="Expense not found"
    )


def _invalid_request(exc: ExpenseValidationError) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
    )


def _monetary_error(exc: MonetaryValueError) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
    )


def _debt_conflict(exc: DebtBalanceInvariantError) -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))


async def _validate_attachment(db: AsyncSession, path: str | None, group_id: uuid.UUID, actor_id: uuid.UUID) -> None:
    if path is not None:
        path = validate_receipt_path(path, group_id)
        await require_receipt_owner(db, path, actor_id)
        await run_in_threadpool(validate_receipt_object, path, None)


@router.post("/", response_model=ExpenseRead)
async def create_expense(
    current_user: AuthenticatedUser = Depends(get_current_user),
    expense: ExpenseCreate = Body(...),
    db: AsyncSession = Depends(get_db, scope="function"),
    idempotency_key: uuid.UUID | None = Header(None),
):
    member_ids = await require_create_membership(
        db, current_user.id, expense.group_id
    )
    try:
        digest = payload_hash(expense) if idempotency_key is not None else None
        if idempotency_key is not None and digest is not None:
            replay = await load_replay(db, current_user.id, idempotency_key, digest)
            if replay is not None:
                return replay
        await require_group_open(db, expense.group_id)
        validate_participants(expense, member_ids)
        await _validate_attachment(db, expense.receipt_image_url, expense.group_id, current_user.id)
        result = await add_expense(expense, current_user.id, db)
        if idempotency_key is not None and digest is not None:
            await save_replay(db, current_user.id, idempotency_key, digest, result)
        return result
    except ExpenseRequestConflict as exc:
        raise HTTPException(status_code=409, detail="This submission key was already used for a different expense request.") from exc
    except ExpenseValidationError as exc:
        raise _invalid_request(exc) from exc
    except DebtBalanceInvariantError as exc:
        raise _debt_conflict(exc) from exc
    except MonetaryValueError as exc:
        raise _monetary_error(exc) from exc


@router.get("/search")
async def search_expenses(
    group_id: uuid.UUID,
    q: str = Query("", max_length=160),
    category: ExpenseCategory | None = None,
    start: date | None = None,
    end: date | None = None,
    payer: uuid.UUID | None = None,
    participant: uuid.UUID | None = None,
    sort: Literal["newest", "oldest", "highest", "lowest"] = "newest",
    limit: int = Query(40, ge=1, le=100),
    offset: int = Query(0, ge=0, le=100000),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if not await is_group_member(db, current_user.id, group_id):
        raise HTTPException(status_code=404, detail="Group not found")
    if start and end and start > end:
        raise HTTPException(status_code=422, detail="The start date must not follow the end date.")
    return await list_expenses(db, current_user.id, group_id, q.strip(), category, start, end,
                               payer, participant, sort, limit, offset)


@router.get("/{expense_id}", response_model=ExpenseRead)
async def read_expense(
    current_user: AuthenticatedUser = Depends(get_current_user),
    expense_id: uuid.UUID = ...,
    db: AsyncSession = Depends(get_db),
):
    await require_read_context(db, current_user.id, expense_id)
    expense = await get_expense(expense_id, db)
    if expense is None:
        raise _not_found()
    return expense


@router.get("/{expense_id}/refunds", response_model=list[RefundRead])
async def list_refunds(
    expense_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_read_context(db, current_user.id, expense_id)
    return await read_refunds(db, expense_id)


@router.post("/{expense_id}/refunds", response_model=RefundRead)
async def create_refund(
    expense_id: uuid.UUID,
    data: RefundCreate,
    idempotency_key: uuid.UUID = Header(...),
    if_match: str = Header(...),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    context, _ = await require_write_context(db, current_user.id, expense_id)
    require_expense_owner(context, current_user.id)
    digest = fingerprint(expense_id, data)
    try:
        replay = await replay_refund(db, current_user.id, idempotency_key, digest)
        if replay is not None:
            return replay
        original = await get_expense(expense_id, db)
        if original is None:
            raise _not_found()
        if if_match != f'"{original.revision}"':
            raise HTTPException(status_code=412, detail="This expense changed. Reload before recording a refund.")
        return await record_refund(db, expense_id, current_user.id, idempotency_key, digest, data)
    except ExpenseValidationError as exc:
        raise _invalid_request(exc) from exc
    except DebtBalanceInvariantError as exc:
        raise _debt_conflict(exc) from exc
    except MonetaryValueError as exc:
        raise _monetary_error(exc) from exc


@router.put("/{expense_id}", response_model=ExpenseRead)
async def update_expense_route(
    current_user: AuthenticatedUser = Depends(get_current_user),
    expense_id: uuid.UUID = ...,
    expense_data: ExpenseCreate = Body(...),
    db: AsyncSession = Depends(get_db, scope="function"),
    if_match: str | None = Header(None),
):
    context, member_ids = await require_write_context(
        db, current_user.id, expense_id
    )
    require_expense_owner(context, current_user.id)
    if expense_data.group_id != context.group_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cross-group expense reassignment is not allowed",
        )
    validate_participants(expense_data, member_ids)

    try:
        if if_match is not None:
            existing = await get_expense(expense_id, db)
            if existing is None:
                raise _not_found()
            if if_match != f'"{existing.revision}"':
                raise HTTPException(status_code=412, detail="This expense changed since you opened it. Reload it before editing again.")
        # The locked expense may keep its existing receipt even when it was
        # uploaded by a different user. A replacement must belong to the actor.
        if expense_data.receipt_image_url != context.receipt_image_url:
            await _validate_attachment(db, expense_data.receipt_image_url, context.group_id, current_user.id)
        updated = await update_expense(
            expense_id, expense_data, db, actor_id=current_user.id,
            has_revision=if_match is not None,
        )
    except ExpenseValidationError as exc:
        raise _invalid_request(exc) from exc
    except DebtBalanceInvariantError as exc:
        raise _debt_conflict(exc) from exc
    except MonetaryValueError as exc:
        raise _monetary_error(exc) from exc

    if updated is None:
        raise _not_found()
    return updated


@router.delete("/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_expense_route(
    current_user: AuthenticatedUser = Depends(get_current_user),
    expense_id: uuid.UUID = ...,
    db: AsyncSession = Depends(get_db, scope="function"),
    if_match: str | None = Header(None),
):
    context, _ = await require_write_context(db, current_user.id, expense_id)
    require_expense_owner(context, current_user.id)

    try:
        if if_match is not None:
            existing = await get_expense(expense_id, db)
            if existing is None:
                raise _not_found()
            if if_match != f'"{existing.revision}"':
                raise HTTPException(status_code=412, detail="This expense changed. Reload before deleting it.")
            deleted = await delete_expense(expense_id, db, actor_id=current_user.id, has_revision=True)
        else:
            deleted = await delete_expense(expense_id, db, actor_id=current_user.id)
    except ExpenseValidationError as exc:
        raise _debt_conflict(exc) from exc
    except DebtBalanceInvariantError as exc:
        raise _debt_conflict(exc) from exc
    except MonetaryValueError as exc:
        raise _monetary_error(exc) from exc

    if not deleted:
        raise _not_found()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
