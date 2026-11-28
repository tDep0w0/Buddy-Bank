from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthenticatedUser, get_current_user
from app.api.expense_guards import (
    acquire_financial_group_lock,
    is_group_member,
    locked_group_member_ids,
    require_group_open,
)
from app.db.deps import get_db
from app.schemas.phase10 import ActivityRead
from app.schemas.settlement import (
    CorrectionCreate,
    CorrectionRead,
    PaymentReportCreate,
    SettlementCreate,
    SettlementRead,
)
from app.services.financial_activity import list_activity
from app.services.settlement import (
    PaymentConflict,
    SettlementConflict,
    SettlementLenderNotMember,
    SettlementNotOutstanding,
    SettlementSelfPayment,
    approve_correction,
    cancel_payment_report,
    confirm_payment,
    dispute_payment,
    list_corrections,
    list_group_settlements,
    reject_correction,
    report_payment,
    request_correction,
)

router = APIRouter()


async def _prepare_write(
    db: AsyncSession, group_id: uuid.UUID, actor_id: uuid.UUID
) -> set[uuid.UUID]:
    await acquire_financial_group_lock(db, group_id)
    members = await locked_group_member_ids(db, group_id)
    if actor_id not in members:
        raise HTTPException(status_code=403, detail="Not authorized for this group")
    await require_group_open(db, group_id)
    return members


def _map_errors(exc: Exception) -> HTTPException:
    if isinstance(exc, SettlementSelfPayment):
        return HTTPException(status_code=422, detail=str(exc))
    if isinstance(exc, (SettlementLenderNotMember,)):
        return HTTPException(status_code=403, detail=str(exc))
    if isinstance(exc, (SettlementNotOutstanding, SettlementConflict, PaymentConflict)):
        return HTTPException(status_code=409, detail=str(exc))
    raise exc


async def _read_guard(
    db: AsyncSession, group_id: uuid.UUID, actor_id: uuid.UUID
) -> None:
    if not await is_group_member(db, actor_id, group_id):
        raise HTTPException(status_code=404, detail="Group financial history not found")


@router.post("/{group_id}/settlements", status_code=status.HTTP_410_GONE)
async def create_settlement(
    group_id: uuid.UUID,
    request: SettlementCreate,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Retired write path.

    The historical endpoint is kept only so old clients receive a precise
    migration message. A borrower must never be able to erase their own debt by
    asserting an offline payment; use ``POST /payment-reports`` and let the
    recipient confirm once under the group lock.
    """

    await _read_guard(db, group_id, current_user.id)
    raise HTTPException(
        status_code=status.HTTP_410_GONE,
        detail=(
            "Direct settlement recording is disabled. Use POST /payment-reports; "
            "the recipient must confirm the payment before balances change."
        ),
    )


@router.get("/{group_id}/settlements", response_model=list[SettlementRead])
async def get_settlement_history(
    group_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[SettlementRead]:
    await _read_guard(db, group_id, current_user.id)
    return await list_group_settlements(group_id, db)


@router.post(
    "/{group_id}/payment-reports",
    response_model=SettlementRead,
    status_code=status.HTTP_200_OK,
)
async def create_payment_report(
    group_id: uuid.UUID,
    request: PaymentReportCreate,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> SettlementRead:
    await _prepare_write(db, group_id, current_user.id)
    try:
        return await report_payment(
            group_id=group_id, actor_id=current_user.id, request=request, db=db
        )
    except (SettlementSelfPayment, SettlementLenderNotMember, SettlementNotOutstanding,
            SettlementConflict, PaymentConflict) as exc:
        raise _map_errors(exc) from exc


@router.get("/{group_id}/payment-reports", response_model=list[SettlementRead])
async def get_payment_reports(
    group_id: uuid.UUID,
    status_filter: str | None = None,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[SettlementRead]:
    await _read_guard(db, group_id, current_user.id)
    return await list_group_settlements(group_id, db, status=status_filter)


@router.post(
    "/{group_id}/payment-reports/{settlement_id}/confirm",
    response_model=SettlementRead,
)
async def confirm_report(
    group_id: uuid.UUID,
    settlement_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> SettlementRead:
    await _prepare_write(db, group_id, current_user.id)
    try:
        return await confirm_payment(db, group_id, current_user.id, settlement_id)
    except PaymentConflict as exc:
        raise _map_errors(exc) from exc


@router.post(
    "/{group_id}/payment-reports/{settlement_id}/dispute",
    response_model=SettlementRead,
)
async def dispute_report(
    group_id: uuid.UUID,
    settlement_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> SettlementRead:
    await _prepare_write(db, group_id, current_user.id)
    try:
        return await dispute_payment(db, group_id, current_user.id, settlement_id)
    except PaymentConflict as exc:
        raise _map_errors(exc) from exc


@router.post(
    "/{group_id}/payment-reports/{settlement_id}/cancel",
    response_model=SettlementRead,
)
async def cancel_report(
    group_id: uuid.UUID,
    settlement_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> SettlementRead:
    await _prepare_write(db, group_id, current_user.id)
    try:
        return await cancel_payment_report(db, group_id, current_user.id, settlement_id)
    except PaymentConflict as exc:
        raise _map_errors(exc) from exc


@router.post(
    "/{group_id}/settlements/{settlement_id}/corrections",
    response_model=CorrectionRead,
)
async def create_correction(
    group_id: uuid.UUID,
    settlement_id: uuid.UUID,
    request: CorrectionCreate,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> CorrectionRead:
    await _prepare_write(db, group_id, current_user.id)
    try:
        return await request_correction(
            db=db, group_id=group_id, actor_id=current_user.id,
            settlement_id=settlement_id, request=request,
        )
    except (SettlementConflict, PaymentConflict) as exc:
        raise _map_errors(exc) from exc


@router.get(
    "/{group_id}/settlements/{settlement_id}/corrections",
    response_model=list[CorrectionRead],
)
async def get_corrections(
    group_id: uuid.UUID,
    settlement_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[CorrectionRead]:
    await _read_guard(db, group_id, current_user.id)
    all_rows = await list_corrections(group_id, db)
    return [row for row in all_rows if row.settlement_id == settlement_id]


@router.post(
    "/{group_id}/settlements/{settlement_id}/corrections/{correction_id}/approve",
    response_model=CorrectionRead,
)
async def approve_settlement_correction(
    group_id: uuid.UUID,
    settlement_id: uuid.UUID,
    correction_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> CorrectionRead:
    await _prepare_write(db, group_id, current_user.id)
    correction = await approve_correction(db, group_id, current_user.id, correction_id)
    if correction.settlement_id != settlement_id:
        raise HTTPException(status_code=404, detail="Correction not found")
    return correction


@router.post(
    "/{group_id}/settlements/{settlement_id}/corrections/{correction_id}/reject",
    response_model=CorrectionRead,
)
async def reject_settlement_correction(
    group_id: uuid.UUID,
    settlement_id: uuid.UUID,
    correction_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> CorrectionRead:
    await _prepare_write(db, group_id, current_user.id)
    correction = await reject_correction(db, group_id, current_user.id, correction_id)
    if correction.settlement_id != settlement_id:
        raise HTTPException(status_code=404, detail="Correction not found")
    return correction


@router.get("/{group_id}/activity", response_model=list[ActivityRead])
async def get_group_activity(
    group_id: uuid.UUID,
    limit: int = 50,
    cursor: str | None = None,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ActivityRead]:
    await _read_guard(db, group_id, current_user.id)
    return await list_activity(db, group_id, limit=limit, cursor=cursor)
