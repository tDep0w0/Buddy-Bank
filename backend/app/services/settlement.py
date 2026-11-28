from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Settlement, UserGroup
from app.schemas.balance import MemberExpense
from app.schemas.settlement import SettlementCreate
from app.services.accounting import DebtObligation, assert_zero_sum
from app.services.balance import apply_expense
from app.services.debt import compute_debt_obligations, refresh_debt
from app.services.money import ZERO, to_money


class SettlementConflict(RuntimeError):
    """The request key was reused or the outstanding debt has changed."""


class SettlementNotOutstanding(RuntimeError):
    """The authenticated borrower has no current debt to this lender."""


class SettlementLenderNotMember(RuntimeError):
    """The requested lender is not in the settlement group."""


class SettlementSelfPayment(ValueError):
    """A member cannot settle a debt to themselves."""


async def record_full_settlement(
    *,
    group_id: uuid.UUID,
    actor_id: uuid.UUID,
    request: SettlementCreate,
    db: AsyncSession,
) -> Settlement:
    """Record a full offline settlement in the caller-owned transaction.

    The caller must already hold the group advisory lock and ordered membership
    row locks. This function never commits.
    """

    if actor_id == request.lender_id:
        raise SettlementSelfPayment("self-settlement is not allowed")

    replay = await db.scalar(
        select(Settlement).where(
            Settlement.group_id == group_id,
            Settlement.idempotency_key == request.idempotency_key,
        )
    )
    if replay is not None:
        if (
            replay.recorded_by != actor_id
            or replay.borrower_id != actor_id
            or replay.lender_id != request.lender_id
            or replay.amount != request.amount
        ):
            raise SettlementConflict("idempotency key was already used for another request")
        return replay

    members = (
        await db.execute(
            select(UserGroup)
            .where(UserGroup.group_id == group_id)
            .order_by(UserGroup.user_id)
            .execution_options(populate_existing=True)
        )
    ).scalars().all()
    member_ids = {member.user_id for member in members}
    if request.lender_id not in member_ids:
        raise SettlementLenderNotMember("lender is not a member of this group")

    obligations: list[DebtObligation] = compute_debt_obligations(members)
    current = next(
        (
            debt
            for debt in obligations
            if debt.borrower_id == actor_id and debt.lender_id == request.lender_id
        ),
        None,
    )
    if current is None:
        raise SettlementNotOutstanding("no outstanding debt to this lender")

    outstanding = to_money(current.amount, field="outstanding amount", strict_decimals=True)
    if request.amount != outstanding:
        raise SettlementConflict("amount must equal the current outstanding debt")

    deltas = {
        actor_id: request.amount,
        request.lender_id: -request.amount,
    }
    assert_zero_sum(deltas)
    await apply_expense(
        group_id,
        [
            MemberExpense(id=user_id, balance=amount, expense=ZERO)
            for user_id, amount in deltas.items()
        ],
        db,
    )

    settlement = Settlement(
        group_id=group_id,
        borrower_id=actor_id,
        lender_id=request.lender_id,
        amount=request.amount,
        recorded_by=actor_id,
        idempotency_key=request.idempotency_key,
    )
    db.add(settlement)
    await db.flush()
    await refresh_debt(group_id, db)
    return settlement


async def list_group_settlements(
    group_id: uuid.UUID, db: AsyncSession
) -> list[Settlement]:
    result = await db.execute(
        select(Settlement)
        .where(Settlement.group_id == group_id)
        .order_by(Settlement.created_at.desc(), Settlement.id.desc())
    )
    return list(result.scalars().all())
