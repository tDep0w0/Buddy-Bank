# Supabase SQL scripts

Run these in the [Supabase SQL Editor](https://supabase.com/dashboard/project/_/sql/new)
of your project, **in order**, after the base schema (tables) already exists.

| Script | Phase | Purpose |
|---|---|---|
| `create_user_profile_trigger.sql` | 1 | Auto-create a `public.user` row when a new auth user signs up |
| `accept_friend_request.sql` | 2 | RPC: accept a friend request (moves it to the `friend` table) |
| `create_group.sql` | 3 | RPC: create a group and add all members to `user_group` |
| `001_add_expense_created_by.sql` | 4 | Prepared migration: nullable `expense.created_by` FK with index |
| `002_expense_money_numeric.sql` | 4 | Prepared migration: monetary columns to `NUMERIC(12,2)` with transactional preflight |
| `002_expense_money_numeric_reconciliation.sql` | 4 | Prepared read-only report function for reviewing inconsistent historical ledger data |
| `003_protect_financial_history_on_account_deletion.sql` | 4 | Prepared FK protection against account-deletion cascades (requires lead approval) |

Each script is idempotent where possible (`CREATE OR REPLACE`,
`DROP FUNCTION IF EXISTS`, `CREATE OR REPLACE TRIGGER`).

> Note: this directory is part of the app codebase and **is committed** to git.
> Never put secrets (keys, passwords) in these files.

## Versioned migrations (prepared, not applied)

`001_*` and `002_*` are reviewed migration files only. They were **not** applied
to any remote Supabase database during local development. Apply order:

1. Verify the live schema against the assumptions documented at the top of each
   migration (especially the FK target `public.user(id)` in `001` and the
   current `double precision` columns in `002`).
2. Apply `001_add_expense_created_by.sql` before deploying backend code that
   writes `created_by`; keep existing rows `NULL` — never backfill from
   `payer_id`.
3. Install and run `002_expense_money_numeric_reconciliation.sql` first. Every
   returned row must be reviewed and resolved by a human operator; the function
   is read-only and never repairs data.
4. Apply `002_expense_money_numeric.sql` during a maintenance window. It takes
   table locks, re-runs aggregate preflights and converts inside one transaction;
   deploy the Decimal-based backend in the same window.
5. Apply `003_protect_financial_history_on_account_deletion.sql` only after the
   account-deletion policy in `docs/account-deletion-policy.md` is approved.
   This is a protective FK change, not a deletion endpoint.
6. Regenerate `frontend/src/types/database.ts` from the live database after both
   migrations are applied. The current `created_by` addition in that file is
   marked manual/pending regeneration. TypeScript `number` is for transport and
   display only, never money arithmetic.

Rollback is documented inside each migration. Rolling back `001` destroys all
creator information written since deployment; rolling back `002` reintroduces
binary floating-point storage and cannot recover sub-cent precision removed by
conversion.
