# Phase 10 design — friends, settlements and financial activity

Status: **IMPLEMENTED DESIGN / LOCAL REHEARSAL TARGET**. No hosted Supabase
mutation is authorized. This document is written before any Phase 10 financial
schema change. It is the authority for the ambiguous product choices in the
Phase 10 request; changes require an owner decision and a new commit.

Base: `f9a6371` on `feat/product-completion`, after the Phase 9 receipt-parity
repair. Historical migrations `001`–`013` are never rewritten. The known
`$236.00` derived discrepancy and `$70.00` paid debt are left untouched.

## 1. Separate concepts

Phase 10 deliberately keeps six different records distinct. A screen may show
them together, but no service may overwrite one with another.

| Concept | Source of truth | Mutability | Effect on confirmed balance |
| --- | --- | --- | --- |
| Expense accounting | `expense`, `expense_split`, payer contributions, item rules, append-only `expense_refund` | Creator-owned edit with revision; refunds append corrections; deletes reverse exactly | Signed balance deltas under the group lock |
| Outstanding debt relationship | Derived `compute_debt_obligations()` from zero-sum `user_group.balance`; unpaid `debt` rows are a disposable projection | Rebuilt after each applied mutation; legacy `is_paid` rows are retained | It is a view of balance, not a payment |
| Reported offline payment | `settlement` row with `status='reported'` and `financial_effect_applied=false` | Borrower may cancel while reported; recipient may confirm or dispute | **None** while reported |
| Confirmed / disputed payment | Same row after an atomic recipient transition; confirmed rows may be reversed only through a linked correction | Status transitions are one-way except documented correction; no in-place amount edits | Confirm applies the exact inverse of the debt once; dispute/cancel do not |
| Settlement correction event | `settlement_correction` row linked to the original applied settlement | Append-only request and approval; full reversal only | Applies the exact inverse of the original settlement once |
| Financial activity history | Append-only `financial_activity` rows written in the same transaction as the mutation | Never updated or deleted by application code | Descriptive only; never a balance source |

A displayed gross/net amount is informational aggregation of *unpaid* debt
rows. It is never a settlement and never moves money.

## 2. Current friendship architecture

- `public.friend` stores a canonical unordered pair (`user1_id < user2_id`).
  Pair uniqueness is structural; there is no self-pair.
- `public.friend_request` currently has only `(sender_id, receiver_id,
  created_at)`. Its presence means pending; acceptance inserts `friend` and
  deletes the request. The client performs check-then-insert writes and the
  hardened `accept_friend_request(uuid, uuid)` RPC derives the actor from
  `auth.uid()` but still uses the old delete-on-accept model.
- `backend/app/api/friends.py` exposes only `GET /financial-summary`.
- `frontend/src/services/friend.ts` sends and reads requests directly through
  Supabase; it has a reverse-request predicate that compares `receiver_id` to
  itself. Reported friendship status can therefore be stale or wrong.
- There is no backend outgoing list, sender cancellation, decline, removal,
  badge, or request status.

## 3. Friend request lifecycle (E01–E03, E09)

Migration `014_friendship_lifecycle.sql` adds:

- `friend_request.status` (`pending`, `accepted`, `declined`, `cancelled`,
  `revoked` for a reciprocal superseded request), `resolved_at`, `resolved_by`,
  and sender `idempotency_key`.
- A self-request `CHECK`.
- A partial unique index on the unordered pair where `status='pending'`, so
  reciprocal pending requests cannot coexist.
- A unique `(sender_id, idempotency_key)` key for safe retries.
- A hardened `accept_friend_request(p_sender_id uuid)` overload that derives the
  actor from `auth.uid()`, locks the unordered pair, sets `status='accepted'`,
  inserts the canonical friendship, and resolves any remaining opposite-direction
  request as `revoked`. Legacy two-argument RPCs are revoked from all API roles.

State transitions:

```
                 accept (receiver)      ┌──────────── accepted ─────────────┐
send ──> pending ─┼─ decline (receiver) └── no further request transitions ─┤
                 ├─ cancel (sender)                                      ├─ friend removed (either party)
                 └─ superseded by reciprocal request ──> revoked          │
                                                                        └── new request allowed
```

All transitions are performed by the backend under a transaction-scoped
advisory lock derived from the canonical unordered pair plus `FOR UPDATE` on
the request row. Repeated accept/decline/cancel is idempotent when the actor
and target match; a stale request returns `409` rather than a fabricated
success. Only the receiver can accept/decline; only the sender can cancel;
either friendship participant can remove the friendship. Friendship removal
 deletes only `public.friend` rows: expenses, settlements, refunds, debts,
 group memberships and direct groups are untouched. A new request is allowed
 immediately after removal.

Badge count = `count(*)` of `status='pending' AND receiver_id = actor`. The
frontend refreshes it on focus, after each friendship mutation, on successful
sync events and on account switch. There is no claim of a realtime subscription.

## 4. Direct-expense group model (E07)

Migration `015_direct_expense_context.sql` adds `group.direct_pair_low` and
`group.direct_pair_high` (`NULL` for ordinary groups, low `< high` when present),
a unique key on the pair, and a trigger that restricts membership and lifecycle
operations for direct groups.

- One canonical *direct context* exists per unordered friend pair. Concurrent
  creation serializes on the pair lock and the unique key; the loser receives
  the existing group.
- Creating a **new** direct context requires an accepted friendship. This is the
  explicit exception to ordinary invitation-only group creation: accepting a
  friendship is consent to a two-person financial context only, not to arbitrary
  group management by either party.
- Removing friendship preserves the direct group, all financial history and
  outstanding debt. Existing obligations can be settled; a *new* direct context
  cannot be created until friendship is re-established. The unique pair key
  prevents duplicates even then.
- Exactly the two named users may be members. A trigger rejects any insert,
  delete or membership-field update that would introduce a third member,
  change the pair, or deactivate only one member while an unresolved balance
  exists. Ordinary group settings/archive rules continue to apply; ordinary
  group-edit RPCs cannot transform a direct group.
- The creator is `owner_id`; the other participant is `admin`. Both may create
  expenses and record/confirm payments. Both are verified against group
  membership on every financial endpoint.

## 5. Friend aggregation and full debt graph (E04–E06, F02, F03)

`GET /api/friends/{friend_id}/detail` and `GET /api/financial-summary` use the
canonical unpaid debt projection (never a user's net group balance alone):

- For each authorized shared group, find directed obligations where the actor
  or friend is borrower and the other is lender.
- `you_owe`, `owed_to_you` and `net = owed_to_you - you_owe` are computed with
  `Decimal` and returned as decimal strings.
- Mutual obligations across groups remain separate group rows. The net value
  is informational and never becomes a generated settlement.
- Archived groups remain visible for historical debts; only open groups accept
  new financial mutations. Inactive membership is historical access, not a
  write capability.
- `GET /api/groups/{group_id}/debts` lists every outstanding obligation in a
  group the actor can read, with `can_record` true only for the borrower.
  Legacy `is_paid` rows are excluded from current debt and explicitly marked
  as history in the UI.

`GET /api/financial-summary` is one SQL snapshot with one row per unpaid debt
edge and optional group breakdown. It deduplicates direct groups by group ID,
excludes unauthorized groups, and never aggregates currencies other than USD.

## 6. Partial settlement accounting (F01, F04, F05)

The earlier immediate `POST /api/groups/{group_id}/settlements` write path was
found to let a borrower erase their own debt by assertion and is therefore
retired with HTTP `410 Gone`. The only ordinary new-payment path is
`POST .../payment-reports` followed by the recipient's
`POST .../payment-reports/{id}/confirm`; the report reserves the amount and the
confirmation applies the signed delta once under the group lock. Legacy applied
rows are preserved as `applied_legacy` with unknown confirmation metadata.

Validation, all under the group advisory lock and ordered membership row locks:

1. actor is a verified, active member; borrower is the actor;
2. lender is a distinct active member;
3. group is open;
4. amount is a strict decimal string with exactly two decimals, > 0, <= the
   freshly computed canonical obligation;
5. idempotency key is stable for one logical request; a replay with a different
   payload is `409`.

Applying an amount `a` to borrower `B` / lender `L` uses the existing signed
delta `{B: +a, L: -a}`, `assert_zero_sum`, `apply_expense`, then
`refresh_debt`. Partial payment leaves the remaining obligation to debt
recomputation; in multi-member groups the greedy simplification may legitimately
create different edges.

Metadata is informational only: `payment_method` from
`cash|venmo|zelle|bank_transfer|other`, `note` (max 500 chars), and optional
`occurred_on` (`YYYY-MM-DD`, nullable). `created_at` remains the bookkeeping
record time. Unknown historical dates stay `NULL` and display as “date unknown”.
No provider integration, banking credentials, or transfer verification exists.

## 7. Confirmation state machine (F07)

```
             ┌── dispute (recipient) ──> disputed ──> replace with new report
report ─> reported ─┤
             ├── cancel (borrower) ───> cancelled
             └── confirm (recipient) ─> confirmed (financial effect applied once)
                                          └── approved correction ─> reversed
legacy applied settlement ──> applied_legacy (financial effect preserved; confirmation unknown)
```

- A reported payment changes **no confirmed balance**. It reserves an amount
  tracked separately: sum of reported payments for a pair must be <= that
  pair's current canonical obligation at report time. This prevents duplicate
  or cumulative reservations from exceeding the debt.
- Only the intended recipient may confirm or dispute. Group owner/admin does
  not confer confirmation authority. Borrower may cancel only while reported.
- Confirmation reacquires the group lock, re-reads the report and debt, and
  rejects with `409 payment_conflict` if the current obligation is less than
  the reported amount. The amount is **never truncated**. The report remains
  available for explicit user reconciliation.
- Concurrent confirmation/cancel/dispute serialize on the group lock and row
  lock; first valid terminal transition wins and later requests see a terminal
  status. Repeats of the same terminal transition return the same record when
  they carry the same idempotency key.
- Historical settled rows migrate to `status='applied_legacy'`,
  `financial_effect_applied=true`, `confirmed_by=NULL`, `occurred_on=NULL`.
  They are never called recipient-confirmed and never re-applied.

## 8. Corrections and reversals (F06)

Full reversal only is supported; partial reversal is intentionally out of scope
because cumulative partial reversal accounting is significantly riskier.

- Either borrower or lender may request a correction with a required reason.
- The **other** involved party must approve. The requester cannot approve;
  group admin/owner cannot override.
- Approval reacquires the group lock, checks no prior approved correction for
  the same settlement, verifies the group is open or documents an explicit
  unarchive workflow (Phase 10 requires unarchive before approval), applies the
  exact inverse balance deltas, marks the original `reversed` via a linked
  correction ID, and writes an activity event in the same transaction.
- Original settlement rows, amounts, recorded actor and keys are never edited.
- Corrections on reported/disputed rows cancel the report instead; no financial
  inverse is applied.

## 9. Financial activity (F08)

`financial_activity` is append-only, written in the same transaction as each
mutation. `dedupe_key` is unique, so idempotent retries do not duplicate an
event. Events carry type, group, nullable actor, subject type/id, decimal
amount, nullable occurred date and small display metadata JSON. Supported
types: expense created/updated/deleted/reversed, refund recorded, payment
reported/confirmed/disputed/cancelled, correction requested/approved,
settlement reversed. Deleting an expense leaves its prior activity intact and
the UI navigates only when the subject still exists. No historical events are
invented; pre-Phase-10 records are shown as legacy summaries from their own
tables, with no fabricated actor or date.

## 10. Group lifecycle integration

Departure, removal and archival acquire the same group lock as financial
mutations. A member with an outstanding confirmed obligation, a reported or
disputed payment, or a pending correction cannot depart or be removed. An
archive is rejected while any unresolved payment state exists. Former-member
financial history remains readable; direct groups cannot be transformed or
gained a third member. See `DIRECT-EXPENSE-SPEC.md` and the updated permission
matrix in `PHASE-10-REPORT.md`.

## 11. Database migrations and APIs

| Migration | Purpose |
| --- | --- |
| `014` | Friend request status/idempotency/pair constraints, hardened accept RPC, backend-only grants |
| `015` | Direct group identity, uniqueness, membership trigger |
| `016` | Settlement status/metadata/application fields, correction requests, indexes, legacy-state defaults |
| `017` | Append-only financial activity and event indexes |
| `018` | Lifecycle guards for pending financial state (archive/departure/removal) |

Backend API additions:

- `POST/GET/DELETE /api/friends/requests...`, `GET /api/friends/badge`,
  `DELETE /api/friends/{id}`, `GET /api/friends/{id}/detail`
- `POST /api/friends/{id}/direct-context`
- `GET /api/financial-summary`, `GET /api/groups/{id}/debts`
- `POST .../payment-reports`, `.../confirm`, `.../dispute`, `.../cancel`
- `POST .../settlements/{id}/corrections`, `.../corrections/{id}/approve`
- `GET /api/groups/{id}/activity`, `GET /api/friends/{id}/activity`

All write DTOs derive actor/borrower from bearer identity and reject unknown
fields. Monetary fields are decimal strings; reads are decimal strings.
`frontend/src/types/database.ts` is manually kept consistent; no hosted type
regeneration is claimed.

## 12. Authorization matrix (summary)

| Action | Actor requirement |
| --- | --- |
| Send request | Any verified user except self/friend/pending counterpart |
| Accept/decline | Receiver only |
| Cancel request | Sender only, while pending |
| Remove friendship | Either friend |
| Create direct context | Either friend with accepted friendship |
| Read friend detail/debts | Either friendship participant or shared active group member for group rows |
| Record payment | Borrower in canonical debt, active group member |
| Confirm/dispute | Intended lender only |
| Cancel payment report | Borrower only, while reported |
| Request correction | Borrower or lender of an applied settlement |
| Approve correction | The other participant only |
| Read activity | Active group member for group events; friendship participant for friend-filtered events |

## 13. Locking, idempotency and rollback

- Financial mutations: group advisory lock → ordered `user_group` row locks →
  re-read/revalidate → mutate → activity → commit at `get_db`.
- Friendship transitions: pair advisory lock → request `FOR UPDATE` → transition.
- Direct context creation: pair advisory lock → friendship/request check →
  unique pair insert.
- Idempotency keys are unique per group/actor/key for financial writes and per
  sender/key for requests; replay with a different body is a conflict.
- Any exception rolls back the entire transaction, including activity rows.
- Migration rollback procedures are documented in `DATABASE-MIGRATION-PLAN.md`;
  once financial writes are served, use forward repairs, never destructive
  drops of history.

## 14. Acceptance tests

Local automated coverage includes: request lifecycle, all 14 Phase 10A cases,
friend detail and global aggregation cases, direct-context races and membership
restrictions, partial/confirmation/dispute/cancellation and reversal cases A–H,
zero-sum checks after every mutation, activity atomicity and pagination, fresh
and upgrade migration rehearsals, legacy applied and legacy paid fixtures.
Hosted RLS/RPC/Storage, real AI and authenticated multi-device E2E remain
**BLOCKED** until an approved isolated Supabase project and accounts exist;
mocked tests are marked IMPLEMENTED/TESTED, never VERIFIED for those systems.
