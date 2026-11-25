from fastapi import APIRouter, Body, Depends, HTTPException, status
from app.api.deps import AuthenticatedUser, get_current_user
from app.api.expense_guards import (
    mutation_disabled,
    require_create_membership,
    require_expense_owner,
    require_read_context,
    require_write_context,
    validate_participants,
)
from app.services.expense import add_expense, get_expense
from app.schemas.expense import ExpenseCreate, ExpenseRead
from app.db.deps import get_db
from sqlalchemy.ext.asyncio import AsyncSession
import uuid

router = APIRouter(tags=["expenses"])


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
    return await add_expense(expense, current_user.id, db)


@router.get("/{expense_id}", response_model=ExpenseRead)
async def read_expense(
    current_user: AuthenticatedUser = Depends(get_current_user),
    expense_id: uuid.UUID = ...,
    db: AsyncSession = Depends(get_db),
):
    await require_read_context(db, current_user.id, expense_id)
    expense = await get_expense(expense_id, db)
    if not expense:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Expense not found"
        )
    return expense


@router.put("/{expense_id}", response_model=ExpenseRead)
async def update_expense(
    current_user: AuthenticatedUser = Depends(get_current_user),
    expense_id: uuid.UUID = ...,
    expense_data: ExpenseCreate = Body(...),
    db: AsyncSession = Depends(get_db),
):
    context, _ = await require_write_context(db, current_user.id, expense_id)
    require_expense_owner(context, current_user.id)
    if expense_data.group_id != context.group_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cross-group expense reassignment is not allowed",
        )
    raise mutation_disabled()


@router.delete("/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_expense(
    current_user: AuthenticatedUser = Depends(get_current_user),
    expense_id: uuid.UUID = ...,
    db: AsyncSession = Depends(get_db),
):
    context, _ = await require_write_context(db, current_user.id, expense_id)
    require_expense_owner(context, current_user.id)
    raise mutation_disabled()
