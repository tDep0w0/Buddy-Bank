# Database migration plan

No shared writes. [`supabase/sql/README.md`](../../supabase/sql/README.md) is the prerequisite 001–007 runbook. `008_account_deletion.sql` is reserved in that runbook but no file exists; preserve the reservation, and start new product DDL at 009. See the audit for current hosted evidence. These are proposed migration batches, not applied DDL.

| Batch | Target and migration | Access and verification |
| --- | --- | --- |
| Phase 7 | `009` stores actor/key, validated payload hash and original response; revisions are computed, not stored. `010` adds nullable `expense.occurred_on` (`DATE`); no historical date backfill. Hosted username uniqueness is already enforced by `profiles_username_key`. | `010` keeps pre-date replay/revision hashes when the date is null. PUT omission preserves the date and explicit null clears it. PostgreSQL replay/upgrade tests passed; hosted types pending. |
| Phase 8 | `011` adds group owner pointer, archive timestamp, membership role and active/departed state, and durable invitations with one pending record per group/recipient. Legacy owner is NULL/unresolved. Direct groups are outside this batch. | Deferred active-owner FK, shared group lock, scoped membership/receipt reads, archive upload restriction and group RPC revocation. See [evidence](PHASE-08-REPORT.md#migration-and-commit-evidence). |
| Phase 9 | `012` adds authoritative `expense_payer` rows, nullable `expense.allocation_rule`, `merchant`, `receipt_summary`, and `receipt_item.allocation_rule`/`line_detail` JSONB metadata. Backfill exactly one payer row per existing expense from the legacy alias/amount; do not change balances, debts, dates, identities or settlements. `013` adds immutable refund and refund-allocation tables with actor/key fingerprints and role revocation. No `014` was needed. | Insert compatibility trigger seeds implicit payer rows; advanced backend writes replace them under the group lock. Deferred constraints reconcile alias/total and payer sums. Rehearsal verifies contribution conservation, item totals, `$57.15` receipt payables, refunds after settlement, parallel refund caps, replay and immutable history. Hosted types/RLS verification pending. |
| Phase 10 | `014` adds friend-request IDs/status/resolution plus backend-only write grants and an atomic accept RPC. `015` adds the unique canonical direct-pair context and immutable membership guards. `016` adds settlement status/metadata, corrections and pending-state indexes. `017` adds immutable append-only activity with event types including `correction_rejected`. `018` blocks archive/departure while payments or corrections are unresolved. No historical date, confirmation, or activity is backfilled; applied legacy settlements stay `applied_legacy` with unknown confirmation. | Scoped authorized reads; reject duplicate confirmation/reversal and stale debt. Fresh install and Phase 9→10 upgrade rehearsed on disposable PostgreSQL: 17 public tables, required constraints/indexes/grants present; `$100` multiple-payer expense (2 payer rows), refund, `$70` paid legacy debt and zero-sum balances preserved; 0 fabricated activity/correction rows. Check paged results and full projections independently. |
| Phase 12 | Private preferences/export; historical identity and account lifecycle only after explicit retention/FK approval; design auth removal independently of history keys. | Own-account access, no cascade history deletion. Test export redaction and partial failure recovery. |

Rehearsal gates: catalog snapshot and sanitized historical fixtures; ordered upgrade and fresh supported Supabase setup; row counts, exact monetary totals, constraints, RLS role checks, RPC grants/search paths, storage privacy, and type generation. Keep existing migrations immutable. Back up/PITR and capture grants and policies; stop incompatible writers during hosted cutover. Restore to a verified snapshot or use a reviewed forward repair when dropping new schema would lose writes. Do not apply historical reconciliation until the exact preflight and approval are recorded. Neither the $236 derived discrepancy nor the $70 paid record is a license to create events or rewrite canonical records.

## Migration 012–013 rehearsal

`bash scripts/render-supabase-test-schema.sh` renders 001–007, 009–013, avatars and the reserved 008 gap with stand-ins; the exact fresh-install SQL SHA-256 rehearsed locally is `986c9e1e07973e8859454848e6caffa912b70d0b1ffc6f990efbcc5dd39c93cf`. Individual SHAs: `012` `eb11ebe54a01af5bacfcbaa9c89a0a25c1369e471ac23761ddbd6ad3ab0e945b`; `013` `65c6ec3df12e511a2dd1c9cd7b900d8c696a8d9c856754b9da844c7987077bbe`.

Before hosted apply, stop old expense writers so no legacy client can recreate a single-payer shape without the compatibility row. Capture counts and exact totals for `expense`, `expense_split`, `expense_payer`, `receipt_item`, `user_group`, `debt` and `settlement`; verify every historical expense has exactly one payer row equal to its amount and matching `payer_id`. Verify all six monetary columns remain `NUMERIC(12,2)`, deferred payer checks reject mismatches, refund tables revoke public/anon/authenticated/service_role writes, and triggers reject refund UPDATE/DELETE/TRUNCATE. After apply, verify scoped authenticated reads, backend-only financial writes, archived-group rejection, replay equality, concurrent refund caps, and type generation from the approved migrated project. Do not reconcile the `$236.00` drift or the `$70.00` legacy paid debt in this batch.

Rollback after writes have been served must preserve new payer/refund history and use a reviewed forward repair; dropping 012/013 would destroy authoritative contribution and immutable refund records. Before traffic resumes, revert the app and restore the captured snapshot.

## Migration 009 rollout and recovery

Apply 009 **once**, after prerequisite schema reconciliation and migrations, before deploying the client that sends `Idempotency-Key`. Old POST callers without a key still work, but are not replay-safe. Verify role membership and direct DB grants on an isolated environment before deployment. Before serving writes, recovery can revert the app and restore the backup. Once writes are served, retain the request records while rolling back the app; dropping them or rolling the ledger back alone breaks replay semantics. Retention and pseudonymization must be reconciled with the future account lifecycle policy. Persistent replay across app restarts is not implemented: the device retains its key only while the current form stays mounted.

## Migration 010–011 rollout and legacy ownership

1. Use the [separate fresh test setup](SUPABASE-TEST-SETUP.md); rehearse upgrade separately with sanitized seeded history. Inventory old group RPC overloads and resolve dependencies, record counts/totals and grants, and verify PostgREST relationship hints. Coordinate incompatible old clients with migration 011 so they cannot fall back to legacy RPC writes. Leave test and live approvals separate.
2. For any future approved shared rollout, stop incompatible writers and take a verified recoverable backup first; rehearse numbers, inactive history, owner FK, archive and Storage access before restoring traffic. Do not regrant legacy RPCs as rollback. If writes have occurred, prefer a reviewed forward fix; if restoring, preserve new ledger/replay/invite history and reconcile against a reviewed cutoff. No automatic historical ledger repair is included.
3. Leave existing owner pointers empty unless an operator can link independently verified ownership evidence to the correct active account. Do not infer from creation order, payer, current balance or membership order. Record the group ID, proposed active account, evidence reference, operator and independent approver in a private change record. On a separately approved maintenance run, acquire the group advisory lock, lock all membership rows in user-ID order and reverify that the group is still unresolved and the account active. Assign only that group owner and clear the unresolved flag in the same transaction; validate the deferred FK and compare membership/expense/debt counts and totals afterward. If evidence or checks fail, leave unresolved. Do not modify balances or financial history in this operation.

## Migration 014–018 rehearsal

Rehearsed only on the disposable container `buddy-bank-product-test` with two
separate databases named `buddy_bank_rehearsal_fresh` and
`buddy_bank_rehearsal_upgrade`; no hosted Supabase connection or write was made.
The fresh rehearsal applied 001–007, 009–018 to an empty local Auth/Storage
fixture: 17 public tables, 34 check constraints, and the
`friend_request_one_pending_pair`, `direct_group_pair_key` and
`settlement_correction_one_pending` indexes were present; service-role grants
existed and `anon` had no financial write grant.

The upgrade rehearsal seeded a Phase 9 schema with a `$100.00` historical
expense paid by two members (`$60.00` + `$40.00`), a `$10.00` refund, a
`$70.00` already-paid debt and matching applied settlement, a pending legacy
friend request, and zero-sum balances. After applying 014–018 the expense and
both payer rows, refund, paid debt, applied settlement and balances were
unchanged. The legacy settlement remained `applied_legacy` with `confirmed_by`
and `occurred_on` null; the legacy friend request gained a stable ID and stayed
`pending` with no fabricated resolution; `financial_activity` and
`settlement_correction` contained zero rows. This proves schema compatibility
and non-fabrication locally, not hosted deployment.

Before a hosted rollout, capture the live catalog, grants and exact historical
counts/totals, stop incompatible writers, apply 014–018 in order to an approved
isolated project first, verify generated types and RLS/RPC permissions, then
obtain separate owner approval for the live project. The immediate
`POST /settlements` client path must be retired in the same deployment as the
new payment-report flow.
