from fastapi import APIRouter, Depends
from starlette.concurrency import run_in_threadpool

from app.api.deps import AuthenticatedUser, get_current_user
from app.services.ai_service import analyze_receipt

router = APIRouter(tags=["receipts"])


@router.post("/")
async def get_receipt_analysis(
    image_url: str,
    _current_user: AuthenticatedUser = Depends(get_current_user),
):
    return await run_in_threadpool(analyze_receipt, image_url)
