"""Authorization and transaction guards for expense routes.

Ownership policy (prepared migration ``001_add_expense_created_by.sql``):
``payer_id`` is never an owner. New rows are written with ``created_by`` from
verified authentication; legacy NULL rows are readable but immutable.

Lock acquisition order for every financial mutation (create/update/delete):

1. Acquire a transaction-scoped PostgreSQL advisory lock keyed by the group ID.
   This is the single common serialization point; no caller/membership row is
   locked before it.
2. Lock all ``user_group`` rows for that group ordered by ``user_id``.
3. Reload the expense context and re-validate existence, group, creator,
   actor membership and all financial participants from the locked database
   state inside the same transaction.
4. Perform accounting and release all locks only at ``get_db`` commit/rollback.

Read-only routes do not call ``FOR UPDATE``. On request-by-ID routes, absence and
membership denial deliberately share the same generic 404 response.

Future settlement and membership-mutation operations must acquire the same
group advisory lock before touching balances/debts, and membership add/remove
operations must participate in the same membership lock order; otherwise a
revocation can race a financial mutation after its membership check.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from decimal import Decimal
from typing import Iterable

from fastapi import HTTPException, status
from sqlalchemy import bindparam, case, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Expense as DBExpense
from app.db.models import UserGroup
from app.schemas.expense import ExpenseCreate

GENERIC_NOT_FOUND_DETAIL = "Expense not found"
FOREIGN_PARTICIPANT_DETAIL = "Expense participant is not a member of this group"


@dataclass(frozen=True)
class ExpenseContext:
    """Minimal stored expense data used for authorization (never returned)."""

    id: uuid.UUID
    group_id: uuid.UUID
    payer_id: uuid.UUID
    amount: Decimal
    created_by: uuid.UUID | None
    receipt_image_url: str | None = None


def _signed32(value: int) -> int:
    value &= 0xFFFFFFFF
    return value - (1 << 32) if value >= (1 << 31) else value


def _advisory_lock_keys(group_id: uuid.UUID) -> tuple[int, int]:
    # Two signed int4 keys derived deterministically from the UUID. Collisions
    # only cause harmless extra serialization, never weaker exclusion.
    value = group_id.int
    return _signed32((value >> 64) & 0xFFFFFFFF), _signed32(value & 0xFFFFFFFF)


async def acquire_financial_group_lock(
    db: AsyncSession, group_id: uuid.UUID
) -> None:
    """Step 1: serialize all financial mutations for one group."""

    high, low = _advisory_lock_keys(group_id)
    await db.execute(
        text("SELECT pg_advisory_xact_lock(:lock_key_high, :lock_key_low)"),
        {"lock_key_high": high, "lock_key_low": low},
    )


async def locked_group_member_ids(
    db: AsyncSession, group_id: uuid.UUID
) -> set[uuid.UUID]:
    """Step 2: lock membership rows deterministically and return member IDs."""

    stmt = (
        select(case((UserGroup.active, UserGroup.user_id)))
        .where(UserGroup.group_id == bindparam("lock_group_id"))
        .order_by(UserGroup.user_id)
        .with_for_update()
    )
    result = await db.execute(stmt, {"lock_group_id": group_id})
    return {member for member in result.scalars().all() if member is not None}


async def require_group_open(db: AsyncSession, group_id: uuid.UUID) -> None:
    result = await db.execute(text('select archived_at from public."group" where id = :open_group_id'), {"open_group_id": group_id})
    if result.scalar_one_or_none() is not None:
        raise HTTPException(status_code=409, detail="This group is archived and read-only.")


async def is_group_member(
    db: AsyncSession, user_id: uuid.UUID, group_id: uuid.UUID
) -> bool:
    """Read-only membership check; intentionally no FOR UPDATE."""

    stmt = select(UserGroup.user_id).where(
        UserGroup.user_id == bindparam("actor_id"),
        UserGroup.group_id == bindparam("check_group_id"),
        UserGroup.active,
    )
    result = await db.execute(
        stmt, {"actor_id": user_id, "check_group_id": group_id}
    )
    return result.scalar_one_or_none() is not None


async def load_expense_context(
    db: AsyncSession, expense_id: uuid.UUID
) -> ExpenseContext | None:
    """Load only the columns needed to authorize a request (no details, no lock)."""

    stmt = select(
        DBExpense.id,
        DBExpense.group_id,
        DBExpense.payer_id,
        DBExpense.amount,
        DBExpense.created_by,
        DBExpense.receipt_image_url,
    ).where(DBExpense.id == bindparam("expense_context_id"))
    result = await db.execute(
        stmt.execution_options(populate_existing=True),
        {"expense_context_id": expense_id},
    )
    row = result.first()
    if row is None:
        return None
    return ExpenseContext(
        id=row[0],
        group_id=row[1],
        payer_id=row[2],
        amount=row[3],
        created_by=row[4],
        receipt_image_url=row[5],
    )


def _not_found() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND, detail=GENERIC_NOT_FOUND_DETAIL
    )


async def require_create_membership(
    db: AsyncSession, actor_id: uuid.UUID, group_id: uuid.UUID
) -> set[uuid.UUID]:
    """Acquire the mutation lock set and authorize a create request."""

    await acquire_financial_group_lock(db, group_id)
    member_ids = await locked_group_member_ids(db, group_id)
    if actor_id not in member_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized for this group",
        )
    return member_ids


async def require_read_context(
    db: AsyncSession, actor_id: uuid.UUID, expense_id: uuid.UUID
) -> ExpenseContext:
    """Authorize read without any write lock; hide existence across groups."""

    context = await load_expense_context(db, expense_id)
    if context is None or not await is_group_member(db, actor_id, context.group_id):
        raise _not_found()
    return context


async def require_write_context(
    db: AsyncSession, actor_id: uuid.UUID, expense_id: uuid.UUID
) -> tuple[ExpenseContext, set[uuid.UUID]]:
    """Authorize mutation under the common lock; hide foreign-group existence."""

    pre_lock_context = await load_expense_context(db, expense_id)
    if pre_lock_context is None:
        raise _not_found()

    await acquire_financial_group_lock(db, pre_lock_context.group_id)
    member_ids = await locked_group_member_ids(db, pre_lock_context.group_id)

    # Never authorize a mutation from the pre-lock snapshot. Another writer may
    # have changed the group, creator or existence while this request waited.
    context = await load_expense_context(db, expense_id)
    if (
        context is None
        or context.group_id != pre_lock_context.group_id
        or actor_id not in member_ids
    ):
        raise _not_found()
    await require_group_open(db, context.group_id)
    return context, member_ids


def validate_participants(
    expense: ExpenseCreate, member_ids: Iterable[uuid.UUID]
) -> None:
    """Reject payer/split IDs outside the group before any mutation service runs."""

    allowed = set(member_ids)
    participants = [expense.payer_id]
    participants.extend(payer.user_id for payer in expense.payers or [])
    participants.extend(split.user_id for split in expense.splits)
    for item in expense.items or []:
        participants.extend(split.user_id for split in item.splits)

    if any(participant not in allowed for participant in participants):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=FOREIGN_PARTICIPANT_DETAIL,
        )


def require_expense_owner(
    context: ExpenseContext, actor_id: uuid.UUID
) -> None:
    """Creator-only mutation; NULL (legacy/unknown owner) is immutable."""

    if context.created_by is None or context.created_by != actor_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the expense creator may modify this expense",
        )
