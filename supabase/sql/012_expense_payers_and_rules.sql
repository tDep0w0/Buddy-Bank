begin;
lock table public.expense in access exclusive mode;
alter table public.expense add column allocation_rule jsonb, add column receipt_summary jsonb,
  add column merchant text check (length(merchant) <= 160);
alter table public.receipt_item add column allocation_rule jsonb, add column line_detail jsonb;

create table public.expense_payer (
  expense_id uuid not null references public.expense(id) on delete cascade,
  user_id uuid not null references public."user"(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  primary key (expense_id, user_id)
);
insert into public.expense_payer select id, payer_id, amount from public.expense;
create index expense_payer_user on public.expense_payer(user_id, expense_id);
create index expense_group_effective_date on public.expense(group_id, (coalesce(occurred_on, (created_at at time zone 'UTC')::date)), id);
alter table public.expense_payer enable row level security;
revoke all on public.expense_payer from public, anon, authenticated, service_role;
grant select on public.expense_payer to authenticated;
create policy expense_payer_read on public.expense_payer for select to authenticated
  using (public.expense_contract_can_read_expense(expense_id));

create function public.seed_expense_payer() returns trigger language plpgsql set search_path = '' as $$
begin
  insert into public.expense_payer values (new.id, new.payer_id, new.amount);
  return new;
end; $$;
create trigger seed_expense_payer after insert on public.expense for each row execute function public.seed_expense_payer();
revoke all on function public.seed_expense_payer() from public, anon, authenticated, service_role;

create function public.check_expense_payers() returns trigger language plpgsql set search_path = '' as $$
declare key uuid;
begin
  if tg_table_name = 'expense' then key := new.id;
  elsif tg_op = 'DELETE' then key := old.expense_id;
  else
    if tg_op = 'UPDATE' and old.expense_id <> new.expense_id then raise exception 'Cannot move payer contribution'; end if;
    key := new.expense_id;
  end if;
  if exists(select 1 from public.expense e where e.id = key and (
    e.amount is distinct from (select sum(p.amount) from public.expense_payer p where p.expense_id = key)
    or not exists(select 1 from public.expense_payer p where p.expense_id = key and p.user_id = e.payer_id)
  )) then raise exception 'Payer contributions must reconcile to the expense' using errcode = '23514'; end if;
  return null;
end; $$;
create constraint trigger expense_check_payers after insert or update on public.expense
  deferrable initially deferred for each row execute function public.check_expense_payers();
create constraint trigger payer_check_expense after insert or update or delete on public.expense_payer
  deferrable initially deferred for each row execute function public.check_expense_payers();
revoke all on function public.check_expense_payers() from public, anon, authenticated, service_role;
commit;
