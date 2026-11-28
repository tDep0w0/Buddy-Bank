-- Phase 10 checkpoint 10C: partial payments, confirmation state and corrections.
-- PREPARED ONLY. Requires 007 and 013. Existing applied settlements stay applied.
begin;

alter table public.settlement
  add column if not exists status text not null default 'applied_legacy',
  add column if not exists financial_effect_applied boolean not null default true,
  add column if not exists payment_method text,
  add column if not exists note text,
  add column if not exists occurred_on date,
  add column if not exists confirmed_at timestamptz,
  add column if not exists confirmed_by uuid,
  add column if not exists disputed_at timestamptz,
  add column if not exists disputed_by uuid,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid,
  add column if not exists reversal_correction_id uuid;

alter table public.settlement
  drop constraint if exists settlement_status_check;
alter table public.settlement
  add constraint settlement_status_check
  check (status in ('reported', 'confirmed', 'disputed', 'cancelled', 'reversed', 'applied_legacy'));
alter table public.settlement
  drop constraint if exists settlement_method_check;
alter table public.settlement
  add constraint settlement_method_check
  check (payment_method is null or payment_method in ('cash', 'venmo', 'zelle', 'bank_transfer', 'other'));
alter table public.settlement
  drop constraint if exists settlement_note_length_check;
alter table public.settlement
  add constraint settlement_note_length_check check (length(note) <= 500);
alter table public.settlement
  drop constraint if exists settlement_terminal_fields_check;
alter table public.settlement
  add constraint settlement_terminal_fields_check check (
    status <> 'confirmed' or confirmed_at is not null
  );

create index if not exists settlement_pending_pair_idx
  on public.settlement (group_id, borrower_id, lender_id, created_at)
  where status in ('reported', 'disputed');
create index if not exists settlement_status_created_idx
  on public.settlement (group_id, status, created_at desc, id);

create table if not exists public.settlement_correction (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public."group"(id) on delete restrict,
  settlement_id uuid not null references public.settlement(id) on delete restrict,
  requester_id uuid not null references public."user"(id) on delete restrict,
  approver_id uuid references public."user"(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  reason text not null check (length(btrim(reason)) between 1 and 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  constraint correction_distinct_approver check (approver_id is null or approver_id <> requester_id),
  constraint correction_resolution_check check ((status = 'pending') = (resolved_at is null and approver_id is null)),
  unique (settlement_id, requester_id, idempotency_key)
);
create unique index if not exists settlement_correction_one_pending
  on public.settlement_correction (settlement_id) where status = 'pending';
create unique index if not exists settlement_correction_one_approved
  on public.settlement_correction (settlement_id) where status = 'approved';
create index if not exists settlement_correction_inbox
  on public.settlement_correction (group_id, status, created_at desc, id);
alter table public.settlement_correction enable row level security;
revoke all on public.settlement, public.settlement_correction from public, anon, authenticated;
grant select on public.settlement, public.settlement_correction to authenticated;
grant select, insert, update on public.settlement, public.settlement_correction to service_role;

commit;
