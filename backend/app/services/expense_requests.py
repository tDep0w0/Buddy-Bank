"""Transaction-local expense creation replay protection."""

import hashlib
import json
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.schemas.expense import ExpenseCreate, ExpenseRead


class ExpenseRequestConflict(Exception):
    pass


def payload_hash(expense: ExpenseCreate) -> bytes:
    # Hash the validated, normalized wire shape. Preserve list order; replay
    # sends the original payload rather than reconstructing it from UI state.
    # Preserve the pre-010 digest for historical requests with no date.
    payload = expense.model_dump(mode="json")
    for key in ("occurred_on", "payers", "allocation_rule", "merchant", "receipt_summary"):
        if payload[key] is None:
            del payload[key]
    for item in payload.get("items") or []:
        for key in ("allocation_rule", "line_detail"):
            if item[key] is None:
                del item[key]
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(encoded.encode("utf-8")).digest()


async def load_replay(db: AsyncSession, actor: UUID, key: UUID, digest: bytes) -> ExpenseRead | None:
    row = (
        await db.execute(
            text("select payload_hash, response from public.expense_create_request "
                 "where actor_id = :actor and request_id = :key"),
            {"actor": actor, "key": key},
        )
    ).first()
    if row is None:
        return None
    if row.payload_hash != digest:
        raise ExpenseRequestConflict
    return ExpenseRead.model_validate(row.response)


async def save_replay(db: AsyncSession, actor: UUID, key: UUID, digest: bytes, result: ExpenseRead) -> None:
    row = await db.execute(
        text("insert into public.expense_create_request (actor_id, request_id, payload_hash, response) "
             "values (:actor, :key, :digest, cast(:response as jsonb)) "
             "on conflict (actor_id, request_id) do nothing returning request_id"),
        {"actor": actor, "key": key, "digest": digest, "response": result.model_dump_json()},
    )
    # Same-group requests already serialize at the group lock. A key reused
    # concurrently across groups rolls back the losing transaction in full.
    if row.scalar_one_or_none() is None:
        raise ExpenseRequestConflict
