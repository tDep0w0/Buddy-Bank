begin;
create table public.expense_refund (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expense(id) on delete restrict,
  actor_id uuid not null references public."user"(id) on delete restrict,
  request_id uuid not null,
  payload_hash bytea not null check (octet_length(payload_hash) = 32),
  amount numeric(12,2) not null check (amount > 0),
  occurred_on date not null,
  note text check (length(note) <= 500),
  created_at timestamptz not null default now(),
  unique (actor_id, request_id)
);
create index expense_refund_history on public.expense_refund(expense_id, created_at, id);
create table public.expense_refund_allocation (
  refund_id uuid not null references public.expense_refund(id) on delete restrict,
  user_id uuid not null references public."user"(id) on delete restrict,
  recipient boolean not null,
  amount numeric(12,2) not null check (amount > 0),
  primary key (refund_id, recipient, user_id)
);
alter table public.expense_refund enable row level security;
alter table public.expense_refund_allocation enable row level security;
-- Backend only. Never expose fingerprints, keys or history via direct writes.
revoke all on public.expense_refund, public.expense_refund_allocation from public, anon, authenticated, service_role;
create function public.reject_refund_change() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Refund history is immutable' using errcode = '23514';
end; $$;
create trigger refund_immutable before update or delete on public.expense_refund for each row execute function public.reject_refund_change();
create trigger refund_allocation_immutable before update or delete on public.expense_refund_allocation for each row execute function public.reject_refund_change();
revoke all on function public.reject_refund_change() from public, anon, authenticated, service_role;
create function public.check_refund_totals() returns trigger language plpgsql set search_path = '' as $$
declare key uuid;
begin
  if tg_table_name = 'expense_refund' then key := new.id; else key := new.refund_id; end if;
  if exists (select 1 from public.expense_refund r where r.id = key and (
    r.amount is distinct from (select sum(amount) from public.expense_refund_allocation where refund_id = key and recipient)
    or r.amount is distinct from (select sum(amount) from public.expense_refund_allocation where refund_id = key and not recipient)
  )) then raise exception 'Refund must reconcile' using errcode = '23514'; end if;
  return null;
end; $$;
create constraint trigger refund_totals after insert on public.expense_refund deferrable initially deferred for each row execute function public.check_refund_totals();
create constraint trigger refund_allocation_totals after insert on public.expense_refund_allocation deferrable initially deferred for each row execute function public.check_refund_totals();
revoke all on function public.check_refund_totals() from public, anon, authenticated, service_role;
commit;
