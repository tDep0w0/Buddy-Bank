-- PREPARED PROPOSAL ONLY — DO NOT RUN AGAINST PRODUCTION SUPABASE.
--
-- Purpose: close the direct-PostgREST gap documented in
-- docs/expense-api-contract.md. The FastAPI expense routes validate bearer
-- identity, group membership, creator ownership and financial participants.
-- Those checks do not apply when a client queries Supabase tables directly.
--
-- This script has NOT been applied remotely. Run it only after:
--   1. capturing the current grants (`\dp public.*`) and policies
--      (`select * from pg_policies where schemaname = 'public'`);
--   2. confirming the backend uses a service-role key (or another privileged
--      database role) and that this key is never exposed to clients;
--   3. deciding whether existing direct reads should be replaced by FastAPI;
--   4. technical-lead approval. If the backend uses an anon key, revoking
--      writes below will intentionally break its mutations until it switches
--      to a privileged role.
--
-- Design: authenticated clients get SELECT only, restricted to groups they
-- belong to. All INSERT/UPDATE/DELETE on financial tables is removed from
-- anon/authenticated, creating expenses, balances, allocations and audit
-- ownership must go through the backend. service_role keeps its normal
-- privileges and bypasses RLS; backend authorization remains mandatory.
-- anon gets no access to these tables.

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------

-- Security-definer helpers avoid recursive RLS when policies on expense,
-- user_group, split, item and debt need to ask "is this caller in group X?".
-- They take no user argument: identity always comes from auth.uid().
create or replace function public.expense_contract_group_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select group_id
  from public.user_group
  where user_id = auth.uid()
$$;

create or replace function public.expense_contract_can_read_expense(p_expense_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.expense as e
    join public.user_group as ug on ug.group_id = e.group_id
    where e.id = p_expense_id
      and ug.user_id = auth.uid()
  )
$$;

revoke all on function public.expense_contract_group_ids() from public;
revoke all on function public.expense_contract_can_read_expense(uuid) from public;
grant execute on function public.expense_contract_group_ids() to authenticated, service_role;
grant execute on function public.expense_contract_can_read_expense(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Enable RLS on every table touched directly by the current frontend or by
-- the FastAPI expense path. Do not FORCE RLS: service_role must be able to
-- perform backend mutations with the shared lock protocol.
-- ---------------------------------------------------------------------------

alter table public."group" enable row level security;
alter table public.expense enable row level security;
alter table public.expense_split enable row level security;
alter table public.receipt_item enable row level security;
alter table public.user_group enable row level security;
alter table public.debt enable row level security;

-- ---------------------------------------------------------------------------
-- Idempotent SELECT policies (authenticated only). DROP first so a rerun does
-- not duplicate an older policy with different semantics.
-- ---------------------------------------------------------------------------

drop policy if exists expense_contract_group_select on public."group";
create policy expense_contract_group_select
  on public."group"
  for select to authenticated
  using (id in (select public.expense_contract_group_ids()));

drop policy if exists expense_contract_user_group_select on public.user_group;
create policy expense_contract_user_group_select
  on public.user_group
  for select to authenticated
  using (
    user_id = auth.uid()
    or group_id in (select public.expense_contract_group_ids())
  );

drop policy if exists expense_contract_expense_select on public.expense;
create policy expense_contract_expense_select
  on public.expense
  for select to authenticated
  using (group_id in (select public.expense_contract_group_ids()));

drop policy if exists expense_contract_expense_split_select on public.expense_split;
create policy expense_contract_expense_split_select
  on public.expense_split
  for select to authenticated
  using (public.expense_contract_can_read_expense(expense_id));

drop policy if exists expense_contract_receipt_item_select on public.receipt_item;
create policy expense_contract_receipt_item_select
  on public.receipt_item
  for select to authenticated
  using (public.expense_contract_can_read_expense(expense_id));

drop policy if exists expense_contract_debt_select on public.debt;
create policy expense_contract_debt_select
  on public.debt
  for select to authenticated
  using (
    group_id in (select public.expense_contract_group_ids())
    and (borrower_id = auth.uid() or lender_id = auth.uid())
  );

-- ---------------------------------------------------------------------------
-- Privileges. Supabase's default schema grants often include broad table
-- privileges for anon/authenticated; remove them explicitly. RPCs such as
-- create_group/accept_friend_request are SECURITY DEFINER and do not need
-- direct client write grants on these tables.
-- ---------------------------------------------------------------------------

revoke all on table
  public."group",
  public.expense,
  public.expense_split,
  public.receipt_item,
  public.user_group,
  public.debt
from anon, authenticated;

grant select on table
  public."group",
  public.expense,
  public.expense_split,
  public.receipt_item,
  public.user_group,
  public.debt
to authenticated;

grant select, insert, update, delete on table
  public."group",
  public.expense,
  public.expense_split,
  public.receipt_item,
  public.user_group,
  public.debt
to service_role;

-- ---------------------------------------------------------------------------
-- Required post-apply verification (run manually, not here):
--
--   select schemaname, tablename, policyname, roles, permissive, cmd, qual, with_check
--   from pg_policies
--   where schemaname = 'public'
--     and tablename in ('group','expense','expense_split','receipt_item','user_group','debt')
--   order by tablename, policyname;
--
--   select table_name, grantee, privilege_type
--   from information_schema.role_table_grants
--   where table_schema = 'public'
--     and table_name in ('group','expense','expense_split','receipt_item','user_group','debt')
--     and grantee in ('anon','authenticated','service_role')
--   order by table_name, grantee, privilege_type;
--
-- Expected: anon has no privileges; authenticated has SELECT plus only the
-- six expense_contract_* SELECT policies; service_role retains writes.
-- Smoke-test with two authenticated users in different groups: each can read
-- only their own group's expense rows and their own debt rows; any direct
-- INSERT/UPDATE/DELETE from an authenticated client fails with insufficient
-- privilege (42501). Confirm a real backend mutation still succeeds.
--
-- Rollback: this script changes RLS policies, helper functions and grants.
-- Do NOT "rollback" by blindly granting ALL back to authenticated. Drop the
-- six policies and two functions, disable RLS only if that was the previously
-- captured state, and restore the exact pre-change grant snapshot captured
-- before apply. Because deployed RLS/grants are currently unknown, no safe
-- automatic rollback SQL is included.
