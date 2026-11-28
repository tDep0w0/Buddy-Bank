-- Phase 10 checkpoint 10D: append-only financial activity.
-- PREPARED ONLY. Every event is written in the same transaction as its mutation.
begin;

create table if not exists public.financial_activity (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public."group"(id) on delete restrict,
  event_type text not null check (event_type in (
    'expense_created', 'expense_updated', 'expense_deleted', 'expense_reversed',
    'refund_recorded', 'payment_reported', 'payment_confirmed', 'payment_disputed',
    'payment_cancelled', 'correction_requested', 'correction_approved', 'correction_rejected',
    'settlement_reversed', 'legacy_record')),
  actor_id uuid references public."user"(id) on delete set null,
  subject_type text not null check (subject_type in (
    'expense', 'refund', 'settlement', 'correction', 'legacy')),
  subject_id uuid not null,
  amount numeric(12,2),
  occurred_on date,
  metadata jsonb not null default '{}'::jsonb,
  dedupe_key text not null unique,
  created_at timestamptz not null default now()
);
create index if not exists financial_activity_group_order
  on public.financial_activity (group_id, created_at desc, id desc);
create index if not exists financial_activity_subject
  on public.financial_activity (subject_type, subject_id, created_at desc);
create index if not exists financial_activity_actor
  on public.financial_activity (actor_id, created_at desc) where actor_id is not null;
alter table public.financial_activity enable row level security;
revoke all on public.financial_activity from public, anon, authenticated;
grant select on public.financial_activity to authenticated;
grant select, insert on public.financial_activity to service_role;

create or replace function public.reject_financial_activity_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Financial activity is append-only' using errcode = '23514';
end; $$;
drop trigger if exists financial_activity_immutable on public.financial_activity;
create trigger financial_activity_immutable
  before update or delete on public.financial_activity
  for each row execute function public.reject_financial_activity_change();
revoke all on function public.reject_financial_activity_change() from public, anon, authenticated, service_role;

commit;
