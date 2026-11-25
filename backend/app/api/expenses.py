from fastapi import APIRouter, Body, Depends, HTTPException, status
from app.api.deps import AuthenticatedUser, get_current_user
from app.api.expense_guards import (
    get_authorized_expense,
    mutation_disabled,
    require_group_member,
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
    await require_group_member(
        db, current_user.id, expense.group_id, lock=True
    )
    return await add_expense(expense, db)


@router.get("/{expense_id}", response_model=ExpenseRead)
async def read_expense(
    current_user: AuthenticatedUser = Depends(get_current_user),
    expense_id: uuid.UUID = ...,
    db: AsyncSession = Depends(get_db),
):
    await get_authorized_expense(db, current_user.id, expense_id, lock=True)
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
    stored_expense = await get_authorized_expense(
        db, current_user.id, expense_id, lock=True
    )
    if expense_data.group_id != stored_expense.group_id:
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
    await get_authorized_expense(db, current_user.id, expense_id, lock=True)
    raise mutation_disabled()
