"""Append-only refund accounting; callers hold the expense group's write locks."""
import hashlib
import json
from collections import defaultdict
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.schemas.refund import RefundCreate, RefundRead
from app.services.accounting import ExpenseContribution, ExpenseValidationError
from app.services.allocation import allocate, cents, money
from app.services.balance import apply_expense
from app.services.debt import DebtBalanceInvariantError, refresh_debt
from app.services.financial_activity import record_activity


def fingerprint(expense_id: UUID, data: RefundCreate) -> bytes:
    payload = data.model_dump(mode="json")
    payload["recipients"].sort(key=lambda row: row["user_id"])
    payload["expense_id"] = str(expense_id)
    return hashlib.sha256(json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()).digest()


async def _history(db, predicate, params):
    # Only internal constant predicates are passed; all values are bound.
    rows = (await db.execute(text(f"""
        select r.id, r.expense_id, r.actor_id, r.amount, r.occurred_on, r.note, r.created_at, r.payload_hash,
               a.user_id, a.amount as allocation_amount, a.recipient
        from public.expense_refund r join public.expense_refund_allocation a on a.refund_id = r.id
        where {predicate}
        order by r.created_at, r.id, a.user_id
    """), params)).mappings()
    history = {}
    for row in rows:
        refund, _ = history.setdefault(row["id"], (
            {**{key: row[key] for key in ("id", "expense_id", "actor_id", "amount", "occurred_on", "note", "created_at")},
             "recipients": [], "reductions": []}, row["payload_hash"]))
        refund["recipients" if row["recipient"] else "reductions"].append(
            {"user_id": row["user_id"], "amount": row["allocation_amount"]})
    return [(RefundRead.model_validate(refund), digest) for refund, digest in history.values()]


async def read_refunds(db: AsyncSession, expense_id: UUID) -> list[RefundRead]:
    return [result for result, _ in await _history(db, "r.expense_id = :expense", {"expense": expense_id})]


async def refuse_refunded_mutation(db: AsyncSession, expense_id: UUID):
    if await db.scalar(text("select exists(select 1 from public.expense_refund where expense_id = :expense)"), {"expense": expense_id}):
        raise DebtBalanceInvariantError("An expense with refund history cannot be edited or deleted.")


async def replay_refund(db, actor, key, digest):
    rows = await _history(db, "r.actor_id = :actor and r.request_id = :key", {"actor": actor, "key": key})
    if rows:
        result, saved_digest = rows[0]
        if saved_digest != digest:
            raise DebtBalanceInvariantError("This refund key was already used for a different request.")
        return result
    return None


def calculate_reductions(original, refunds, recipients):
    cash = defaultdict(int, {row.user_id: cents(row.amount) for row in original.payers})
    shares = {row.user_id: cents(row.amount) for row in original.allocations}
    for refund in refunds:
        for row in refund.recipients:
            cash[row.user_id] -= cents(row.amount)
        for row in refund.reductions:
            shares[row.user_id] -= cents(row.amount)
    for row in recipients:
        if cents(row.amount) > cash[row.user_id]:
            raise ExpenseValidationError("Refund exceeds this original payer's remaining contribution.")
    total = sum(cents(row.amount) for row in recipients)
    if total > sum(shares.values()) or any(value < 0 for value in shares.values()):
        raise ExpenseValidationError("Refund exceeds the remaining expense amount.")
    weights = {user: value for user, value in shares.items() if value > 0}
    return {user: money(value) for user, value in allocate(total, weights).items() if value}


async def record_refund(db, expense_id, actor, key, digest, data: RefundCreate):
    from app.services.expense import _contribution_from_stored, _load_expense, _require_historical_participants_active

    expense = await _load_expense(expense_id, db)
    await _require_historical_participants_active(db, expense)
    original = _contribution_from_stored(expense)
    recipients = sorted(data.recipients, key=lambda row: row.user_id)
    reductions = calculate_reductions(original, await read_refunds(db, expense_id), recipients)
    amount = sum(row.amount for row in recipients)
    reversal = ExpenseContribution.from_request(original.group_id, recipients[0].user_id, amount,
        list(reductions.items()), payers=[(row.user_id, row.amount) for row in recipients])
    parent = (await db.execute(text("""
        insert into public.expense_refund(expense_id, actor_id, request_id, payload_hash, amount, occurred_on, note)
        values (:expense, :actor, :key, :digest, :amount, :day, :note)
        on conflict (actor_id, request_id) do nothing returning id, created_at
    """), dict(expense=expense_id, actor=actor, key=key, digest=digest, amount=amount,
               day=data.occurred_on, note=data.note))).first()
    if parent is None:
        raise DebtBalanceInvariantError("This refund key was already used for a different request.")
    await db.execute(text("""
        insert into public.expense_refund_allocation(refund_id, recipient, user_id, amount)
        values (:id, :recipient, :user, :amount)
    """), [dict(id=parent.id, recipient=True, user=row.user_id, amount=row.amount) for row in recipients] +
        [dict(id=parent.id, recipient=False, user=user, amount=value) for user, value in sorted(reductions.items())])
    await apply_expense(original.group_id, reversal.member_expenses(sign=-1), db)
    await refresh_debt(original.group_id, db)
    await record_activity(
        db, group_id=original.group_id, event_type="refund_recorded",
        subject_type="refund", subject_id=parent.id,
        dedupe_key=f"refund:{parent.id}:recorded", actor_id=actor, amount=amount,
        occurred_on=data.occurred_on, metadata={"expense_id": str(expense_id)},
    )
    return RefundRead(id=parent.id, expense_id=expense_id, actor_id=actor, amount=amount,
        created_at=parent.created_at, occurred_on=data.occurred_on, note=data.note, recipients=recipients,
        reductions=[{"user_id": user, "amount": value} for user, value in sorted(reductions.items())])
