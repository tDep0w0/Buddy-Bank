from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthenticatedUser, get_current_user
from app.db.deps import get_db
from app.schemas.phase10 import ActivityRead, PaymentReportItem
from app.services.finance import payment_reports_for_user
from app.services.financial_activity import list_user_activity

router = APIRouter(tags=["finance"])


@router.get("/payment-reports/incoming", response_model=list[PaymentReportItem])
async def incoming_reports(
    actor: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[PaymentReportItem]:
    return await payment_reports_for_user(db, actor.id, "incoming")


@router.get("/payment-reports/outgoing", response_model=list[PaymentReportItem])
async def outgoing_reports(
    actor: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[PaymentReportItem]:
    return await payment_reports_for_user(db, actor.id, "outgoing")


@router.get("/activity", response_model=list[ActivityRead])
async def recent_activity(
    limit: int = 20,
    cursor: str | None = None,
    actor: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ActivityRead]:
    return await list_user_activity(db, actor.id, limit=limit, cursor=cursor)
