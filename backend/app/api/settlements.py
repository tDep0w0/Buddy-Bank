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
from app.schemas.settlement import SettlementCreate, SettlementRead
from app.services.settlement import (
    SettlementConflict,
    SettlementLenderNotMember,
    SettlementNotOutstanding,
    SettlementSelfPayment,
    list_group_settlements,
    record_full_settlement,
)

router = APIRouter()


@router.post(
    "/{group_id}/settlements",
    response_model=SettlementRead,
    status_code=status.HTTP_200_OK,
)
async def create_settlement(
    group_id: uuid.UUID,
    request: SettlementCreate,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> SettlementRead:
    await acquire_financial_group_lock(db, group_id)
    member_ids = await locked_group_member_ids(db, group_id)
    if current_user.id not in member_ids:
        raise HTTPException(status_code=403, detail="Not authorized for this group")
    await require_group_open(db, group_id)
    if request.lender_id not in member_ids:
        raise HTTPException(status_code=403, detail="lender is not a member of this group")

    try:
        return await record_full_settlement(
            group_id=group_id,
            actor_id=current_user.id,
            request=request,
            db=db,
        )
    except SettlementSelfPayment as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except SettlementLenderNotMember as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except SettlementNotOutstanding as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except SettlementConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.get(
    "/{group_id}/settlements",
    response_model=list[SettlementRead],
)
async def get_settlement_history(
    group_id: uuid.UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[SettlementRead]:
    if not await is_group_member(db, current_user.id, group_id):
        raise HTTPException(status_code=404, detail="Settlement history not found")
    return await list_group_settlements(group_id, db)
