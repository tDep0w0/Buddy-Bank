# Supabase SQL scripts

These files are **prepared and rehearsed locally only**. As of the read-only
check on 2026-11-28, none of migrations `001`–`007`, the reconciliation script,
the hardened RPC replacements or the private-storage changes has been applied to
the live Supabase project. Do not run them from this repository against live
data without explicit human approval, a backup and a maintenance window.

Live read-only state (no writes were performed):

- No `supabase_migrations.schema_migrations` table/markers.
- `expense.created_by` is absent; all six money columns are `double precision`.
- 25 policies exist, including 15 permissive `public`/`Enable ...` policies.
- `create_group`, `accept_friend_request` and `update_group` are not
  `SECURITY DEFINER` and have no hardened `search_path`.
- Storage bucket `receipts` is public.
- `public.settlement` does not exist.
- One group has a ledger drift of `236.00` (`user_group.expense` total `360.00`
  vs `expense.amount` total `596.00`); the historical paid debt row is `70.00`.

## Script index

| Script | Purpose |
|---|---|
| `create_user_profile_trigger.sql` | Base trigger: create `public.user` from a new auth user |
| `accept_friend_request.sql` | Original RPC; superseded by `005` on deployment |
| `create_group.sql` | Original RPC; superseded by `005` on deployment |
| `001_add_expense_created_by.sql` | Nullable `expense.created_by` FK and index |
| `reconcile_user_group_expense.sql` | Pre-`002` transactional, idempotent rebuild of derived `user_group.expense` from canonical top-level splits |
| `002_expense_money_numeric_reconciliation.sql` | Read-only preflight report function for `002` |
| `002_expense_money_numeric.sql` | Transactional conversion of six money columns to `NUMERIC(12,2)` |
| `003_protect_financial_history_on_account_deletion.sql` | Change five financial FKs to `ON DELETE RESTRICT` (approval required) |
| `004_expense_rls_grants_proposal.sql` | Replace permissive policies/grants with scoped RLS |
| `005_harden_rpcs.sql` | Hardened `SECURITY DEFINER` create/accept/update RPCs |
| `006_private_receipt_storage.sql` | Private receipts bucket and scoped object paths/policies |
| `007_settlements.sql` | Settlement history, independent debt-row ID and partial unique key for current unpaid obligations |
| `008_account_deletion.sql` | Not prepared: account retention/pseudonymous identity needs owner approval first |
| `009_expense_create_requests.sql` | Phase 7: backend-only request keys and original response snapshots for replay-safe expense creation |
| `010_expense_occurrence_date.sql` | Phase 7/8: nullable local purchase `DATE`, independent of insertion time |
| `011_group_lifecycle.sql` | Phase 8: group owner/archive/role/active state and durable invitations |
| `012_expense_payers_and_rules.sql` | Phase 9: authoritative payer contributions, exact split rules and receipt metadata |
| `013_expense_refunds.sql` | Phase 9: immutable append-only refunds and proportional participant reversals |
| `014_friendship_lifecycle.sql` | Phase 10: durable request statuses, idempotent pairs, backend-only friendship writes and atomic accept RPC |
| `015_direct_expense_context.sql` | Phase 10: one canonical direct pair and immutable direct-group membership |
| `016_settlement_lifecycle.sql` | Phase 10: partial payment reports, confirmation metadata, corrections and pending-state indexes |
| `017_financial_activity.sql` | Phase 10: immutable append-only activity events, including correction rejection |
| `018_pending_financial_lifecycle_guards.sql` | Phase 10: block archive/departure while payment reports or corrections are unresolved |

Scripts are idempotent where practical (`CREATE OR REPLACE`,
`DROP POLICY IF EXISTS`, guarded DO blocks). Never put secrets in these files.

## One authoritative apply order

Apply **in exactly this order** in one approved maintenance window. Stop old
float-writing app instances before step 5 and deploy the Decimal backend with it.

1. **Backup and snapshot.** Take a verified backup/PITR checkpoint. Capture live
   `\dp public.*`, `pg_policies`, function `proacl`/`prosecdef`/`proconfig`, FK
   definitions, bucket settings and the reconciliation report output.
2. **`001_add_expense_created_by.sql`.** Keep existing rows `NULL`; never
   backfill `created_by` from `payer_id`.
3. **`reconcile_user_group_expense.sql`.** Run only after human approval of the
   report. It writes only `user_group.expense`, preserves expenses, splits,
   balances and debt rows, and does **not** adjust balances or invent settlement
   events for the historical paid `70.00` row. Re-run should report zero changed
   rows. Any failed precondition/post-check rolls back the whole transaction.
4. **`002_expense_money_numeric_reconciliation.sql`.** Install the report
   function, run `select * from public.expense_money_002_reconciliation_report()`
   and review every row. The seven top-level `amount = 0` splits are reported as
   `accepted_zero_top_level_split` and are preserved only when no item
   allocation conflicts and all other invariants reconcile. The report is
   read-only and never repairs data.
5. **`002_expense_money_numeric.sql`.** It re-runs all aggregate preflights and
   converts the six columns inside one transaction. A failed preflight means
   stop, correct/quarantine the data by human decision, or restore the backup.
   Never bypass it. Deploy the Decimal backend in the same window.
6. **`003_protect_financial_history_on_account_deletion.sql`.** This requires
   **separate technical-lead approval** because it changes FK actions from
   `CASCADE` to `RESTRICT`. It is a protective stop-gap for financial history;
   it is **not** an account-deletion endpoint. The account-deletion/pseudonymous
   identity feature remains deferred and is not enabled by this migration.
7. **`004_expense_rls_grants_proposal.sql` + `005_harden_rpcs.sql`.** Apply both
   **atomically in one window**. Both `004`→`005` and `005`→`004` were rehearsed,
   but deploying only one leaves an intermediate insecure state. `004` assumes a
   privileged service-role backend key; capture the exact grant/policy snapshot
   because there is no safe generic rollback.
8. **`006_private_receipt_storage.sql`.** Apply only after the backend uses
   private paths and signed URLs. It fails closed on unrecognised storage
   policies. Upload/AI/attach requires object ownership **and** group
   membership; viewing an already attached receipt requires group membership
   plus a verified expense reference to the exact object path. A non-owner
   member can therefore view an attached receipt.
9. **`007_settlements.sql`.** Apply after `001`–`006` and after the Phase 5
   settlement decision. It preserves every `debt` row, adds an independent UUID,
   a partial unique key for current unpaid obligations, and the `settlement`
   table. Legacy paid rows stay in `debt` and are **not** backfilled into
   `settlement`. The historical paid `70.00` row is preserved as-is.
10. **Regenerate `frontend/src/types/database.ts`** from the migrated live
     database. TypeScript `number` is transport/display only; never use it for
     money arithmetic.

On the product-completion branch, apply `009`–`013` in numeric order after
`001`–`007` and their review gates (008 remains unimplemented). Include `009`
before deploying the keyed expense client, `012` before advanced payer/rule
clients, and `013` before refund clients. Apply `014`–`018` in numeric order
before deploying the Phase 10 friendship, direct-expense, payment-report,
correction, activity and Home Dashboard clients. Stop incompatible legacy
financial writers (including any client still calling `POST /settlements`)
during the same window. Apply once with the approved direct database role in an
isolated rehearsal first; use
`bash scripts/render-supabase-test-schema.sh` for the exact fresh-install batch.
See the [product migration plan](../../docs/product-completion/DATABASE-MIGRATION-PLAN.md)
for grants, checksums and replay-safe recovery; do not drop successful request
records, payer contributions, refund history, correction history or immutable
activity once writes are served.

## Disposable-database rehearsal evidence

The integrated rehearsal used `postgres:16-alpine` and a freshly created
loopback database named `buddy_bank_test_integration`. It applied `001`, the
reconciliation script, `002` report/conversion, `003`, atomic `004`+`005`, `006`
and `007` in the order above, then re-applied `007` to confirm stability.

- Drift fixture: `360.00` stored vs `596.00` canonical, drift `236.00`.
- Reconciliation: 4 rows changed, `360.00 → 596.00`; balances, expenses,
  allocations and debt rows unchanged; second run changed 0 rows.
- `002` report: only `accepted_zero_top_level_split` (review item).
- Final state: 6 `NUMERIC(12,2)` columns, 5 `RESTRICT` financial FKs, 3 hardened
  RPCs, 8 scoped policies, no permissive `Enable ...` policies, private receipts
  bucket, `0` settlement rows, historical paid debt `70.00` preserved.
- To make the synthetic fixture pass the strict `002` debt/balance preflight,
  unpaid rows were normalised to the stored balances; the paid `70.00` row and
  the expense drift were not altered, and no settlement event was invented.
  Live debt/balance drift still requires human review before applying `002`.

### Phase 10 rehearsal

`014`–`018` were also applied to two separate disposable loopback databases:
a fresh 001–007/009–018 install (17 public tables, 34 check constraints,
required unique indexes and service-role grants) and a Phase 9 upgrade seeded
with a `$100.00` two-payer expense, a `$10.00` refund, a `$70.00` paid debt and
applied settlement, a pending legacy request and zero-sum balances. The
historical rows, balances and paid debt were unchanged after upgrade; no
confirmation metadata, correction, or financial activity was invented. This is
local rehearsal evidence only — **none of 014–018 has been applied to hosted
Supabase**.

## Rollback notes

- Reconciliation is single-transaction and only changes derived
  `user_group.expense`; reversing it requires the captured backup.
- `001` rollback destroys creator information written after deployment.
- `002` rollback reintroduces binary floating-point storage and cannot recover
  discarded sub-cent precision.
- `003` requires restoring the exact FK actions captured before apply.
- `004`/`005` have no generic automatic rollback; restore the captured grants,
  policies, function definitions and `proconfig`/`prosecdef` state.
- `006` requires restoring bucket settings and permissive policies, plus
  reverting clients/backend to the public URL flow (not recommended).
- `007` requires restoring the captured debt primary key/index definitions and
  dropping the settlement table; do not delete legacy paid debt rows.
- `009`–`011` must retain request/invite/owner/archive history if writes occurred;
  restore the captured snapshot before traffic resumes, never regrant legacy RPCs.
- `012` and `013` cannot be dropped once writes are served without destroying
  authoritative payer and immutable refund records. Use a reviewed forward repair;
  before traffic resumes, revert the app and restore the pre-apply snapshot.
