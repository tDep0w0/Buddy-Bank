-- Version: 003
-- Purpose: stop accidental cascade deletion of financial history during profile
-- deletion by changing financial FKs from ON DELETE CASCADE to ON DELETE RESTRICT.
-- STATUS: PREPARED ONLY. Do NOT apply from this repository and do NOT run it
-- against the real Supabase project without technical-lead approval. No
-- production account-deletion endpoint is introduced by this change.
--
-- This is a protective stop-gap, NOT a complete account deletion policy. It
-- prevents auth.users -> public.user cascade from silently taking expenses,
-- splits, membership balances or debts with it. It does not anonymize a user,
-- detach financial identity from login identity, remove personal data or clean
-- Supabase Storage objects. See docs/account-deletion-policy.md for the exact
-- unresolved redesign options that require approval.
--
-- Live-schema verification before applying:
--   select conrelid::regclass as table_name,
--          conname,
--          pg_get_constraintdef(oid) as definition
--     from pg_constraint
--    where contype = 'f'
--      and conname in (
--        'expenses_payer_id_fkey',
--        'expense_splits_user_id_fkey',
--        'user_group_user_id_fkey',
--        'debts_borrower_id_fkey',
--        'debts_lender_id_fkey',
--        'expenses_created_by_fkey',
--        'users_id_fkey'
--      )
--    order by table_name, conname;
--
-- Apply order: 001 -> 002 -> 003. Run the whole file as one statement during a
-- maintenance window after taking a backup. The ACCESS EXCLUSIVE locks prevent
-- a concurrent financial mutation from slipping between constraint changes.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '120s';

lock table public."user",
           public.expense,
           public.expense_split,
           public.user_group,
           public.debt
  in access exclusive mode;

-- The payer is financial identity, not ownership. RESTRICT keeps the expense
-- and its splits/receipt items instead of cascade-deleting the whole chain.
alter table public.expense
  drop constraint if exists expenses_payer_id_fkey;
alter table public.expense
  add constraint expenses_payer_id_fkey
  foreign key (payer_id) references public."user" (id)
  on delete restrict on update cascade;

-- Split participation is part of the canonical allocation. RESTRICT prevents
-- an expense from silently losing one allocation while retaining its total.
alter table public.expense_split
  drop constraint if exists expense_splits_user_id_fkey;
alter table public.expense_split
  add constraint expense_splits_user_id_fkey
  foreign key (user_id) references public."user" (id)
  on delete restrict on update cascade;

-- Membership rows carry balance and spend history. RESTRICT prevents deleting
-- a member row and leaving a non-zero group balance sum.
alter table public.user_group
  drop constraint if exists user_group_user_id_fkey;
alter table public.user_group
  add constraint user_group_user_id_fkey
  foreign key (user_id) references public."user" (id)
  on delete restrict on update cascade;

-- Debt history must be preserved, including paid rows.
alter table public.debt
  drop constraint if exists debts_borrower_id_fkey;
alter table public.debt
  add constraint debts_borrower_id_fkey
  foreign key (borrower_id) references public."user" (id)
  on delete restrict on update cascade;

alter table public.debt
  drop constraint if exists debts_lender_id_fkey;
alter table public.debt
  add constraint debts_lender_id_fkey
  foreign key (lender_id) references public."user" (id)
  on delete restrict on update cascade;

commit;

-- Post-migration verification (read-only):
--   select conname, confdeltype, pg_get_constraintdef(oid)
--     from pg_constraint
--    where conname in (
--      'expenses_payer_id_fkey', 'expense_splits_user_id_fkey',
--      'user_group_user_id_fkey', 'debts_borrower_id_fkey',
--      'debts_lender_id_fkey'
--    )
--    order by conname;
-- Every listed constraint must report confdeltype = 'r' (RESTRICT).
--
-- Negative-path check in an isolated test database only:
--   begin;
--   delete from auth.users where id = <user_with_financial_rows>;
--   -- Expected: foreign_key_violation; no expense/split/member/debt row removed.
--   rollback;
--
-- Rollback: reversing these constraints to ON DELETE CASCADE restores the
-- unsafe behavior this migration exists to prevent. Only do so after an
-- approved account-deletion redesign that no longer relies on these FKs.

-- Deliberately unchanged:
--   * auth.users.id -> public.user.id remains ON DELETE CASCADE. A deliberate
--     auth deletion can still reach the profile, but RESTRICT above blocks it
--     while financial references exist.
--   * public.expense.created_by remains ON DELETE SET NULL from migration 001
--     for legacy compatibility. If a creator is also payer/participant/member,
--     RESTRICT blocks deletion; if not, the audit creator becomes NULL. SET NULL
--     alone is NOT account deletion and NOT sufficient history protection.
--   * friend/friend_request FKs remain personal-data relationships and are not
--     part of the ledger. Their cascades are allowed by the prepared policy.
--   * receipt_image_url, group.image_url and user.image_url are text storage
--     references with no FK. Storage cleanup requires a separate reviewed
--     procedure using storage.objects paths.
