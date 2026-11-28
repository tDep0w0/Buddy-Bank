# Financial activity specification (Phase 10)

## Model

`public.financial_activity` is append-only:

- `id`, `group_id`, `event_type`, `actor_id` (nullable for legacy/unknown),
  `subject_type`, `subject_id`, `amount` (`NUMERIC(12,2)`, nullable),
  `occurred_on` (nullable), `metadata` (`jsonb`), `created_at`, `dedupe_key`.
- `dedupe_key` is globally unique. Producers derive it from the immutable
  mutation identity, e.g. `expense:<id>:revision:<n>` or
  `payment:<id>:confirmed`.
- Events are inserted in the same transaction as the financial mutation; failed
  mutations leave no event. Idempotent replays resolve to the stored record and
  never insert a second event.
- No UPDATE/DELETE grant or trigger path exists for application roles.

## Event types

`expense_created`, `expense_updated`, `expense_deleted`, `expense_reversed`,
`refund_recorded`, `payment_reported`, `payment_confirmed`, `payment_disputed`,
`payment_cancelled`, `correction_requested`, `correction_approved`,
`settlement_reversed`. Legacy summaries use `legacy_record` from the underlying
record tables; migration does not invent actors or timestamps.

## Rendering rules

- Description includes actor name only when authorized and known; otherwise
  “A prior member” or “Historical record”.
- Amounts are decimal strings converted once at the boundary to integer cents
  for display.
- Reported payments are explicitly labelled “awaiting confirmation” and never
  counted as settled.
- Deleted expense subjects retain their event; navigation is omitted when the
  record no longer exists.
- Order: `created_at DESC, id DESC`; API supports cursor/limit pagination.
- Group views require active membership or documented historical access;
  friend-filtered views add a friendship/shared-group check. No cross-group
  leakage.

## Transactions and tests

Tests assert event presence after create/edit/delete/refund/report/confirm/
dispute/cancel/reversal, absence after failed mutations, no duplicate on retry,
stable ordering at page boundaries, cross-group denial, friend filtering, and
historical rows without known actors.
