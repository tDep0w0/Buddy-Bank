# Phase 5 settlement backend report

## Delivered

- Added `supabase/sql/006_settlements.sql` for an independent exact-decimal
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

No frontend code was changed. No remote migration or database was touched.

Implementation and test commit: `957c2e6` (`feat(settlement): add offline settlement backend`).

## Migration dependencies and rollout notes

`006_settlements.sql` is numbered after the existing prepared `005_harden_rpcs.sql`.
It requires the existing `public.debt` table and `debt.amount NUMERIC(12,2)` from
`002_expense_money_numeric.sql`. Apply only after reviewing migrations `001`–`005`
against the target schema. Migrations `001`–`004` were not modified.

The transition retains legacy paid debt rows in `debt` and separates newly
recorded payments in `settlement`. It does not infer legacy settlement metadata.
The schema change replaces the old composite debt primary key with a row ID;
consumers that use `is_paid = false` and the borrower/lender columns continue to
read current debts. Regenerate generated database types after migration `006`.

Local repository notes still list live ledger discrepancies and manual
decisions for `002`/`003`/`004`. No target database evidence was collected during
this task, so production rollout must verify those preflights, RLS/grants,
financial history, and the live debt primary key before applying anything.
Nothing in this implementation assumes how much historical payment data is
missing.

## Tests

Command:

```sh
cd backend
env PYTHONPATH=/private/tmp/buddy-bank-settlement-testdeps \
  python3 -m pytest -q -ra -W default
```

Result: `122 passed, 32 skipped`. The skips are all PostgreSQL integration
tests because `BUDDY_BANK_TEST_DATABASE_URL` was not configured. They include
the added success, authorization, invalid money, replay, concurrency,
expense/settlement race, rollback, zero-sum, subsequent-expense, and legacy
history-preservation scenarios. The test fixture refuses non-loopback hosts and
database names that do not start with `buddy_bank_test`; no production Supabase
credentials are used.

`python3 -m compileall -q backend/app backend/tests` and `git diff --check` also
completed successfully. The test run reported two existing warnings: the
Starlette `BlockingPortal` deprecation and the documented SQLAlchemy inherited
`created_at` mapping warning.

## Remaining blockers

- The PostgreSQL integration cases need a disposable local database URL to run;
  they were added but skipped here.
- Migration `006` remains prepared and unapplied. Before rollout, confirm the
  live schema and complete the prior migration review and outstanding product
  decisions documented in `supabase/sql/README.md`.
- The debt detail frontend remains a mock screen and was outside this backend
  milestone.
