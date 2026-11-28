-- Phase 5 settlement ledger. Prepared locally; apply only after migrations
-- 001-006 (including 006_private_receipt_storage.sql) and after confirming the
-- database has the NUMERIC(12,2) financial columns.
-- This migration preserves every existing debt row. Legacy is_paid rows remain
-- untouched and are not copied into settlement history because their actor and
-- payment timestamp are unknown.

begin;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'debt'
       and column_name = 'amount' and data_type = 'numeric'
       and numeric_precision = 12 and numeric_scale = 2
  ) then
    raise exception '006 preflight: public.debt.amount must be NUMERIC(12,2); apply 002 first';
  end if;
end
$$;

alter table public.debt
  add column if not exists id uuid default gen_random_uuid();
update public.debt set id = gen_random_uuid() where id is null;
alter table public.debt alter column id set default gen_random_uuid();
alter table public.debt alter column id set not null;

do $$
declare
  v_constraint record;
begin
  for v_constraint in
    select conname from pg_constraint
     where conrelid = 'public.debt'::regclass and contype = 'p'
  loop
    execute format('alter table public.debt drop constraint %I', v_constraint.conname);
  end loop;
end
$$;

alter table public.debt add constraint debt_id_pkey primary key (id);
create unique index if not exists debt_current_obligation_key
  on public.debt (group_id, lender_id, borrower_id)
  where is_paid = false;

create table if not exists public.settlement (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  borrower_id uuid not null,
  lender_id uuid not null,
  amount numeric(12,2) not null,
  recorded_by uuid not null,
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  constraint settlement_positive_amount_check check (amount > 0),
  constraint settlement_distinct_members_check check (borrower_id <> lender_id),
  constraint settlement_idempotency_key unique (group_id, idempotency_key),
  constraint settlement_group_id_fkey foreign key (group_id)
    references public."group"(id) on delete restrict on update cascade,
  constraint settlement_borrower_id_fkey foreign key (borrower_id)
    references public."user"(id) on delete restrict on update cascade,
  constraint settlement_lender_id_fkey foreign key (lender_id)
    references public."user"(id) on delete restrict on update cascade,
  constraint settlement_recorded_by_fkey foreign key (recorded_by)
    references public."user"(id) on delete restrict on update cascade
);

create index if not exists settlement_group_created_idx
  on public.settlement (group_id, created_at desc, id);

alter table public.settlement enable row level security;
revoke all on public.settlement from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on public.settlement from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on public.settlement from authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert on public.settlement to service_role';
  end if;
end
$$;

comment on table public.settlement is
  'Offline settlement history. Legacy paid debt rows are intentionally not backfilled.';

commit;
