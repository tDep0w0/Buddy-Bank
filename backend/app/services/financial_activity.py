"""Append-only financial activity, written in the caller's transaction."""

from __future__ import annotations

import datetime
import uuid
from decimal import Decimal
from typing import Any, Mapping

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import FinancialActivity


async def record_activity(
    db: AsyncSession,
    *,
    group_id: uuid.UUID,
    event_type: str,
    subject_type: str,
    subject_id: uuid.UUID,
    dedupe_key: str,
    actor_id: uuid.UUID | None = None,
    amount: Decimal | None = None,
    occurred_on: datetime.date | None = None,
    metadata: Mapping[str, Any] | None = None,
) -> FinancialActivity:
    """Insert once; retries with the same dedupe key return the stored event."""

    existing = (
        await db.execute(
            select(FinancialActivity).where(FinancialActivity.dedupe_key == dedupe_key)
        )
    ).scalar_one_or_none()
    if existing is not None:
        return existing
    event = FinancialActivity(
        group_id=group_id,
        event_type=event_type,
        actor_id=actor_id,
        subject_type=subject_type,
        subject_id=subject_id,
        amount=amount,
        occurred_on=occurred_on,
        activity_metadata=dict(metadata or {}),
        dedupe_key=dedupe_key,
    )
    db.add(event)
    await db.flush()
    return event


async def list_activity(
    db: AsyncSession,
    group_id: uuid.UUID,
    *,
    subject_id: uuid.UUID | None = None,
    actor_id: uuid.UUID | None = None,
    limit: int = 50,
    cursor: str | None = None,
) -> list[dict[str, object]]:
    """Read events with stable ordering. Caller must authorize group access."""

    params: dict[str, object] = {"group_id": group_id, "limit": max(1, min(limit, 100))}
    where = "a.group_id = :group_id"
    if subject_id is not None:
        where += " and a.subject_id = :subject_id"
        params["subject_id"] = subject_id
    if actor_id is not None:
        where += " and a.actor_id = :actor_id"
        params["actor_id"] = actor_id
    if cursor:
        where += " and (a.created_at, a.id) < (:cursor_at, :cursor_id)"
        try:
            at, ident = cursor.split("|", 1)
            params["cursor_at"] = at
            params["cursor_id"] = uuid.UUID(ident)
        except (ValueError, TypeError):
            return []
    result = await db.execute(
        text(f"""
            select a.id, a.group_id, a.event_type, a.actor_id, u.realname as actor_name,
                   a.subject_type, a.subject_id, a.amount, a.occurred_on,
                   a.metadata, a.created_at
              from public.financial_activity a
              left join public."user" u on u.id = a.actor_id
             where {where}
             order by a.created_at desc, a.id desc
             limit :limit
        """),
        params,
    )
    return [dict(row) for row in result.mappings().all()]


async def list_shared_group_activity(
    db: AsyncSession, group_ids: list[uuid.UUID], *, limit: int = 50
) -> list[dict[str, object]]:
    """Merge the most recent events from already-authorized shared groups."""
    if not group_ids:
        return []
    result = await db.execute(text("""
        select a.id, a.group_id, a.event_type, a.actor_id, u.realname as actor_name,
               a.subject_type, a.subject_id, a.amount, a.occurred_on, a.metadata, a.created_at
          from unnest(cast(:groups as uuid[])) as groups(id)
          cross join lateral (
              select * from public.financial_activity a
               where a.group_id = groups.id
               order by a.created_at desc, a.id desc
               limit :limit
          ) a
          left join public."user" u on u.id = a.actor_id
         order by a.created_at desc, a.id desc
         limit :limit
        """), {"groups": group_ids, "limit": max(1, min(limit, 100))})
    return [dict(row) for row in result.mappings().all()]


async def list_user_activity(
    db: AsyncSession,
    actor: uuid.UUID,
    *,
    limit: int = 50,
    cursor: str | None = None,
) -> list[dict[str, object]]:
    """Recent events from groups where the actor is an active member."""

    params: dict[str, object] = {"actor": actor, "limit": max(1, min(limit, 100))}
    where = """exists (select 1 from public.user_group ug
                        where ug.group_id = a.group_id and ug.user_id = :actor and ug.active)"""
    if cursor:
        where += " and (a.created_at, a.id) < (:cursor_at, :cursor_id)"
        try:
            at, ident = cursor.split("|", 1)
            params["cursor_at"] = at
            params["cursor_id"] = uuid.UUID(ident)
        except (ValueError, TypeError):
            return []
    result = await db.execute(
        text(f"""
            select a.id, a.group_id, g.name as group_name, a.event_type, a.actor_id,
                   u.realname as actor_name, a.subject_type, a.subject_id,
                   a.amount, a.occurred_on, a.metadata, a.created_at
              from public.financial_activity a
              join public."group" g on g.id = a.group_id
              left join public."user" u on u.id = a.actor_id
             where {where}
             order by a.created_at desc, a.id desc
             limit :limit
        """),
        params,
    )
    return [dict(row) for row in result.mappings().all()]
