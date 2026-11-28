# Settlement API contract

Settlements record an offline payment that group members say has happened. The
API never initiates or verifies a bank, card, or wallet transfer.

All routes require a valid Supabase bearer token. The backend derives the actor
from the verified token. Monetary values travel as JSON decimal strings with
exact cent precision; clients must not send JSON floating-point numbers.

## Record a full settlement

`POST /api/groups/{group_id}/settlements`

Request:

```json
{
  "lender_id": "22222222-2222-4222-8222-222222222222",
  "amount": "12.34",
  "idempotency_key": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
}
```

The authenticated user is the borrower. A borrower can settle only their full
current obligation to the stated lender. The backend reloads group membership
and balances under the shared group advisory lock, derives current debts from
those balances, and requires the amount to equal the current debt exactly.
There is no borrower ID, actor ID, partial payment, note, or transfer provider
field in the request. Extra fields are rejected.

Success returns `200 OK` with the recorded settlement:

```json
{
  "id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  "group_id": "44444444-4444-4444-8444-444444444444",
  "borrower_id": "22222222-2222-4222-8222-222222222222",
  "lender_id": "11111111-1111-4111-8111-111111111111",
  "amount": "12.34",
  "recorded_by": "22222222-2222-4222-8222-222222222222",
  "idempotency_key": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  "created_at": "2026-11-27T12:00:00Z"
}
```

`recorded_by` and `borrower_id` are always the authenticated user. The lender
must be a different member of the group and must be the current creditor in the
derived outstanding debt.

## Read settlement history

`GET /api/groups/{group_id}/settlements`

Any current group member can read the group's settlement history. Results are
ordered newest first and use the same DTO and Decimal-string amount format as
the write response. A nonmember receives `404` to avoid exposing whether the
group exists.

This endpoint returns only verified records written to `settlement`. Legacy
`debt.is_paid = true` rows are not converted or included here: the old schema
does not establish when payment happened or who recorded it. The debt screen
labels those rows separately and omits payment date and recorder information.

## Idempotency

`idempotency_key` is a client-generated UUID, unique within a group. Retrying
the same request with the same key returns the original response, including
after its debt has been cleared. Reusing that key with a different actor,
lender, or amount returns `409`. The key is persisted with the settlement and
checked while the group lock is held.

The frontend creates the key once when a borrower confirms a debt and keeps
that request intent for retries. If the response outcome is uncertain, retry
uses the same group, lender, Decimal string, and key.

## Authorization and errors

| Status | Meaning |
|---|---|
| `200` | Settlement recorded, or exact idempotent replay. |
| `401` | Missing, malformed, expired, or invalid bearer token. |
| `403` | Actor is not a member of the group, or lender is not a group member. |
| `404` | Settlement history requested by a nonmember. |
| `409` | No current debt to that lender, amount is stale or not the full debt, or the idempotency key was used for a different request. Nothing is written. |
| `422` | Invalid UUID/body, extra field, self-settlement, non-string amount, non-finite/nonpositive amount, sub-cent value, or amount outside `NUMERIC(12,2)`. |
| `503` | Supabase token verification is unavailable. |

Each settlement transaction revalidates group membership under the same group
advisory lock and ordered membership row locks used by expense mutations. It
then applies equal and opposite balance deltas, writes settlement history, and
rebuilds outstanding debts in the same database transaction. Expense totals
and expense allocations are unchanged.
