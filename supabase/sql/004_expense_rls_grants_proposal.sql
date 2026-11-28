-- PREPARED PROPOSAL ONLY — DO NOT RUN AGAINST PRODUCTION SUPABASE.
--
-- Revised against the live audited state (2026-11-27). Live RLS is enabled on
-- all nine public app tables, but the policies are PERMISSIVE for role `public`
-- and grant full CRUD to anon/authenticated. Table grants are also broad.
-- This revision removes the live permissive policies on the six financial
-- tables before installing scoped authenticated SELECT policies.
--
-- Preconditions:
--   1. Capture current `\dp public.*` and `pg_policies` snapshots.
--   2. Confirm the backend uses a service-role/privileged key and that it is
--      never exposed to clients. If it uses an anon key, direct writes will
--      intentionally break until it switches roles.
--   3. Apply/verify 001, 002, 003 first.
--   4. Decide paid-debt policy and zero-split policy before 002 goes live.
--   5. Technical-lead approval. Nothing here has been applied remotely.
--
-- Design: authenticated clients get SELECT only, restricted to groups they
-- belong to (and their own debt rows). anon gets no table privileges. No direct
-- INSERT/UPDATE/DELETE/TRUNCATE is left for anon/authenticated on financial
-- tables; expense creation and settlement must go through FastAPI or the
-- hardened 005 RPCs. service_role keeps writes. Direct group deletion is
-- blocked by a trigger until a safe archival workflow exists.

-- ---------------------------------------------------------------------------
-- Helper functions. SECURITY DEFINER avoids recursive RLS when policies ask
-- "is this caller in group X?". Identity always comes from auth.uid().
-- ---------------------------------------------------------------------------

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

revoke all on function public.expense_contract_group_ids() from public, anon;
revoke all on function public.expense_contract_can_read_expense(uuid) from public, anon;
grant execute on function public.expense_contract_group_ids()
  to authenticated, service_role;
grant execute on function public.expense_contract_can_read_expense(uuid)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Drop the exact permissive policies observed in the live catalog. These are
-- not recreated. If an operator added another policy, the guard below fails.
-- ---------------------------------------------------------------------------

drop policy if exists "Enable delete for all users" on public."group";
drop policy if exists "Enable insert for all users" on public."group";
drop policy if exists "Enable read access for all users" on public."group";
drop policy if exists "Enable update for all users" on public."group";

drop policy if exists "Enable read access for all users" on public.expense;

drop policy if exists "Enable read access for all users" on public.expense_split;

drop policy if exists "All" on public.receipt_item;
drop policy if exists "Delete All" on public.receipt_item;
drop policy if exists "Enable insert for all users" on public.receipt_item;
drop policy if exists "Enable read access for all users" on public.receipt_item;
drop policy if exists "Enable update for all users" on public.receipt_item;

drop policy if exists "All user update" on public.user_group;
drop policy if exists "Enable delete for all users" on public.user_group;
drop policy if exists "Enable insert for all users" on public.user_group;
drop policy if exists "Enable read access for all users" on public.user_group;
drop policy if exists "Enable update for all users" on public.user_group;

drop policy if exists "Enable read access for all users" on public.debt;

do $$
declare
  v_bad bigint;
begin
  select count(*) into v_bad
    from pg_policies
   where schemaname = 'public'
     and tablename in ('group','expense','expense_split','receipt_item','user_group','debt')
     and policyname not like 'expense_contract_%';
  if v_bad > 0 then
    raise exception '004 preflight: % unexpected non-contract policies remain', v_bad;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Scoped SELECT policies (authenticated only).
-- ---------------------------------------------------------------------------

alter table public."group" enable row level security;
alter table public.expense enable row level security;
alter table public.expense_split enable row level security;
alter table public.receipt_item enable row level security;
alter table public.user_group enable row level security;
alter table public.debt enable row level security;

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
-- Privileges. Revoke PUBLIC explicitly: Supabase/RDS-style defaults can leave
-- privileges there even when \dp appears to focus on named roles. Revoke from
-- anon/authenticated removes the live broad CRUD grants. Effective-privilege
-- guard below also catches inherited access through role membership.
-- ---------------------------------------------------------------------------

revoke all on table
  public."group",
  public.expense,
  public.expense_split,
  public.receipt_item,
  public.user_group,
  public.debt
from public, anon, authenticated;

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

do $$
declare
  v_table text;
  v_priv text;
begin
  if has_table_privilege('anon', 'public.expense', 'SELECT')
     or has_table_privilege('anon', 'public."group"', 'SELECT') then
    raise exception '004 preflight: anon still has table SELECT';
  end if;

  for v_table in
    select unnest(array[
      'public."group"', 'public.expense', 'public.expense_split',
      'public.receipt_item', 'public.user_group', 'public.debt'
    ])
  loop
    for v_priv in select unnest(array['INSERT','UPDATE','DELETE','TRUNCATE'])
    loop
      if has_table_privilege('anon', v_table, v_priv)
         or has_table_privilege('authenticated', v_table, v_priv) then
        raise exception '004 preflight: client role has % on %', v_priv, v_table;
      end if;
    end loop;
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- RPC preservation: 005_harden_rpcs.sql replaces create_group,
-- accept_friend_request and update_group with SECURITY DEFINER versions and
-- grants EXECUTE to authenticated/service_role only. This file does not
-- revoke those RPCs; applying 005 before or after 004 keeps them callable.
-- Anon must not retain EXECUTE on any of the three (verify below).
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Direct group deletion stays disabled. A safe archival workflow is not yet
-- designed; RESTRICT FKs from 003 protect non-empty groups, but this trigger
-- also blocks deletion of empty groups via PostgREST or service_role.
-- ---------------------------------------------------------------------------

create or replace function public.expense_contract_block_group_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception '004: direct group deletion is disabled pending archival workflow';
end
$$;

revoke all on function public.expense_contract_block_group_delete() from public, anon, authenticated;

drop trigger if exists expense_contract_block_group_delete on public."group";
create trigger expense_contract_block_group_delete
  before delete on public."group"
  for each row execute function public.expense_contract_block_group_delete();

-- ---------------------------------------------------------------------------
-- Verification & rollback notes
-- ---------------------------------------------------------------------------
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
--   select p.proname, p.prosecdef, p.proconfig, pg_get_function_identity_arguments(p.oid)
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--   where n.nspname = 'public'
--     and p.proname in ('create_group','accept_friend_request','update_group');
--
-- Expected: anon has no table privileges or RPC EXECUTE; authenticated has only
-- SELECT plus the six expense_contract_* policies; service_role retains writes.
-- Two authenticated users in different groups must not see each other's rows;
-- direct INSERT/UPDATE/DELETE from an authenticated client fails with 42501;
-- a real backend mutation still succeeds; DELETE FROM public."group" fails.
--
-- Rollback: restore the exact pre-change grant and policy snapshot captured
-- before apply. Do NOT blindly re-grant ALL to anon/authenticated.
