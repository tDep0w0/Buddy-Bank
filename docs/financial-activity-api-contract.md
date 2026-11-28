# Financial activity API contract

Financial activity is an append-only, deduplicated event log. Events are
written in the same database transaction as their causing mutation; retries
with the same dedupe key return the existing event. No historical event is
fabricated during migration 014–018.

## Endpoints

| Method | Path | Scope |
|---|---|---|
| `GET` | `/api/groups/{group_id}/activity?limit=50&cursor=...` | Active group member |
| `GET` | `/api/friends/{friend_id}/activity?limit=50` | Shared groups with an authorized friend |
| `GET` | `/api/finance/activity?limit=20&cursor=...` | Groups where the actor is an active member |

A row:

```json
{
  "id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  "group_id": "44444444-4444-4444-8444-444444444444",
  "group_name": "Weekend trip",
  "event_type": "payment_confirmed",
  "actor_id": "11111111-1111-4111-8111-111111111111",
  "actor_name": "Alice",
  "subject_type": "settlement",
  "subject_id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  "amount": "40.00",
  "occurred_on": "2026-01-02",
  "metadata": { "settlement_id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" },
  "created_at": "2026-11-27T12:00:00Z"
}
```

`limit` is clamped to `1..100`. `cursor` is the `created_at|id` pair of the last
seen row; results are ordered newest first by `(created_at, id)`. Invalid
cursors return an empty page rather than an error.

## Event types

`expense_created`, `expense_edited`, `expense_deleted`, `refund_recorded`,
`payment_reported`, `payment_confirmed`, `payment_disputed`,
`payment_cancelled`, `correction_requested`, `correction_approved`,
`correction_rejected`.

`actor_id` may be `null` for legacy or system-originated events. `amount` is a
Decimal string or `null`. Metadata is supplementary and never a substitute for
the authoritative expense, refund, settlement, or correction row. If the
underlying subject is unavailable, the UI displays the stable `subject_id` and
a neutral "record unavailable" label instead of inventing details.

The table has RLS enabled, no `anon`/`authenticated` write grants, and an
immutability trigger on update/delete. Pending reports are shown as pending
events and are never included in confirmed balance summaries.
