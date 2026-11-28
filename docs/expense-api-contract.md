# Expense API contract (FastAPI)

**Status:** authoritative contract for the Phase 4 expense backend. **Prepared only:** it
documents the implemented routes; it does not change frontend code, deploy RLS, or apply
remote migrations. The frontend still reads some financial tables directly through
Supabase; see `supabase/sql/004_expense_rls_grants_proposal.sql` for the prepared RLS and
grant review.

Base URL: `process.env.EXPO_PUBLIC_API_URL || http://localhost:8000/api`.
Router prefix: `/api/expenses`. All paths below are relative to that prefix.

## 1. Authentication

Every endpoint requires:

```http
Authorization: Bearer <Supabase access token>
```

Identity is derived only from `get_current_user()` in `backend/app/api/deps.py`, which
validates the token with `supabase.auth.get_user(token)`. No client-supplied user ID is
trusted as the caller. `created_by` is always written from the verified actor and must
never be present in a request body (`extra="forbid"`).

| Status | Meaning |
|---|---|
| `401` | Missing, malformed, invalid, expired, or unusable bearer token. |
| `503` | Auth service/network failure while validating the token; not an authorization decision. |

### Receipt endpoints (router prefix `/api/receipts`)

These use the same Bearer credential. They accept a durable object `path`, not a URL, and
verify group membership before touching storage or the AI provider. Authorization is
split by lifecycle stage:

| Method | Path | Success | Notes |
|---|---|---|---|
| `GET` | `/signed-url?group_id=<uuid>&path=<object-path>` | `200 { signedUrl, expiresIn }` | **Viewing an attached receipt.** Requires current group membership and an expense in that group referencing the exact path. Any current member may view it; object ownership is not required. Returns a fresh 300-second signed URL after path, size, MIME and real-byte checks. |
| `POST` | `/?group_id=<uuid>&path=<object-path>` | `200` AI JSON | **Analyzing/attaching an unbound receipt.** Requires group membership **and** object ownership, then sends only the freshly signed internal URL to OpenRouter. |

`403` means the caller is not a group member, the path belongs to another group, or an
unbound object is owned by someone else; `422` rejects arbitrary
URLs/traversal/invalid object names; `404` means the object is missing or the path is not
attached to an expense in the group. The backend never fetches a caller-supplied URL and
never persists signed/public URLs: the frontend converts historical URLs back to the
durable object path, and the signer regenerates a short-lived URL per authorized request.

## 2. Endpoints

| Method | Path | Success | Notes |
|---|---|---|---|
| `POST` | `/` | `200 ExpenseRead` | Create in the group from the request. Actor must be a member. |
| `GET` | `/{expense_id}` | `200 ExpenseRead` | Actor must be a member of the stored expense group. |
| `PUT` | `/{expense_id}` | `200 ExpenseRead` | Full replacement of mutable fields; actor must be the creator and a current member. |
| `DELETE` | `/{expense_id}` | `204` | No response body. Same creator/member checks as `PUT`. |

`expense_id` is a UUID path parameter. A malformed UUID is rejected by route validation
(`422`). A missing expense and an expense in a group the caller cannot access both return
the same generic `404 {"detail":"Expense not found"}`.

## 3. Request DTOs

### `ExpenseSplitCreate`

| Field | Type | Rules |
|---|---|---|
| `user_id` | UUID string | Must be a current member of `group_id`. |
| `amount` | decimal string | Positive, at most 2 decimal places, `0.01`–`9999999999.99`. |

### `ReceiptItemCreate`

| Field | Type | Rules |
|---|---|---|
| `name` | string | Non-empty. |
| `price` | decimal string | Positive, at most 2 decimal places, within range. |
| `splits` | `ExpenseSplitCreate[]` | Non-empty; unique `user_id`; sum must equal `price`. |

### `ExpenseCreate` (POST and PUT body)

| Field | Type | Rules |
|---|---|---|
| `payer_id` | UUID string | Required; independent of creator; must be a group member. |
| `group_id` | UUID string | Required on create. On PUT it must equal the stored group; reassignment is `403`. |
| `amount` | decimal string | Positive, at most 2 decimal places, `0.01`–`9999999999.99`. |
| `description` | string | Non-empty. |
| `category` | enum string | One of `general`, `fd`, `transport`, `shopping`, `entertainment`. |
| `splits` | `ExpenseSplitCreate[]` | Non-empty; unique `user_id`; sum must equal `amount`. Canonical allocation. |
| `items` | `ReceiptItemCreate[] \| null` | Optional. Each item must reconcile exactly; see §5. |
| `receipt_image_url` | string \| null | Optional durable private-object path `<group_id>/<uuid>.<ext>` (`jpg`/`jpeg`/`png`/`webp`), never a signed or public URL. |
| `created_by` | **forbidden** | Server-owned. Sending it makes the body invalid (`422`). |

Example:

```json
{
  "payer_id": "11111111-1111-4111-8111-111111111111",
  "group_id": "44444444-4444-4444-8444-444444444444",
  "amount": "12.34",
  "description": "shared taxi",
  "category": "transport",
  "splits": [
    { "user_id": "22222222-2222-4222-8222-222222222222", "amount": "5.00" },
    { "user_id": "33333333-3333-4333-8333-333333333333", "amount": "7.34" }
  ],
  "items": [
    {
      "name": "taxi",
      "price": "12.34",
      "splits": [
        { "user_id": "22222222-2222-4222-8222-222222222222", "amount": "5.00" },
        { "user_id": "33333333-3333-4333-8333-333333333333", "amount": "7.34" }
      ]
    }
  ],
  "receipt_image_url": null
}
```

## 4. Response DTOs

Pydantic v2 serializes every monetary `Decimal` as a **JSON string**. Do not parse these
values into JavaScript `number` and then perform arithmetic on them.

### `ExpenseSplitRead`

```json
{
  "id": "uuid",
  "expense_id": "uuid",
  "receipt_item_id": "uuid | null",
  "user_id": "uuid",
  "amount": "5.00",
  "created_at": "ISO-8601 datetime"
}
```

`receipt_item_id: null` means a canonical top-level split; otherwise it is an item split
attached to `receipt_item.id`.

### `ReceiptItemRead`

```json
{
  "id": "uuid",
  "expense_id": "uuid",
  "name": "string",
  "price": "12.34",
  "created_at": "ISO-8601 datetime",
  "splits": ["ExpenseSplitRead"]
}
```

### `ExpenseRead`

```json
{
  "id": "uuid",
  "payer_id": "uuid",
  "group_id": "uuid",
  "created_by": "uuid | null",
  "receipt_image_url": "string | null",
  "amount": "12.34",
  "description": "string",
  "category": "transport",
  "created_at": "ISO-8601 datetime",
  "splits": ["ExpenseSplitRead"],
  "items": ["ReceiptItemRead"]
}
```

`created_by: null` represents a legacy expense with unknown ownership. It is readable
through `GET` but immutable through `PUT`/`DELETE`.

## 5. Decimal transport and canonical splits

- Wire format for money is a decimal string with exactly two fractional digits; e.g.
  `"12.34"`, not `12.34`, and never a binary-float computation result.
- Backend validation rejects booleans, `NaN`, infinity, negative values, zero values for
  monetary fields, sub-cent precision, and values above `9999999999.99`. Very large
  exponent forms such as `1e26` are rejected as `422`, not a `500`.
- Persistent storage is `NUMERIC(12,2)` after prepared migration `002`; all accounting
  arithmetic uses `Decimal`, quantized with `ROUND_HALF_UP` to cents.
- **Top-level `splits` are canonical.** Accounting applies them exactly once. Item splits
  are detail/display allocations and must aggregate, per user, exactly to those top-level
  shares. The service does not apply both sets.
- `payer_id` need not appear in `splits`; the payer is credited the full amount and each
  allocated participant is debited. Balance deltas always sum to zero.
- Duplicate users are rejected in both top-level and item splits. Legacy expenses without
  top-level splits fail closed on update/delete rather than guessing an allocation.

### Frontend integer-cent strategy (recommended, not yet implemented)

1. Parse transport strings into integer cents (`BigInt` or a checked integer), e.g.
   `"12.34"` → `1234n`. Never use `Number(value) * 100`.
2. Do all allocation/sum/check work in integer cents; convert back with an explicit
   formatter (`cents / 100n`, sign, zero padding) when sending a request or showing a value.
3. Treat `frontend/src/types/database.ts` `number` fields as Supabase row transport only.
   They are not the FastAPI DTO types and must not be used for money arithmetic.
4. Use `getAuthHeaders(true)` for `POST`/`PUT` and `getAuthHeaders()` for `DELETE`.
   On `DELETE 204`, do not call `response.json()`.
5. Handle `401` (re-auth), `403` (membership/owner/participant), generic `404`, `409`
   (paid-debt conflict), and `422` (validation detail) explicitly.

## 6. Error semantics

All error bodies use FastAPI's `{"detail": ...}` shape. A `422` from Pydantic may contain
an array of validation issues; a `422` from an accounting/money service contains a string.

| Status | Detail / trigger | Client action |
|---|---|---|
| `401` | Missing/invalid bearer credentials. | Refresh or re-authenticate; do not retry with the same token. |
| `403` | `Not authorized for this group` (actor not a member). | Do not submit; user lacks access. |
| `403` | `Expense participant is not a member of this group` (`payer_id` or any split user). | Correct participant IDs. |
| `403` | `Only the expense creator may modify this expense` (non-creator or legacy `created_by IS NULL`). | Read-only for that expense. |
| `403` | `Cross-group expense reassignment is not allowed` (PUT body `group_id` differs from stored). | Keep the original group. |
| `404` | `Expense not found` for missing ID **or** inaccessible group. | Treat both as not visible; do not disclose existence. |
| `409` | Debt balance invariant failure during refresh. Legacy paid debt history does not block a current obligation after migration `007`. | Do not retry unchanged; the whole mutation was rolled back. Review the group's balance ledger first. |
| `422` | Schema/service validation: bad UUID, missing fields, extra `created_by`, bad enum, duplicate/invalid splits, unequal item/top-level allocations, invalid or overflowing money, cumulative balance overflow. | Fix the request; no financial write is committed. |
| `503` | Auth service unavailable during token validation. | Retry later; not an authorization failure. |

`DELETE` success is exactly `204` with an empty body. All other successful responses are
`200` with an `ExpenseRead` JSON object.

## 7. Direct Supabase access is outside this contract

`frontend/src/services/expense.ts`, `group.ts`, `balance.ts`, and `debt.ts` currently read
financial rows directly through PostgREST. Those reads are **not** protected by these
FastAPI guards. Before client release, deployed RLS and grants must be verified for
`expense`, `expense_split`, `receipt_item`, `user_group`, `debt`, and `group`; direct
writes must be revoked so `created_by` and balances cannot be assigned by a client. The
prepared proposal is `supabase/sql/004_expense_rls_grants_proposal.sql`. It has not been
applied to any remote database.

Derived member spend is repaired, if needed, by the separate transactional script
`supabase/sql/reconcile_user_group_expense.sql` before `002`. It writes only
`user_group.expense` from canonical top-level allocations and preserves expenses,
allocations, balances and debt rows; it does not apply the historical paid `70.00` debt
or create settlement events. The complete prepared order is `001`–`007`, with
`007_settlements.sql` supplied by Codex for the Phase 5 settlement decision. No script
has been applied to live Supabase.
## Phase 7 API additions

- `POST /api/expenses/` accepts `Idempotency-Key: <UUID>`. After migration 009, the same actor/key with the same validated body returns the original response; a different body returns `409`. Existing unkeyed calls are not replay-safe. Replays require current group membership.
- `ExpenseRead.revision` is an opaque server-issued snapshot revision. Pass `If-Match: "<revision>"` on PUT to reject a stale edit with `412`. Omission of the header retains legacy serial write behavior.
- On PUT, omit `receipt_image_url` to keep the attached path, pass `null` to detach it, or pass a different private path to replace it. New attachments require object ownership and matching image data. A retained attachment is not reprocessed by AI. Existing itemized edits using `If-Match` must keep item allocations rather than replace them with a manual split.

## Phase 9 API additions

All Phase 7 rules above remain in force. New fields are optional; older
single-payer clients keep their previous behavior. Every monetary value is a
two-decimal string and every mutation remains serialized by the group lock.

### Expense rules and multiple payers

`ExpenseCreate`/`ExpenseRead` add:

- `payers: [{user_id, amount}]` — authoritative credits. Their exact sum is
  `amount`. `payer_id` remains a display alias and is seeded from the first
  contribution. A payer need not consume any share.
- `allocation_rule: {mode, weights}` — `equal` (all weights `1`), `percentage`
  (positive integer basis points summing to `10000`), or `shares` (positive
  integers, maximum `1000000`). `quantity` is available on item rules when a
  receipt line records a positive integer quantity; assigned units must sum to
  that quantity. Calculated rules may allocate zero cents to a participant.
- `merchant`, `receipt_summary`; `ExpenseRead` also returns `refunded_amount`.
- `ReceiptItemCreate/Read.line_detail` stores the raw receipt line
  (`quantity`, `unit_price`, `line_total` net of item discount, `discount`).

Allocation uses arbitrary-precision integer cents with largest remainder and
lexical user-ID ties. Item splits must aggregate exactly to the top-level
shares; accounting applies only the top-level shares. Itemized expenses reject
a top-level `allocation_rule`.

### Structured receipt analysis

`POST /api/receipts/?group_id=<uuid>&path=<object-path>&version=1` returns a
strict `version: 1` extraction. It uses the same Bearer/group/ownership guards
as the legacy endpoint. `version` is an integer query parameter; any value
other than `1` returns `422`. Provider timeout returns `504`; an incomplete,
redirected or malformed extraction returns `502`; both messages direct the
client to retry or enter values manually. The client must present extracted
values as editable suggestions, never as authoritative ledger values.

`ReceiptSummary` is a separate, user-confirmed ledger object:

```json
{
  "version": 1,
  "source": "manual | scan",
  "currency": "USD",
  "subtotal": "45.00",
  "tax": "3.15",
  "tip": "9.00",
  "fees": "0.00",
  "discount": "0.00",
  "extracted_total": "57.15",
  "confirmed_total": "57.15"
}
```

The server recomputes payable cents from every `line_detail`: net line totals
must equal `subtotal`; receipt discount is allocated first; tax, fees and tip
are then allocated on post-discount lines. The computed grand total must equal
`confirmed_total` exactly and each supplied item `price` must equal its
computed payable. A mismatch is rejected with `422`; no balancing item is
invented. Non-USD receipt suggestions must be corrected or entered manually.

### Refunds

| Method | Path | Success | Notes |
|---|---|---|---|
| `GET` | `/{expense_id}/refunds` | `200 RefundRead[]` | Any current group member; append-only history. |
| `POST` | `/{expense_id}/refunds` | `200 RefundRead` | Known expense creator only. Requires `Idempotency-Key: <UUID>` and `If-Match: "<revision>"`. |

Request body:

```json
{
  "occurred_on": "2025-01-01",
  "note": "Optional note",
  "recipients": [{ "user_id": "uuid", "amount": "2.00" }]
}
```

Each recipient must be an original payer with enough remaining contribution.
Participant shares are reduced proportionally to the remaining unreversed
shares. The balance delta is `−cash returned + share reduced`; prior
settlements remain applied. A different body with a reused key returns `409`,
exact replay returns the original `200`, and a stale revision returns `412`.
After a refund the original expense cannot be edited or deleted (`409`).
A non-creator receives `403`; an archived group rejects the write before
accounting. History rows
are protected by PostgreSQL triggers and contain actor, date, note, request
fingerprint, recipients and immutable reductions.
