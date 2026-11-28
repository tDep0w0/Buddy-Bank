-- Version: 001
-- Purpose: add a nullable, server-written creator column to public.expense.
-- STATUS: PREPARED ONLY. Do NOT apply from this repository and do NOT run it
-- against the real Supabase project until the live schema has been verified by
-- a human operator.

-- Prerequisites / live-schema verification:
--   1. Confirm public.user(id) exists and is the FK target used by
--      user_group.user_id, expense.payer_id, debt.lender_id and debt.borrower_id.
--      If the deployed project instead uses auth.users(id) as the application
--      identity table, review and change the FK target deliberately first.
--   2. Confirm public.expense.created_by does not already exist with a
--      conflicting type/constraint.
--   3. Take a backup / point-in-time recovery checkpoint before DDL.
--   4. Coordinate writers: old application instances do not write created_by.

-- Deployment ordering:
--   a. Apply this migration first (nullable column, FK, index).
--   b. Deploy backend code that sets created_by = authenticated user id on
--      every new expense and enforces creator-only update/delete.
--   c. Leave existing rows NULL. Do NOT backfill from payer_id: the payer is
--      not the creator and may be excluded from splits.

-- Compatibility:
--   - NULL is valid for legacy rows; they remain readable by group members but
--     are immutable through normal API operations.
--   - Old application instances that ignore the column continue to work.
--   - ON DELETE SET NULL preserves the expense row if a profile is deleted,
--     but makes it immutable and loses the creator audit trail. A separate
--     audit/anonymization policy is still required.

-- RLS / account deletion:
--   - A service-role backend bypasses RLS, so backend authorization remains
--     mandatory. If clients may write public.expense directly, add policies
--     requiring auth.uid() = created_by for update/delete plus group membership.
--   - RESTRICT would retain creator identity but block profile deletion;
--     SET NULL is chosen here for ledger retention. Review before apply.

alter table public.expense
  add column if not exists created_by uuid;

alter table public.expense
  drop constraint if exists expenses_created_by_fkey;

alter table public.expense
  add constraint expenses_created_by_fkey
  foreign key (created_by) references public.user (id)
  on delete set null
  on update cascade;

create index if not exists expense_created_by_idx
  on public.expense (created_by);

-- Rollback (only after rolling back the application code that writes/requires
-- the column):
--   drop index if exists public.expense_created_by_idx;
--   alter table public.expense drop constraint if exists expenses_created_by_fkey;
--   alter table public.expense drop column if exists created_by;
-- Dropping the column destroys all creator information written since deploy.
