from fastapi import APIRouter, Body, Depends, HTTPException, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthenticatedUser, get_current_user
from app.api.expense_guards import (
    require_create_membership,
    require_expense_owner,
    require_read_context,
    require_write_context,
    validate_participants,
)
from app.db.deps import get_db
from app.schemas.expense import ExpenseCreate, ExpenseRead
from app.services.accounting import ExpenseValidationError
from app.services.debt import DebtBalanceInvariantError, DebtRefreshConflict
from app.services.money import MonetaryValueError
from app.services.expense import (
    add_expense,
    delete_expense,
    get_expense,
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


def _debt_conflict(
    exc: DebtRefreshConflict | DebtBalanceInvariantError,
) -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))


@router.post("/", response_model=ExpenseRead)
async def create_expense(
    current_user: AuthenticatedUser = Depends(get_current_user),
    expense: ExpenseCreate = Body(...),
    db: AsyncSession = Depends(get_db),
):
    member_ids = await require_create_membership(
        db, current_user.id, expense.group_id
    )
    validate_participants(expense, member_ids)
    try:
        return await add_expense(expense, current_user.id, db)
    except ExpenseValidationError as exc:
        raise _invalid_request(exc) from exc
    except (DebtRefreshConflict, DebtBalanceInvariantError) as exc:
        raise _debt_conflict(exc) from exc
    except MonetaryValueError as exc:
        raise _monetary_error(exc) from exc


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


@router.put("/{expense_id}", response_model=ExpenseRead)
async def update_expense_route(
    current_user: AuthenticatedUser = Depends(get_current_user),
    expense_id: uuid.UUID = ...,
    expense_data: ExpenseCreate = Body(...),
    db: AsyncSession = Depends(get_db),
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
        updated = await update_expense(expense_id, expense_data, db)
    except ExpenseValidationError as exc:
        raise _invalid_request(exc) from exc
    except (DebtRefreshConflict, DebtBalanceInvariantError) as exc:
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
    db: AsyncSession = Depends(get_db),
):
    context, _ = await require_write_context(db, current_user.id, expense_id)
    require_expense_owner(context, current_user.id)

    try:
        deleted = await delete_expense(expense_id, db)
    except (DebtRefreshConflict, DebtBalanceInvariantError) as exc:
        raise _debt_conflict(exc) from exc
    except MonetaryValueError as exc:
        raise _monetary_error(exc) from exc

    if not deleted:
        raise _not_found()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
