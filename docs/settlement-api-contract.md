# Settlement API contract

Buddy-Bank records **offline** payments. It never initiates, verifies, or transfers
money through a bank, card, or wallet provider. A payment report has no financial
effect until the recipient explicitly confirms receipt.

All routes require a valid Supabase bearer token. The backend derives the actor
from the verified token; client-supplied borrower/actor fields are rejected.
Monetary values are JSON decimal strings with exact cent precision (for example
`"40.00"`). Extra body fields are rejected.

## Retired immediate write path

`POST /api/groups/{group_id}/settlements` is retained only to migrate old
clients. It returns:

```
410 Gone
{
  "detail": "Direct settlement recording is disabled. Use POST /payment-reports; the recipient must confirm the payment before balances change."
}
```

It performs **no** balance mutation. A borrower must never be able to erase a
debt merely by asserting that an offline payment happened. Legacy rows already
stored as applied settlements remain applied and are displayed as
`applied_legacy`; they are never relabelled as recipient-confirmed.

## Payment report lifecycle

### 1. Borrower reports

`POST /api/groups/{group_id}/payment-reports`

```json
{
  "lender_id": "11111111-1111-4111-8111-111111111111",
  "amount": "40.00",
  "idempotency_key": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  "payment_method": "cash",
  "note": "First part",
  "occurred_on": "2026-01-02"
}
```

`payment_method` is one of `cash`, `venmo`, `zelle`, `bank_transfer`, `other`.
`note` is at most 500 characters. `occurred_on` is a real calendar date in
`YYYY-MM-DD`. Metadata is informational bookkeeping, **not** proof of payment.

The authenticated borrower may report a full or partial amount up to the current
outstanding debt to that lender. The backend holds the group advisory lock,
reloads active membership and debts, reserves the amount, and writes the report
with status `reported`. Balances do **not** change.

Success: `200 OK` with a `SettlementRead`. The important fields are:

```json
{
  "id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  "group_id": "44444444-4444-4444-8444-444444444444",
  "borrower_id": "22222222-2222-4222-8222-222222222222",
  "lender_id": "11111111-1111-4111-8111-111111111111",
  "amount": "40.00",
  "status": "reported",
  "financial_effect_applied": false,
  "recorded_by": "22222222-2222-4222-8222-222222222222",
  "confirmed_by": null,
  "confirmed_at": null,
  "idempotency_key": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  "created_at": "2026-11-27T12:00:00Z"
}
```

### 2. Recipient confirms

`POST /api/groups/{group_id}/payment-reports/{settlement_id}/confirm`

Only the named lender may confirm a pending report for a current, open group.
Under the group lock the backend revalidates the still-outstanding debt and
applies equal and opposite balance deltas exactly once. The response is the
same DTO with `status: "confirmed"`, `financial_effect_applied: true`, and
`confirmed_by`/`confirmed_at` populated. Replaying confirmation returns the
stored confirmed row; it never applies the effect twice.

### 3. Recipient disputes / borrower cancels

- `POST /api/groups/{group_id}/payment-reports/{settlement_id}/dispute`
- `POST /api/groups/{group_id}/payment-reports/{settlement_id}/cancel`

Dispute is lender-only. Cancel is borrower-only and allowed only while the
report is still pending. Both are terminal, append-only state transitions with
`status: "disputed"` or `"cancelled"` and no balance change.

## Reads

- `GET /api/groups/{group_id}/payment-reports` — all reports for an authorized
  group, newest first; optional `status` query.
- `GET /api/groups/{group_id}/settlements` — confirmed, legacy, and reversed
  history for an authorized group.
- `GET /api/finance/payment-reports/incoming` — pending reports where the actor
  is the lender and an active group member. Includes `can_confirm: true`.
- `GET /api/finance/payment-reports/outgoing` — pending reports where the actor
  is the borrower and an active group member. Includes `can_cancel: true`.

Nonmembers receive `404`; archived groups cannot be written. Pending reports
are exposed by the finance endpoints but are never included in confirmed debt
summaries.

## Corrections

- `POST /api/groups/{group_id}/settlements/{settlement_id}/corrections`
  body: `{ "reason": "...", "idempotency_key": "..." }`
- `POST .../corrections/{correction_id}/approve` — other involved party only.
- `POST .../corrections/{correction_id}/reject` — other involved party only.

Either the borrower or lender may request a correction to a confirmed or
legacy-applied settlement. A pending correction is visible as pending approval;
approval appends a full reversal of the original payment and restores the exact
original debt under the group lock. Rejection is recorded as
`correction_rejected` and leaves financial history unchanged. Only one pending
and one approved correction may exist for a settlement. No settlement or
correction row is deleted.

## Activity

`GET /api/groups/{group_id}/activity?limit=50&cursor=...` and
`GET /api/finance/activity?limit=20&cursor=...` return append-only events:

`payment_reported`, `payment_confirmed`, `payment_disputed`,
`payment_cancelled`, `correction_requested`, `correction_approved`,
`correction_rejected`.

`GET /api/friends/{friend_id}/activity` returns events from shared groups for
an authorized friend, newest first. Deleted or unavailable subject records are
represented by their stable IDs, never fabricated amounts.

## Idempotency and errors

A client-generated UUID `idempotency_key` is unique within the group. Replaying
the same report or correction request with the same key returns the original
row. Reusing a key with a different lender, amount, or metadata returns `409`.
If a network response is uncertain, retry with the **same** key.

| Status | Meaning |
|---|---|
| `200` | Request accepted or exact idempotent replay. |
| `401` | Missing, invalid, or expired bearer token. |
| `403` | Actor is not an active group member or is not an authorized party. |
| `404` | Group/report/correction is unavailable to this actor. |
| `409` | Debt changed, amount exceeds outstanding debt, group archived, pending state conflict, duplicate confirmation, or idempotency-key mismatch. Nothing is written. |
| `410` | Retired immediate settlement endpoint. |
| `422` | Invalid UUID/body, extra field, self-payment, malformed decimal string, sub-cent value, invalid date, or empty reason. |
| `503` | Token verification temporarily unavailable. |

All financial mutations are atomic, group-scoped, and verified-actor only.
Pending reports do not count as settled debt and are never applied
automatically.
