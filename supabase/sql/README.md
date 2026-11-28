# Supabase SQL scripts

Run these in the [Supabase SQL Editor](https://supabase.com/dashboard/project/_/sql/new)
of your project, **in order**, after the base schema (tables) already exists.

> Status: every script below is **prepared/reviewed locally only**. None of the
> `001`–`007` migrations or the hardened RPC replacements has been applied to the
> live Supabase project. See `plan/LIVE-SUPABASE-AUDIT.md` for the read-only
> live-state evidence behind this ordering.

## Script index

| Script | Phase | Purpose |
|---|---|---|
| `create_user_profile_trigger.sql` | 1 | Auto-create a `public.user` row when a new auth user signs up |
| `accept_friend_request.sql` | 2 | Original RPC; superseded by `005` on deployment |
| `create_group.sql` | 3 | Original RPC; superseded by `005` on deployment |
| `001_add_expense_created_by.sql` | 4 | Prepared migration: nullable `expense.created_by` FK with index |
| `002_expense_money_numeric.sql` | 4 | Prepared migration: monetary columns to `NUMERIC(12,2)` with transactional preflight |
| `002_expense_money_numeric_reconciliation.sql` | 4 | Prepared read-only report function for reviewing historical ledger data |
| `003_protect_financial_history_on_account_deletion.sql` | 4 | Prepared FK protection against account-deletion cascades (requires lead approval) |
| `004_expense_rls_grants_proposal.sql` | 4 | Revised RLS/grants proposal matching live permissive policies and grants |
| `005_harden_rpcs.sql` | 4 | Hardened SECURITY DEFINER replacements for create/accept/update RPCs |
| `006_private_receipt_storage.sql` | 4 | Private receipt storage migration owned by the parallel Phase 4 integration worktree; merge before the integrated rehearsal |
| `007_settlements.sql` | 5 | Add offline settlement history and make unpaid debts derived rows without deleting legacy paid rows |
| `008_account_deletion.sql` | — | Not prepared: account-retention and pseudonymous financial identity policy needs owner approval first |

Each script is idempotent where possible (`CREATE OR REPLACE`,
`DROP FUNCTION IF EXISTS`, `DROP POLICY IF EXISTS`, `CREATE OR REPLACE TRIGGER`).

> This directory is committed to git. Never put secrets (keys, passwords) in these files.

## Live-state discrepancies addressed

- Live has no `supabase_migrations.schema_migrations` and none of the `001`–`004`
  markers; `expense.created_by` is absent and all six money columns are still
  `double precision`.
- Live RLS is enabled on nine tables but policies are permissive for role
  `public`; `004` now drops the exact live policy names before installing scoped
  SELECT policies and revokes `PUBLIC`/anon/authenticated write grants.
- Live `create_group`, `accept_friend_request` and `update_group` are **not**
  `SECURITY DEFINER` and accept client-supplied user IDs. `005` derives identity
  from `auth.uid()`, rejects spoofed IDs, uses `search_path = ''`, validates
  targets and restricts EXECUTE to `authenticated`/`service_role`.
- Live `update_group` deletes all `user_group` rows for a group and re-inserts a
  client-supplied list. `005` makes membership append-only until an ownership
  model is approved; direct group `DELETE` stays blocked by `004`.
- Live storage bucket `receipts` is public and storage policies are permissive;
  storage remediation is a manual Dashboard decision and is not in this folder.

## Apply order (prepared, not applied)

1. Verify the live schema against each file's assumptions. Capture current
   `\dp public.*`, `pg_policies`, function `proacl`/`prosecdef`/`proconfig` and a
   backup/PITR checkpoint.
2. Apply `001_add_expense_created_by.sql` before deploying backend code that
   writes `created_by`. Keep existing rows `NULL` — never backfill from
   `payer_id`.
3. Install `002_expense_money_numeric_reconciliation.sql`, run the report and
   review every returned row. Resolve the 7 live top-level `amount = 0` splits
   and confirm the historical paid-debt policy for the live paid row before
   proceeding. The report is read-only and never repairs data.
4. Apply `002_expense_money_numeric.sql` in a maintenance window. It re-runs all
   aggregate preflights (including negative member spend, unpaid self-debt,
   strict borrower/lender direction, zero-balance endpoints and historical paid
   debt) and converts inside one transaction. Deploy the Decimal-based backend
   in the same window.
5. Apply `003_protect_financial_history_on_account_deletion.sql` only after the
   account-deletion policy is approved. It is a protective FK stop-gap, not a
   deletion endpoint.
6. Apply `004_expense_rls_grants_proposal.sql` only after explicit approval. It
   assumes the backend uses a privileged (service-role) key. Capture the exact
   pre-change grant/policy snapshot; there is no safe generic rollback.
7. Apply `005_harden_rpcs.sql`. It can be applied before or after `004`; both
   orders end with RPC EXECUTE granted only to `authenticated`/`service_role`.
   Verify spoofing rejection and that legitimate create/accept/update flows
   still work with a non-production database first.
8. After the Phase 4 integration branch's `006_private_receipt_storage.sql` is
   merged and rehearsed, review/apply `007_settlements.sql`, confirming the live
   debt primary key and numeric amount preflight. It adds an independent
   debt-row ID and a partial unique key for current unpaid obligations; legacy
   paid rows stay in `debt` and are not guessed into `settlement` history.
9. Regenerate `frontend/src/types/database.ts` from the live database after
   `007` is applied. TypeScript `number` is transport/display only; never use it
   for money arithmetic.

## Rollback notes

- `001` rollback destroys creator information written since deployment.
- `002` rollback reintroduces binary floating-point storage and cannot recover
  sub-cent precision removed by conversion.
- `003` requires restoring the exact FK actions captured before apply.
- `004`/`005` have no generic automatic rollback: restore the captured grants,
  policies, function definitions and `proconfig`/`prosecdef` state.
