# Phase 5 settlement frontend report

Implementation commit: `03cbeb2`.

## Implemented

- Replaced the debt detail mock rows with outstanding debts involving the
  signed-in member. Debt reads use the existing Supabase client and the
  group/member debt RLS policy; balances are reloaded from `user_group`.
- Showed borrower, lender, exact cent amount, and real member avatars/names.
  Only the authenticated borrower receives the Settle Up action. Lenders and
  unrelated users cannot initiate settlement from the screen.
- Added a confirmation that explicitly says the action records an offline
  payment and does not transfer money.
- Added an authenticated settlement API client using the existing Bearer
  header helper. It sends canonical Decimal strings and validates history DTOs
  before display.
- Generates one UUID key for each confirmed logical request. Network/5xx
  uncertainty offers a retry with the same intent and key; duplicate in-flight
  submissions are blocked. A `409` refreshes debts, balances, and history.
- Added a verified settlement history section with borrower, lender, amount,
  and recorded timestamp. Legacy `is_paid=true` debt rows appear in a separate
  section, explicitly without an invented payment date or recorder.
- After success, refreshes outstanding debts, legacy debt records, group
  balances, member names, and settlement history.

## Verification

- `npm run lint`: passed with 0 errors and 9 warnings in existing unrelated
  screens/components.
- `npm run typecheck`: passed.
- `npm test -- --reporter=dot`: 3 test files passed, 28 tests passed.
- `npm ci` installed the locked frontend dependencies without changing the
  manifest or lockfile. Its audit summary reported 43 dependency findings; no
  automated upgrades were applied as part of this milestone.
- Focused settlement tests cover bearer authentication, exact Decimal-string
  request bodies, key reuse, success parsing, borrower-only authorization,
  stale-debt `409`, duplicate submission prevention, and settlement history
  parsing.

## Manual end-to-end scenarios

1. In a group with an outstanding borrower-to-lender debt, open Debt Detail as
   the borrower: verify the real members and amount appear with Settle Up.
2. Open the same group as the lender: verify the debt appears without an action.
3. Confirm as the borrower: verify the offline-payment disclosure, record the
   settlement, then confirm the debt disappears and the balance/history refresh.
4. Simulate a lost response after server commit and retry: verify the same
   idempotency key returns one history row.
5. Add an expense while a stale debt screen is open: verify `409` causes a
   refresh and the new debt amount is displayed.
6. Verify new settlement history shows its server timestamp while legacy paid
   debt rows are separately labeled with date and recorder unknown.

## Dependencies and blockers

The frontend depends on migrations `001`–`005` and settlement migration
`007_settlements.sql`; `006_private_receipt_storage.sql` belongs to the parallel
Phase 4 integration branch. The full integrated migration rehearsal is pending
until that branch is merged. No production migration or financial write was
performed. The legacy `70.00` paid debt remains unchanged until live evidence or
a product decision establishes whether its payment is already reflected in
balances.
