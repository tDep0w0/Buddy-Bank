-- Version: 002
-- Purpose: convert monetary columns from double precision to NUMERIC(12,2).
-- STATUS: PREPARED ONLY. Do NOT apply from this repository and do NOT run it
-- against the real Supabase project until a human operator has reviewed live
-- data, taken a backup and scheduled a maintenance window.

-- Prerequisites / live-data review:
--   1. Confirm every listed column is currently double precision.
--   2. Confirm no values are NULL where NOT NULL is expected, negative where
--      only positive amounts are allowed, or above 9999999999.99.
--      Example checks (read-only):
--        select count(*) from public.expense
--          where amount is null or amount <= 0 or amount > 9999999999.99;
--        select count(*) from public.receipt_item
--          where price is null or price <= 0 or price > 9999999999.99;
--        select count(*) from public.expense_split
--          where amount is null or amount <= 0 or amount > 9999999999.99;
--        select count(*) from public.debt
--          where amount is null or amount <= 0 or amount > 9999999999.99;
--        select count(*) from public.user_group
--          where abs(balance) > 9999999999.99 or abs(expense) > 9999999999.99;
--   3. Decide how to handle existing sub-cent float artifacts. This migration
--      uses round(value::numeric, 2), which matches the backend's ROUND_HALF_UP
--      policy for canonical cents.
--   4. Stop old float-writing application instances or coordinate a rolling
--      deploy; the backend must quantize to cents before writing.

-- Deployment ordering:
--   a. Apply 001_add_expense_created_by.sql first (if not already applied).
--   b. Apply this migration during the maintenance window.
--   c. Deploy the Decimal-based backend in the same release window.
--   d. Regenerate frontend/src/types/database.ts from the live database.
--      TypeScript `number` remains display/transport only, not an arithmetic
--      type for money.

alter table public.expense
  alter column amount type numeric(12,2)
  using round(amount::numeric, 2);

alter table public.receipt_item
  alter column price type numeric(12,2)
  using round(price::numeric, 2);

alter table public.expense_split
  alter column amount type numeric(12,2)
  using round(amount::numeric, 2);

alter table public.user_group
  alter column balance type numeric(12,2)
  using round(balance::numeric, 2);

alter table public.user_group
  alter column expense type numeric(12,2)
  using round(expense::numeric, 2);

alter table public.debt
  alter column amount type numeric(12,2)
  using round(amount::numeric, 2);

-- Optional constraints, only after the review queries above return zero rows:
-- alter table public.expense add constraint expense_amount_positive_chk
--   check (amount > 0);
-- alter table public.receipt_item add constraint receipt_item_price_positive_chk
--   check (price > 0);
-- alter table public.expense_split add constraint expense_split_amount_positive_chk
--   check (amount > 0);
-- alter table public.debt add constraint debt_amount_positive_chk
--   check (amount > 0);
-- The zero-sum invariant is application-level; a row CHECK cannot enforce it.

-- RLS / service role:
--   RLS policies are unchanged. A service-role backend still bypasses RLS, so
--   the backend validators and group/ownership guards remain mandatory.

-- Rollback (maintenance window, after reverting the Decimal backend):
--   alter table public.expense alter column amount type double precision using amount::double precision;
--   alter table public.receipt_item alter column price type double precision using price::double precision;
--   alter table public.expense_split alter column amount type double precision using amount::double precision;
--   alter table public.user_group alter column balance type double precision using balance::double precision;
--   alter table public.user_group alter column expense type double precision using expense::double precision;
--   alter table public.debt alter column amount type double precision using amount::double precision;
-- Rollback reintroduces binary floating-point storage; sub-cent precision was
-- already removed by conversion and cannot be recovered from this migration.
