begin;

alter table public.user_group
  add column active boolean not null default true,
  add column departed_at timestamptz,
  add column role text not null default 'member',
  add constraint user_group_assignable_role check (role in ('member', 'admin')),
  add constraint user_group_inactive_history check (active or (departed_at is not null and role = 'member' and balance = 0)),
  add constraint user_group_active_identity unique (group_id, user_id, active);

alter table public."group"
  add column owner_id uuid,
  add column ownership_unresolved boolean not null default true,
  add column owner_active boolean generated always as (true) stored,
  add column archived_at timestamptz,
  add constraint group_owner_state check ((owner_id is null) = ownership_unresolved),
  add constraint group_active_owner_fkey foreign key (id, owner_id, owner_active)
    references public.user_group (group_id, user_id, active) deferrable initially deferred;
-- Existing groups are unresolved. Newly inserted groups must name an active owner.
alter table public."group" alter column ownership_unresolved set default false;

create table public.group_invitation (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public."group"(id) on delete restrict,
  inviter_id uuid not null references public."user"(id) on delete restrict,
  invitee_id uuid not null references public."user"(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  check (inviter_id <> invitee_id),
  check ((status = 'pending') = (resolved_at is null))
);
create unique index group_invitation_one_pending on public.group_invitation (group_id, invitee_id) where status = 'pending';
create index group_invitation_inbox on public.group_invitation (invitee_id, status, created_at desc);
create index group_invitation_group on public.group_invitation (group_id, created_at desc);
create index user_group_active_actor on public.user_group (user_id, group_id) where active;
alter table public.group_invitation enable row level security;
revoke all on public.group_invitation from public, anon, authenticated, service_role;

-- Remove all legacy overloads from API roles. Do not expose a second write path.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in ('create_group', 'update_group')
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    if has_function_privilege('authenticated', f, 'EXECUTE') or has_function_privilege('anon', f, 'EXECUTE') then
      raise exception 'Legacy group RPC still callable: %', f;
    end if;
  end loop;
end $$;

create or replace function public.expense_contract_group_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select group_id from public.user_group where user_id = auth.uid() and active
$$;

create or replace function public.expense_contract_can_read_expense(p_expense_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.expense e join public.user_group ug on ug.group_id = e.group_id
    where e.id = p_expense_id and ug.user_id = auth.uid() and ug.active
  )
$$;

alter policy expense_contract_user_group_select on public.user_group
  using (group_id in (select public.expense_contract_group_ids()));

-- Archive does not affect historical reads, but blocks fresh receipt uploads.
alter policy expense_contract_receipt_insert on storage.objects with check (
  bucket_id = 'receipts' and exists (
    select 1 from public."group" g
    where g.id::text = (storage.foldername(objects.name))[1] and g.archived_at is null
      and g.id in (select public.expense_contract_group_ids())
  ) and coalesce(to_jsonb(objects)->>'owner_id', to_jsonb(objects)->>'owner') = auth.uid()::text
);

commit;
