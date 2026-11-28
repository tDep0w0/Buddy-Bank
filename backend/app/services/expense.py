"""Expense persistence and canonical accounting.

Create/update/delete run entirely inside the single ``get_db`` transaction. No
service here commits: locks acquired by ``app.api.expense_guards`` are released
only by that outer commit/rollback. Reads never take write locks.
"""

from __future__ import annotations

import hashlib
import uuid

from sqlalchemy import Date, cast, delete, func, insert, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.db.models import (
    Expense as DBExpense,
    ExpensePayer,
    ExpenseSplit as DBExpenseSplit,
    ReceiptItem as DBReceiptItem,
    UserGroup,
    User,
)
from app.schemas.balance import MemberExpense
from app.schemas.expense import (
    ExpenseCreate, PayerContribution,
    ExpenseRead,
    ExpenseSplitRead,
    ReceiptItemRead,
)
from app.services.accounting import (
    ExpenseContribution, Allocation,
    ExpenseValidationError,
    combine_member_expenses,
    validate_expense_request,
)
from app.services.balance import apply_expense
from app.services.debt import DebtBalanceInvariantError, refresh_debt
from app.services.financial_activity import record_activity
from app.services.money import to_money
from app.services.refund import read_refunds, refuse_refunded_mutation


async def list_expenses(db, actor, group, query, category, start, end, payer, participant, sort, limit, offset):
    e = DBExpense
    day = func.coalesce(e.occurred_on, cast(func.timezone("UTC", e.created_at), Date))
    # Repeat membership inside the data statement; do not rely exclusively on
    # the earlier check for the HTTP status.
    member = select(UserGroup.user_id).where(UserGroup.group_id == group, UserGroup.user_id == actor, UserGroup.active).exists()
    stmt = select(e, User.username).outerjoin(User, User.id == e.payer_id).where(e.group_id == group, member)
    if query:
        stmt = stmt.where(or_(e.description.icontains(query, autoescape=True), e.merchant.icontains(query, autoescape=True)))
    if category is not None:
        stmt = stmt.where(e.category == category)
    if start:
        stmt = stmt.where(day >= start)
    if end:
        stmt = stmt.where(day <= end)
    if payer:
        stmt = stmt.where(select(ExpensePayer.expense_id).where(ExpensePayer.expense_id == e.id, ExpensePayer.user_id == payer).exists())
    if participant:
        stmt = stmt.where(select(DBExpenseSplit.id).where(DBExpenseSplit.expense_id == e.id,
            DBExpenseSplit.receipt_item_id.is_(None), DBExpenseSplit.user_id == participant).exists())
    order = {"newest": (day.desc(), e.created_at.desc()), "oldest": (day.asc(), e.created_at.asc()),
             "highest": (e.amount.desc(), day.desc()), "lowest": (e.amount.asc(), day.desc())}[sort]
    rows = (await db.execute(stmt.order_by(*order, e.id).offset(offset).limit(limit + 1).options(
        selectinload(e.payer_rows)))).all()
    return {"items": [dict(id=e.id, created_at=e.created_at, occurred_on=e.occurred_on, created_by=e.created_by,
        description=e.description, merchant=e.merchant, amount=str(e.amount), category=e.category, payer_id=e.payer_id,
        payer={"id": e.payer_id, "username": username}, payer_ids=sorted(p.user_id for p in e.payer_rows))
        for e, username in rows[:limit]], "next_offset": offset + limit if len(rows) > limit else None}


def _expense_query():
    return (
        select(DBExpense)
        .where(DBExpense.id == uuid.UUID(int=0))  # replaced below by caller value
        .options(
            selectinload(DBExpense.expense_split),
            selectinload(DBExpense.payer_rows),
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
            selectinload(DBExpense.payer_rows),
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
    payers=None,
    refunds=(),
    items_override=None,
) -> ExpenseRead:
    # ORM relationship iteration order is unspecified. The server-issued
    # revision must be stable until the persisted expense snapshot changes.
    db_splits = sorted(db_splits, key=lambda split: str(split.id))
    db_items = items_override if items_override is not None else db_items
    db_items = sorted(db_items, key=lambda item: ((item.line_detail or {}).get("position", 0), item.created_at, str(item.id)))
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
        allocation_rule=db_expense.allocation_rule,
        merchant=db_expense.merchant,
        refunded_amount=sum(row.amount for row in refunds) if refunds else None,
        receipt_summary=db_expense.receipt_summary,
        payers=[PayerContribution(user_id=p.user_id, amount=p.amount) for p in sorted(
            payers if payers is not None else db_expense.payer_rows, key=lambda row: row.user_id
        )],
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
                allocation_rule=item.allocation_rule,
                line_detail={key: value for key, value in item.line_detail.items() if key != "position"} if item.line_detail else None,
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
    excluded = {"revision": True, **{key: True for key in ("occurred_on", "allocation_rule", "merchant", "refunded_amount", "receipt_summary") if getattr(result, key) is None}}
    if len(result.payers or []) == 1:
        excluded["payers"] = True
    if result.items:
        excluded["items"] = {index: {key for key in ("allocation_rule", "line_detail") if getattr(item, key) is None} for index, item in enumerate(result.items)}
    for rule in [result.allocation_rule, *(item.allocation_rule for item in result.items)]:
        if rule is not None:
            rule.weights = dict(sorted(rule.weights.items()))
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
        top_level, payers=[(row.user_id, row.amount) for row in db_expense.payer_rows],
    )


async def _require_historical_participants_active(db: AsyncSession, expense: DBExpense) -> None:
    # Reversing a settled expense could create new debt for a departed member.
    # Freeze the record before applying deltas or deleting any allocation.
    involved = {*(row.user_id for row in expense.payer_rows), *(split.user_id for split in expense.expense_split),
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
                price=to_money(item.price, field="item price", allow_zero=expense_data.receipt_summary is not None),
            )
            for item in expense_data.items
        ]
        db.add_all(db_items)
        for position, (item, stored) in enumerate(zip(expense_data.items, db_items)):
            stored.allocation_rule = item.allocation_rule.model_dump(mode="json") if item.allocation_rule else None
            stored.line_detail = {**item.line_detail.model_dump(mode="json"), "position": position} if item.line_detail else None
        await db.flush()

    splits: list[DBExpenseSplit] = [
        DBExpenseSplit(
            expense_id=db_expense.id,
            user_id=split.user_id,
            amount=to_money(split.amount, field="split amount", allow_zero=True),
        )
        for split in expense_data.splits
    ]
    for item, db_item in zip(expense_data.items or [], db_items):
        splits.extend(
            DBExpenseSplit(
                expense_id=db_expense.id,
                receipt_item_id=db_item.id,
                user_id=split.user_id,
                amount=to_money(split.amount, field="item split amount", allow_zero=True),
            )
            for split in item.splits
        )

    db.add_all(splits)
    await db.flush()
    return db_items, splits


async def _replace_payers(db, expense_id, payers: tuple[Allocation, ...]):
    await db.execute(delete(ExpensePayer.__table__).where(ExpensePayer.expense_id == expense_id))
    await db.execute(insert(ExpensePayer.__table__), [
        {"expense_id": expense_id, "user_id": p.user_id, "amount": p.amount} for p in payers
    ])


def _set_advanced(db_expense: DBExpense, data: ExpenseCreate):
    db_expense.allocation_rule = data.allocation_rule.model_dump(mode="json") if data.allocation_rule else None
    db_expense.merchant = data.merchant.strip() if data.merchant and data.merchant.strip() else None
    db_expense.receipt_summary = data.receipt_summary.model_dump(mode="json") if data.receipt_summary else None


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
    _set_advanced(db_expense, expense_data)
    await db.flush()
    if expense_data.payers is not None:
        await _replace_payers(db, db_expense.id, contribution.payers)

    db_items, db_splits = await _persist_details(db, db_expense, expense_data)
    await apply_expense(contribution.group_id, deltas, db)
    await refresh_debt(contribution.group_id, db)
    await record_activity(
        db, group_id=contribution.group_id, event_type="expense_created",
        subject_type="expense", subject_id=db_expense.id,
        dedupe_key=f"expense:{db_expense.id}:created", actor_id=creator_id,
        amount=contribution.amount, occurred_on=expense_data.occurred_on,
        metadata={"payer_id": str(expense_data.payer_id)},
    )

    return _serialize_expense(db_expense, db_items, db_splits, contribution.payers)


async def get_expense(expense_id: uuid.UUID, db: AsyncSession) -> ExpenseRead | None:
    db_expense = await _load_expense(expense_id, db)
    if db_expense is None:
        return None
    return _serialize_expense(
        db_expense, db_expense.receipt_item, db_expense.expense_split,
        refunds=await read_refunds(db, expense_id),
    )


def _advanced(expense: DBExpense) -> bool:
    return bool(len(expense.payer_rows) > 1 or expense.allocation_rule or expense.merchant or expense.receipt_summary or
                any(item.allocation_rule for item in expense.receipt_item))


async def delete_expense(
    expense_id: uuid.UUID, db: AsyncSession, *, actor_id: uuid.UUID,
    has_revision: bool = False,
) -> bool:
    db_expense = await _load_expense(expense_id, db)
    if db_expense is None:
        return False
    await refuse_refunded_mutation(db, expense_id)
    if _advanced(db_expense) and not has_revision:
        raise DebtBalanceInvariantError("Reload the expense and supply its revision to delete advanced allocations.")

    await _require_historical_participants_active(db, db_expense)
    old_contribution = _contribution_from_stored(db_expense)
    occurred_on = db_expense.occurred_on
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
    await record_activity(
        db, group_id=old_contribution.group_id, event_type="expense_deleted",
        subject_type="expense", subject_id=expense_id,
        dedupe_key=f"expense:{expense_id}:deleted", actor_id=actor_id,
        amount=old_contribution.amount, occurred_on=occurred_on,
        metadata={"reversible": False},
    )
    return True


async def update_expense(
    expense_id: uuid.UUID, expense_data: ExpenseCreate, db: AsyncSession, *, actor_id: uuid.UUID,
    has_revision: bool = False,
) -> ExpenseRead | None:
    new_contribution = validate_expense_request(expense_data)

    db_expense = await _load_expense(expense_id, db)
    if db_expense is None:
        return None
    await refuse_refunded_mutation(db, expense_id)
    if expense_data.group_id != db_expense.group_id:
        raise ExpenseValidationError("cross-group expense reassignment is not allowed")
    if not has_revision and (_advanced(db_expense) or
                             expense_data.payers is not None or expense_data.allocation_rule or expense_data.merchant or expense_data.receipt_summary or
                             any(item.allocation_rule for item in expense_data.items or [])):
        raise DebtBalanceInvariantError("Reload the expense and supply its revision to edit advanced allocations.")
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
    _set_advanced(db_expense, expense_data)
    await db.flush()
    await _replace_payers(db, expense_id, new_contribution.payers)

    db_items, db_splits = await _persist_details(db, db_expense, expense_data)
    await refresh_debt(old_contribution.group_id, db)
    await record_activity(
        db, group_id=old_contribution.group_id, event_type="expense_updated",
        subject_type="expense", subject_id=expense_id,
        dedupe_key=f"expense:{expense_id}:updated:{uuid.uuid4()}", actor_id=actor_id,
        amount=new_contribution.amount, occurred_on=expense_data.occurred_on,
        metadata={"previous_amount": str(old_contribution.amount)},
    )

    return _serialize_expense(db_expense, db_items, db_splits, new_contribution.payers)
