# Phase 5 settlement backend report

## Delivered

Prompt 14 backend verification commit: `8350d10`.

- Added `supabase/sql/007_settlements.sql` for an independent exact-decimal
  settlement ledger and an idempotency key scoped to each group.
- Changed current debts into balance-derived rows with their own IDs and a
  partial unique index for each current borrower/lender/group obligation.
  Existing `is_paid = true` debt rows remain untouched. The migration does not
  copy them into settlement history because the old rows do not establish a
  payment date or recording actor.
- Added authenticated full-settlement and group history endpoints. A borrower
  can record only their full, freshly derived current debt to another group
  member. The borrower and recording actor come from verified authentication.
- Used the shared group advisory lock, sorted membership row locks, and the
  caller-owned database transaction. The mutation applies equal and opposite
  Decimal balance deltas, inserts history, then refreshes outstanding debts.
  Expense allocations and cumulative expense totals do not change.
- Documented the route/DTO/error contract in
  [settlement-api-contract.md](settlement-api-contract.md).

No remote migration or database was touched.

## Migration dependencies and rollout notes

`007_settlements.sql` follows `006_private_receipt_storage.sql`, owned by the
parallel Phase 4 integration branch. Its financial schema requirements are the
existing `public.debt` table and `debt.amount NUMERIC(12,2)` from
`002_expense_money_numeric.sql`. Apply only after reviewing migrations
`001`–`006` against the target schema. Migrations `001`–`004` were not modified.

The transition retains legacy paid debt rows in `debt` and separates newly
recorded payments in `settlement`. In particular, a legacy paid debt of `70.00`
remains `70.00`; the migration does not change any balance or infer a settlement
event. The PostgreSQL test seeded ambiguous, non-zero-sum historical balances
and confirmed that `007` leaves every value unchanged and creates no settlement
rows. The production evidence remains insufficient to determine whether that
legacy payment is already reflected in the live balances.
The schema change replaces the old composite debt primary key with a row ID;
consumers that use `is_paid = false` and the borrower/lender columns continue to
read current debts. Regenerate generated database types after migration `007`.

The specified loopback server was verified as a local Docker PostgreSQL server.
Its pre-existing `buddy_bank_test` database was left untouched; the dedicated
`buddy_bank_test_settlement` database was created and used for destructive test
fixtures. No production database evidence or credentials were used. Production
rollout must verify prior migration preflights, RLS/grants, financial history,
and the live debt primary key before applying anything. Nothing in this
implementation assumes how much historical payment data is missing.

## Tests

Command (run against the dedicated loopback test database):

```sh
cd backend
export BUDDY_BANK_TEST_DATABASE_URL='postgresql+asyncpg://postgres:<test-password>@127.0.0.1:55432/buddy_bank_test_settlement'
env PYTHONPATH=/private/tmp/buddy-bank-settlement-testdeps \
  python3 -m pytest -q -ra -W default
```

Result: `154 passed, 0 failed, 0 skipped`. This includes all PostgreSQL
integration tests: successful and unauthorized settlements, invalid amounts,
idempotent retries, concurrent settlement, expense/settlement races, rollback,
zero-sum balances, settlement followed by a new expense, RLS/grants, and
preservation of the legacy `70.00` paid debt and ambiguous balances. The tests
apply migrations `001`–`005` and `007` in the targeted rehearsal; the parallel
`006_private_receipt_storage.sql` is not in this worktree and must be included
in the final integrated migration rehearsal after merge. The fixture refuses
non-loopback hosts and database names that do not start with `buddy_bank_test`;
no production Supabase credentials are used.

`python3 -m compileall -q backend/app backend/tests` and `git diff --check` also
completed successfully. The test run reported two existing warnings: the
Starlette `BlockingPortal` deprecation and the documented SQLAlchemy inherited
`created_at` mapping warning.

## Remaining blockers

- Migration `007` remains prepared and unapplied. The cross-branch `006` file
  and complete 001–007 sequence need an integrated rehearsal after merge.
  Before rollout, confirm the live schema and complete the prior migration
  review and outstanding product decisions documented in `supabase/sql/README.md`.
- Production evidence is still insufficient to establish whether the historical
  `70.00` paid debt is already reflected in live balances. Do not adjust balances
  or backfill a settlement event without that evidence or an explicit decision.
