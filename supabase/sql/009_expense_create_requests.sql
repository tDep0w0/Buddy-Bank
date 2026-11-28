begin;

-- Keep original responses even if the expense is edited/deleted. Deliberately
-- no cascading foreign keys: a successful request key must not become reusable.
create table public.expense_create_request (
  actor_id uuid not null,
  request_id uuid not null,
  payload_hash bytea not null check (octet_length(payload_hash) = 32),
  response jsonb not null check (jsonb_typeof(response) = 'object'),
  created_at timestamptz not null default now(),
  primary key (actor_id, request_id)
);

alter table public.expense_create_request enable row level security;
revoke all on public.expense_create_request from public, anon, authenticated;
-- Same direct privileged SQLAlchemy connection used for expense mutations.
-- No PostgREST, client role or RPC needs access to this table.
revoke all on public.expense_create_request from service_role;

commit;
