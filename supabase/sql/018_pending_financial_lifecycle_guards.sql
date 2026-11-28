-- Phase 10: group lifecycle must not strand unresolved payment state.
-- PREPARED ONLY. Requires 014-017. Ordinary zero-balance departures still work.
begin;

create or replace function public.group_has_unresolved_payment(p_group_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.settlement s
     where s.group_id = p_group_id and s.status in ('reported', 'disputed'))
      or exists (
    select 1 from public.settlement_correction c
     where c.group_id = p_group_id and c.status = 'pending');
$$;

create or replace function public.member_has_unresolved_finance(p_group_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_group ug
     where ug.group_id = p_group_id and ug.user_id = p_user_id and ug.balance <> 0)
      or exists (
    select 1 from public.debt d
     where d.group_id = p_group_id and not d.is_paid and d.amount > 0
       and (d.borrower_id = p_user_id or d.lender_id = p_user_id))
      or exists (
    select 1 from public.settlement s
     where s.group_id = p_group_id and s.status in ('reported', 'disputed')
       and (s.borrower_id = p_user_id or s.lender_id = p_user_id))
      or exists (
    select 1 from public.settlement_correction c
     where c.group_id = p_group_id and c.status = 'pending'
       and (c.requester_id = p_user_id or c.approver_id = p_user_id));
$$;

create or replace function public.financial_lifecycle_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'group' then
    if new.archived_at is not null and old.archived_at is null
       and public.group_has_unresolved_payment(new.id) then
      raise exception 'Resolve pending payment reports and corrections before archiving';
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' and public.member_has_unresolved_finance(old.group_id, old.user_id) then
    raise exception 'Resolve financial obligations before leaving this group';
  end if;
  if new.active is false and old.active
     and public.member_has_unresolved_finance(old.group_id, old.user_id) then
    raise exception 'Resolve financial obligations before leaving this group';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists financial_lifecycle_group_guard on public."group";
create trigger financial_lifecycle_group_guard
  before update on public."group"
  for each row execute function public.financial_lifecycle_guard();
drop trigger if exists financial_lifecycle_member_guard on public.user_group;
create trigger financial_lifecycle_member_guard
  before delete or update on public.user_group
  for each row execute function public.financial_lifecycle_guard();
revoke all on function public.group_has_unresolved_payment(uuid) from public, anon;
revoke all on function public.member_has_unresolved_finance(uuid, uuid) from public, anon;
revoke all on function public.financial_lifecycle_guard() from public, anon, authenticated;

commit;
