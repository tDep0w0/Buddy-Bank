from __future__ import annotations

import datetime
import uuid
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Settlement, SettlementCorrection, UserGroup
from app.schemas.balance import MemberExpense
from app.schemas.settlement import (
    CorrectionCreate,
    PaymentReportCreate,
    SettlementCreate,
)
from app.services.accounting import DebtObligation, assert_zero_sum
from app.services.balance import apply_expense
from app.services.debt import compute_debt_obligations, refresh_debt
from app.services.financial_activity import record_activity
from app.services.money import ZERO, to_money


class SettlementConflict(RuntimeError):
    """The request key was reused or the outstanding debt has changed."""


class PaymentConflict(RuntimeError):
    """A reported payment cannot be reconciled with the current financial state."""


class SettlementNotOutstanding(RuntimeError):
    """The authenticated borrower has no current debt to this lender."""


class SettlementLenderNotMember(RuntimeError):
    """The requested lender is not in the settlement group."""


class SettlementSelfPayment(ValueError):
    """A member cannot settle a debt to themselves."""


def _now() -> datetime.datetime:
    return datetime.datetime.now(datetime.timezone.utc)


async def _obligation(
    db: AsyncSession, group_id: uuid.UUID, borrower: uuid.UUID, lender: uuid.UUID
) -> Decimal | None:
    members = (
        await db.execute(
            select(UserGroup)
            .where(UserGroup.group_id == group_id)
            .order_by(UserGroup.user_id)
            .execution_options(populate_existing=True)
        )
    ).scalars().all()
    obligations: list[DebtObligation] = compute_debt_obligations(members)
    match = next(
        (item for item in obligations if item.borrower_id == borrower and item.lender_id == lender),
        None,
    )
    return None if match is None else to_money(match.amount, field="outstanding amount", strict_decimals=True)


async def _reserved(
    db: AsyncSession, group_id: uuid.UUID, borrower: uuid.UUID, lender: uuid.UUID
) -> Decimal:
    value = await db.scalar(
        text("""select coalesce(sum(amount), 0) from public.settlement
                 where group_id = :g and borrower_id = :b and lender_id = :l
                   and status = 'reported'"""),
        {"g": group_id, "b": borrower, "l": lender},
    )
    return to_money(value, field="pending reservation", allow_zero=True)


def _same_metadata(row: Settlement, request: SettlementCreate | PaymentReportCreate) -> bool:
    return (
        row.payment_method == request.payment_method
        and row.note == request.note
        and row.occurred_on == request.occurred_on
    )


async def _replay(
    db: AsyncSession,
    group_id: uuid.UUID,
    actor: uuid.UUID,
    request: SettlementCreate | PaymentReportCreate,
    expected_status: str,
) -> Settlement | None:
    row = await db.scalar(
        select(Settlement).where(
            Settlement.group_id == group_id,
            Settlement.idempotency_key == request.idempotency_key,
        )
    )
    if row is None:
        return None
    if (
        row.recorded_by != actor
        or row.borrower_id != actor
        or row.lender_id != request.lender_id
        or row.amount != request.amount
        or not _same_metadata(row, request)
        or row.status not in {expected_status, "confirmed"}
    ):
        raise SettlementConflict("idempotency key was already used for another request")
    return row


def _validate_pair(actor: uuid.UUID, lender: uuid.UUID, amount: Decimal) -> None:
    if actor == lender:
        raise SettlementSelfPayment("self-settlement is not allowed")
    if amount <= 0:
        raise SettlementConflict("amount must be positive")


async def _eligible_amount(
    db: AsyncSession,
    group_id: uuid.UUID,
    actor: uuid.UUID,
    request: SettlementCreate | PaymentReportCreate,
    *,
    include_pending: bool,
) -> Decimal:
    _validate_pair(actor, request.lender_id, request.amount)
    members = (
        await db.execute(select(UserGroup.user_id).where(UserGroup.group_id == group_id))
    ).scalars().all()
    if request.lender_id not in set(members):
        raise SettlementLenderNotMember("lender is not a member of this group")
    current = await _obligation(db, group_id, actor, request.lender_id)
    if current is None:
        raise SettlementNotOutstanding("no outstanding debt to this lender")
    available = current - (await _reserved(db, group_id, actor, request.lender_id) if include_pending else ZERO)
    if request.amount > available:
        raise PaymentConflict("amount exceeds the eligible outstanding obligation")
    return current


async def _apply_balance(
    db: AsyncSession,
    group_id: uuid.UUID,
    borrower: uuid.UUID,
    lender: uuid.UUID,
    amount: Decimal,
    sign: int,
) -> None:
    deltas = {borrower: amount * sign, lender: -amount * sign}
    assert_zero_sum(deltas)
    await apply_expense(
        group_id,
        [MemberExpense(id=user_id, balance=value, expense=ZERO) for user_id, value in deltas.items()],
        db,
    )
    await refresh_debt(group_id, db)


async def record_full_settlement(
    *,
    group_id: uuid.UUID,
    actor_id: uuid.UUID,
    request: SettlementCreate,
    db: AsyncSession,
) -> Settlement:
    """Immediate applied offline payment; partial amounts are now supported."""

    replay = await _replay(db, group_id, actor_id, request, "confirmed")
    if replay is not None:
        return replay
    await _eligible_amount(db, group_id, actor_id, request, include_pending=True)
    await _apply_balance(db, group_id, actor_id, request.lender_id, request.amount, 1)
    settlement = Settlement(
        group_id=group_id,
        borrower_id=actor_id,
        lender_id=request.lender_id,
        amount=request.amount,
        recorded_by=actor_id,
        idempotency_key=request.idempotency_key,
        status="confirmed",
        financial_effect_applied=True,
        confirmed_at=_now(),
        confirmed_by=actor_id,
        payment_method=request.payment_method,
        note=request.note,
        occurred_on=request.occurred_on,
    )
    db.add(settlement)
    await db.flush()
    await record_activity(
        db, group_id=group_id, event_type="payment_confirmed", subject_type="settlement",
        subject_id=settlement.id, dedupe_key=f"settlement:{settlement.id}:confirmed",
        actor_id=actor_id, amount=settlement.amount, occurred_on=settlement.occurred_on,
        metadata={"immediate": True, "partial": True},
    )
    return settlement


async def report_payment(
    *,
    group_id: uuid.UUID,
    actor_id: uuid.UUID,
    request: PaymentReportCreate,
    db: AsyncSession,
) -> Settlement:
    """Borrower report; no balance or debt mutation occurs yet."""

    replay = await _replay(db, group_id, actor_id, request, "reported")
    if replay is not None:
        return replay
    await _eligible_amount(db, group_id, actor_id, request, include_pending=True)
    report = Settlement(
        group_id=group_id,
        borrower_id=actor_id,
        lender_id=request.lender_id,
        amount=request.amount,
        recorded_by=actor_id,
        idempotency_key=request.idempotency_key,
        status="reported",
        financial_effect_applied=False,
        payment_method=request.payment_method,
        note=request.note,
        occurred_on=request.occurred_on,
    )
    db.add(report)
    await db.flush()
    await record_activity(
        db, group_id=group_id, event_type="payment_reported", subject_type="settlement",
        subject_id=report.id, dedupe_key=f"settlement:{report.id}:reported",
        actor_id=actor_id, amount=report.amount, occurred_on=report.occurred_on,
        metadata={"awaiting_confirmation": True},
    )
    return report


async def _resolve_report(
    db: AsyncSession,
    group_id: uuid.UUID,
    actor_id: uuid.UUID,
    settlement_id: uuid.UUID,
    action: str,
) -> Settlement:
    row = (
        await db.execute(
            select(Settlement)
            .where(Settlement.id == settlement_id, Settlement.group_id == group_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(status_code=404, detail="Payment report not found")
    expected = row.lender_id if action in {"confirm", "dispute"} else row.borrower_id
    if actor_id != expected:
        raise HTTPException(status_code=403, detail="Not authorized for this payment transition")
    if row.status == {"confirm": "confirmed", "dispute": "disputed", "cancel": "cancelled"}[action]:
        return row
    if row.status != "reported" or row.financial_effect_applied:
        raise PaymentConflict("This payment report is no longer pending")

    now = _now()
    if action == "confirm":
        current = await _obligation(db, group_id, row.borrower_id, row.lender_id)
        if current is None or current < row.amount:
            raise PaymentConflict(
                "The reported payment exceeds the current obligation; reconcile it explicitly"
            )
        await _apply_balance(db, group_id, row.borrower_id, row.lender_id, row.amount, 1)
        row.status = "confirmed"
        row.financial_effect_applied = True
        row.confirmed_at = now
        row.confirmed_by = actor_id
        event_type, suffix = "payment_confirmed", "confirmed"
    elif action == "dispute":
        row.status = "disputed"
        row.disputed_at = now
        row.disputed_by = actor_id
        event_type = "payment_disputed"
        suffix = "disputed"
    else:
        row.status = "cancelled"
        row.cancelled_at = now
        row.cancelled_by = actor_id
        event_type = "payment_cancelled"
        suffix = "cancelled"
    await db.flush()
    await record_activity(
        db, group_id=group_id, event_type=event_type, subject_type="settlement",
        subject_id=row.id, dedupe_key=f"settlement:{row.id}:{suffix}",
        actor_id=actor_id, amount=row.amount, occurred_on=row.occurred_on,
    )
    return row


async def confirm_payment(db: AsyncSession, group_id: uuid.UUID, actor_id: uuid.UUID, settlement_id: uuid.UUID) -> Settlement:
    return await _resolve_report(db, group_id, actor_id, settlement_id, "confirm")


async def dispute_payment(db: AsyncSession, group_id: uuid.UUID, actor_id: uuid.UUID, settlement_id: uuid.UUID) -> Settlement:
    return await _resolve_report(db, group_id, actor_id, settlement_id, "dispute")


async def cancel_payment_report(db: AsyncSession, group_id: uuid.UUID, actor_id: uuid.UUID, settlement_id: uuid.UUID) -> Settlement:
    return await _resolve_report(db, group_id, actor_id, settlement_id, "cancel")


async def request_correction(
    *,
    db: AsyncSession,
    group_id: uuid.UUID,
    actor_id: uuid.UUID,
    settlement_id: uuid.UUID,
    request: CorrectionCreate,
) -> SettlementCorrection:
    original = (
        await db.execute(
            select(Settlement)
            .where(Settlement.id == settlement_id, Settlement.group_id == group_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if original is None:
        raise HTTPException(status_code=404, detail="Settlement not found")
    if actor_id not in (original.borrower_id, original.lender_id):
        raise HTTPException(status_code=403, detail="Only involved parties may request a correction")
    if original.status in {"reported", "disputed", "cancelled"}:
        # Pending reports have no financial effect; a fresh accurate report is
        # safer than attaching a reversal to a payment that never applied.
        raise PaymentConflict("Cancel this pending report and create a corrected report instead")
    if not original.financial_effect_applied or original.status == "reversed":
        raise PaymentConflict("This settlement is not eligible for reversal")
    existing = (
        await db.execute(
            select(SettlementCorrection).where(
                SettlementCorrection.settlement_id == settlement_id,
                SettlementCorrection.requester_id == actor_id,
                SettlementCorrection.idempotency_key == request.idempotency_key,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        if existing.reason != request.reason:
            raise SettlementConflict("idempotency key was already used for another correction")
        return existing
    any_open = (
        await db.execute(
            select(SettlementCorrection).where(
                SettlementCorrection.settlement_id == settlement_id,
                SettlementCorrection.status.in_(["pending", "approved"]),
            )
        )
    ).scalar_one_or_none()
    if any_open is not None:
        raise PaymentConflict("A correction is already open or approved for this settlement")
    correction = SettlementCorrection(
        group_id=group_id,
        settlement_id=settlement_id,
        requester_id=actor_id,
        amount=original.amount,
        reason=request.reason,
        status="pending",
        idempotency_key=request.idempotency_key,
    )
    db.add(correction)
    await db.flush()
    await record_activity(
        db, group_id=group_id, event_type="correction_requested", subject_type="correction",
        subject_id=correction.id, dedupe_key=f"correction:{correction.id}:requested",
        actor_id=actor_id, amount=correction.amount,
        metadata={"settlement_id": str(settlement_id)},
    )
    return correction


async def approve_correction(
    db: AsyncSession, group_id: uuid.UUID, actor_id: uuid.UUID, correction_id: uuid.UUID
) -> SettlementCorrection:
    correction = (
        await db.execute(
            select(SettlementCorrection)
            .where(SettlementCorrection.id == correction_id, SettlementCorrection.group_id == group_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if correction is None:
        raise HTTPException(status_code=404, detail="Correction not found")
    if correction.approver_id is not None and correction.approver_id != actor_id:
        raise HTTPException(status_code=403, detail="Only the other party may approve")
    original = (
        await db.execute(
            select(Settlement).where(Settlement.id == correction.settlement_id).with_for_update()
        )
    ).scalar_one_or_none()
    if original is None or actor_id not in (original.borrower_id, original.lender_id) or actor_id == correction.requester_id:
        raise HTTPException(status_code=403, detail="Only the other party may approve")
    if correction.status == "approved":
        return correction
    if correction.status != "pending" or correction.amount != original.amount:
        raise PaymentConflict("This correction can no longer be approved")
    archived = await db.scalar(
        text('select archived_at from public."group" where id = :g'), {"g": group_id}
    )
    if archived is not None:
        raise PaymentConflict("Unarchive this group before approving a reversal")
    await _apply_balance(db, group_id, original.borrower_id, original.lender_id, original.amount, -1)
    correction.status = "approved"
    correction.approver_id = actor_id
    correction.resolved_at = _now()
    original.status = "reversed"
    original.reversal_correction_id = correction.id
    await db.flush()
    await record_activity(
        db, group_id=group_id, event_type="correction_approved", subject_type="correction",
        subject_id=correction.id, dedupe_key=f"correction:{correction.id}:approved",
        actor_id=actor_id, amount=correction.amount,
        metadata={"settlement_id": str(original.id), "reversal": True},
    )
    return correction


async def reject_correction(
    db: AsyncSession, group_id: uuid.UUID, actor_id: uuid.UUID, correction_id: uuid.UUID
) -> SettlementCorrection:
    correction = (
        await db.execute(
            select(SettlementCorrection)
            .where(SettlementCorrection.id == correction_id, SettlementCorrection.group_id == group_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if correction is None:
        raise HTTPException(status_code=404, detail="Correction not found")
    if correction.requester_id == actor_id:
        raise HTTPException(status_code=403, detail="Only the other party may reject a correction")
    original = (
        await db.execute(
            select(Settlement).where(Settlement.id == correction.settlement_id).with_for_update()
        )
    ).scalar_one_or_none()
    if original is None or actor_id not in (original.borrower_id, original.lender_id):
        raise HTTPException(status_code=403, detail="Only an involved party may reject a correction")
    if correction.status == "rejected":
        return correction
    if correction.status != "pending":
        raise PaymentConflict("This correction can no longer be rejected")
    correction.status = "rejected"
    correction.approver_id = actor_id
    correction.resolved_at = _now()
    await db.flush()
    await record_activity(
        db, group_id=group_id, event_type="correction_rejected", subject_type="correction",
        subject_id=correction.id, dedupe_key=f"correction:{correction.id}:rejected",
        actor_id=actor_id, amount=correction.amount,
        metadata={"settlement_id": str(original.id), "reversal": False},
    )
    return correction


async def list_group_settlements(
    group_id: uuid.UUID, db: AsyncSession, *, status: str | None = None
) -> list[Settlement]:
    stmt = select(Settlement).where(Settlement.group_id == group_id)
    if status:
        stmt = stmt.where(Settlement.status == status)
    result = await db.execute(stmt.order_by(Settlement.created_at.desc(), Settlement.id.desc()))
    return list(result.scalars().all())


async def list_corrections(group_id: uuid.UUID, db: AsyncSession) -> list[SettlementCorrection]:
    result = await db.execute(
        select(SettlementCorrection)
        .where(SettlementCorrection.group_id == group_id)
        .order_by(SettlementCorrection.created_at.desc(), SettlementCorrection.id.desc())
    )
    return list(result.scalars().all())
