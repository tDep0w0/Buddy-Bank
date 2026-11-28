-- Phase 10 checkpoint 10B: one canonical two-person direct expense context.
-- PREPARED ONLY. Requires 011 (group lifecycle) before application.
begin;

alter table public."group"
  add column if not exists direct_pair_low uuid,
  add column if not exists direct_pair_high uuid;

alter table public."group"
  drop constraint if exists direct_pair_order_check;
alter table public."group"
  add constraint direct_pair_order_check
  check ((direct_pair_low is null and direct_pair_high is null)
      or (direct_pair_low is not null and direct_pair_high is not null and direct_pair_low < direct_pair_high));

drop index if exists public.direct_group_pair_key;
create unique index direct_group_pair_key
  on public."group" (direct_pair_low, direct_pair_high)
  where direct_pair_low is not null;

create or replace function public.direct_group_membership_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_low uuid;
  v_high uuid;
begin
  select g.direct_pair_low, g.direct_pair_high into v_low, v_high
    from public."group" g
   where g.id = coalesce(new.group_id, old.group_id);
  if v_low is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if tg_op = 'INSERT' then
    if new.user_id not in (v_low, v_high) then
      raise exception 'Direct groups accept exactly the two paired members';
    end if;
    if new.active is false then
      raise exception 'A direct-group membership cannot begin inactive';
    end if;
    return new;
  elsif tg_op = 'UPDATE' then
    if new.group_id is distinct from old.group_id or new.user_id is distinct from old.user_id
       or new.active is distinct from old.active then
      raise exception 'Direct-group membership changes are disabled; resolve debts instead';
    end if;
    return new;
  else
    raise exception 'Direct-group membership cannot be removed; financial history must be preserved';
  end if;
end;
$$;

drop trigger if exists direct_group_membership_guard on public.user_group;
create trigger direct_group_membership_guard
  before insert or update or delete on public.user_group
  for each row execute function public.direct_group_membership_guard();

create or replace function public.direct_group_identity_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.direct_pair_low is not null and (
       new.direct_pair_low is distinct from old.direct_pair_low
       or new.direct_pair_high is distinct from old.direct_pair_high) then
    raise exception 'A direct group cannot be converted into another context';
  end if;
  return new;
end;
$$;

drop trigger if exists direct_group_identity_guard on public."group";
create trigger direct_group_identity_guard
  before update on public."group"
  for each row execute function public.direct_group_identity_guard();

revoke all on function public.direct_group_membership_guard() from public, anon, authenticated;
revoke all on function public.direct_group_identity_guard() from public, anon, authenticated;

commit;
