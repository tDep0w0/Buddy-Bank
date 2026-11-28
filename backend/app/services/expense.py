"""Expense persistence and canonical accounting.

Create/update/delete run entirely inside the single ``get_db`` transaction. No
service here commits: locks acquired by ``app.api.expense_guards`` are released
only by that outer commit/rollback. Reads never take write locks.
"""

from __future__ import annotations

import hashlib
import uuid

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.db.models import (
    Expense as DBExpense,
    ExpenseSplit as DBExpenseSplit,
    ReceiptItem as DBReceiptItem,
    UserGroup,
)
from app.schemas.balance import MemberExpense
from app.schemas.expense import (
    ExpenseCreate,
    ExpenseRead,
    ExpenseSplitRead,
    ReceiptItemRead,
)
from app.services.accounting import (
    ExpenseContribution,
    ExpenseValidationError,
    combine_member_expenses,
    validate_expense_request,
)
from app.services.balance import apply_expense
from app.services.debt import DebtBalanceInvariantError, refresh_debt
from app.services.money import to_money


def _expense_query():
    return (
        select(DBExpense)
        .where(DBExpense.id == uuid.UUID(int=0))  # replaced below by caller value
        .options(
            selectinload(DBExpense.expense_split),
            selectinload(DBExpense.receipt_item).selectinload(
                DBReceiptItem.expense_split
            ),
        )
    )


async def _load_expense(
    expense_id: uuid.UUID, db: AsyncSession
) -> DBExpense | None:
    stmt = (
        select(DBExpense)
        .where(DBExpense.id == expense_id)
        .options(
            selectinload(DBExpense.expense_split),
            selectinload(DBExpense.receipt_item).selectinload(
                DBReceiptItem.expense_split
            ),
        )
    )
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


def _db_money(value: object, field: str) -> object:
    """Normalize a stored NUMERIC value into canonical cents for response DTOs."""

    return to_money(value, field=field, allow_zero=True)


def _serialize_expense(
    db_expense: DBExpense,
    db_items: list[DBReceiptItem],
    db_splits: list[DBExpenseSplit],
) -> ExpenseRead:
    # ORM relationship iteration order is unspecified. The server-issued
    # revision must be stable until the persisted expense snapshot changes.
    db_splits = sorted(db_splits, key=lambda split: str(split.id))
    db_items = sorted(db_items, key=lambda item: (item.created_at, str(item.id)))
    result = ExpenseRead(
        id=db_expense.id,
        payer_id=db_expense.payer_id,
        group_id=db_expense.group_id,
        created_by=db_expense.created_by,
        amount=_db_money(db_expense.amount, "expense amount"),
        description=db_expense.description or "",
        category=db_expense.category,
        created_at=db_expense.created_at,
        occurred_on=db_expense.occurred_on,
        receipt_image_url=db_expense.receipt_image_url,
        splits=[
            ExpenseSplitRead(
                id=split.id,
                expense_id=db_expense.id,
                user_id=split.user_id,
                amount=_db_money(split.amount, "split amount"),
                created_at=split.created_at,
            )
            for split in db_splits
            if split.receipt_item_id is None
        ],
        items=[
            ReceiptItemRead(
                id=item.id,
                expense_id=db_expense.id,
                name=item.name,
                price=_db_money(item.price, "item price"),
                created_at=item.created_at,
                splits=[
                    ExpenseSplitRead(
                        id=split.id,
                        expense_id=db_expense.id,
                        receipt_item_id=split.receipt_item_id,
                        user_id=split.user_id,
                        amount=_db_money(split.amount, "item split amount"),
                        created_at=split.created_at,
                    )
                    for split in db_splits
                    if split.receipt_item_id == item.id
                ],
            )
            for item in db_items
        ],
    )
    excluded = {"revision"} | ({"occurred_on"} if result.occurred_on is None else set())
    result.revision = hashlib.sha256(result.model_dump_json(exclude=excluded).encode("utf-8")).hexdigest()
    return result


def _contribution_from_stored(db_expense: DBExpense) -> ExpenseContribution:
    """Rebuild the old contribution from canonical top-level splits only."""

    top_level = [
        (split.user_id, split.amount)
        for split in db_expense.expense_split
        if split.receipt_item_id is None
    ]
    if not top_level:
        raise ExpenseValidationError(
            "legacy expense has no top-level splits and cannot be reversed safely"
        )
    return ExpenseContribution.from_stored(
        db_expense.group_id,
        db_expense.payer_id,
        db_expense.amount,
        top_level,
    )


async def _require_historical_participants_active(db: AsyncSession, expense: DBExpense) -> None:
    # Reversing a settled expense could create new debt for a departed member.
    # Freeze the record before applying deltas or deleting any allocation.
    involved = {expense.payer_id, *(split.user_id for split in expense.expense_split),
                *(split.user_id for item in expense.receipt_item for split in item.expense_split)}
    active = await db.scalars(select(UserGroup.user_id).where(
        UserGroup.group_id == expense.group_id, UserGroup.user_id.in_(involved), UserGroup.active,
    ))
    if set(active) != involved:
        raise DebtBalanceInvariantError("This expense is read-only because a participant has left the group.")


async def _persist_details(
    db: AsyncSession,
    db_expense: DBExpense,
    expense_data: ExpenseCreate,
) -> tuple[list[DBReceiptItem], list[DBExpenseSplit]]:
    db_items: list[DBReceiptItem] = []
    if expense_data.items:
        db_items = [
            DBReceiptItem(
                expense_id=db_expense.id,
                name=item.name,
                price=to_money(item.price, field="item price"),
            )
            for item in expense_data.items
        ]
        db.add_all(db_items)
        await db.flush()

    splits: list[DBExpenseSplit] = [
        DBExpenseSplit(
            expense_id=db_expense.id,
            user_id=split.user_id,
            amount=to_money(split.amount, field="split amount"),
        )
        for split in expense_data.splits
    ]
    for item, db_item in zip(expense_data.items or [], db_items):
        splits.extend(
            DBExpenseSplit(
                expense_id=db_expense.id,
                receipt_item_id=db_item.id,
                user_id=split.user_id,
                amount=to_money(split.amount, field="item split amount"),
            )
            for split in item.splits
        )

    db.add_all(splits)
    await db.flush()
    return db_items, splits


async def add_expense(
    expense_data: ExpenseCreate, creator_id: uuid.UUID, db: AsyncSession
) -> ExpenseRead:
    contribution = validate_expense_request(expense_data)
    deltas = contribution.member_expenses(sign=1)

    db_expense = DBExpense(
        payer_id=expense_data.payer_id,
        group_id=expense_data.group_id,
        created_by=creator_id,
        occurred_on=expense_data.occurred_on,
        receipt_image_url=expense_data.receipt_image_url,
        amount=to_money(contribution.amount, field="expense amount"),
        description=expense_data.description,
        category=expense_data.category,
    )
    db.add(db_expense)
    await db.flush()

    db_items, db_splits = await _persist_details(db, db_expense, expense_data)
    await apply_expense(contribution.group_id, deltas, db)
    await refresh_debt(contribution.group_id, db)

    return _serialize_expense(db_expense, db_items, db_splits)


async def get_expense(expense_id: uuid.UUID, db: AsyncSession) -> ExpenseRead | None:
    db_expense = await _load_expense(expense_id, db)
    if db_expense is None:
        return None
    return _serialize_expense(
        db_expense, db_expense.receipt_item, db_expense.expense_split
    )


async def delete_expense(expense_id: uuid.UUID, db: AsyncSession) -> bool:
    db_expense = await _load_expense(expense_id, db)
    if db_expense is None:
        return False

    await _require_historical_participants_active(db, db_expense)
    old_contribution = _contribution_from_stored(db_expense)
    await apply_expense(
        old_contribution.group_id, old_contribution.member_expenses(sign=-1), db
    )

    # Core deletes let the database cascade from expense to its children. An
    # ORM delete would first null the FK on the eagerly loaded child objects,
    # which fails their NOT NULL constraints before the cascade can run.
    await db.execute(
        delete(DBExpenseSplit.__table__).where(DBExpenseSplit.expense_id == expense_id)
    )
    await db.execute(
        delete(DBReceiptItem.__table__).where(DBReceiptItem.expense_id == expense_id)
    )
    await db.execute(delete(DBExpense.__table__).where(DBExpense.id == expense_id))
    await db.flush()
    await refresh_debt(old_contribution.group_id, db)
    return True


async def update_expense(
    expense_id: uuid.UUID, expense_data: ExpenseCreate, db: AsyncSession
) -> ExpenseRead | None:
    new_contribution = validate_expense_request(expense_data)

    db_expense = await _load_expense(expense_id, db)
    if db_expense is None:
        return None
    if expense_data.group_id != db_expense.group_id:
        raise ExpenseValidationError("cross-group expense reassignment is not allowed")
    if db_expense.receipt_item and not expense_data.items:
        raise ExpenseValidationError("Keep at least one item when editing an itemized expense.")

    await _require_historical_participants_active(db, db_expense)
    old_contribution = _contribution_from_stored(db_expense)
    combined_deltas: list[MemberExpense] = combine_member_expenses(
        old_contribution.member_expenses(sign=-1),
        new_contribution.member_expenses(sign=1),
    )
    await apply_expense(old_contribution.group_id, combined_deltas, db)

    # Core deletes avoid ORM session synchronization nulling the FK on the
    # eagerly loaded detail objects while their rows are being replaced.
    await db.execute(
        delete(DBExpenseSplit.__table__).where(DBExpenseSplit.expense_id == expense_id)
    )
    await db.execute(
        delete(DBReceiptItem.__table__).where(DBReceiptItem.expense_id == expense_id)
    )

    # created_by and group_id are deliberately immutable.
    db_expense.payer_id = expense_data.payer_id
    if "receipt_image_url" in expense_data.model_fields_set:
        db_expense.receipt_image_url = expense_data.receipt_image_url
    if "occurred_on" in expense_data.model_fields_set:
        db_expense.occurred_on = expense_data.occurred_on
    db_expense.amount = to_money(new_contribution.amount, field="expense amount")
    db_expense.description = expense_data.description
    db_expense.category = expense_data.category
    await db.flush()

    db_items, db_splits = await _persist_details(db, db_expense, expense_data)
    await refresh_debt(old_contribution.group_id, db)

    return _serialize_expense(db_expense, db_items, db_splits)
