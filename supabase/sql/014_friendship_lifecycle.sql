-- Phase 10 checkpoint 10A: durable friend-request lifecycle.
-- PREPARED ONLY. Apply only to an approved isolated/migrated schema, never to
-- the live Supabase project without owner approval and backup.
begin;

alter table public.friend_request
  add column if not exists id uuid,
  add column if not exists status text not null default 'pending',
  add column if not exists resolved_at timestamptz,
  add column if not exists resolved_by uuid,
  add column if not exists idempotency_key uuid;

update public.friend_request set id = gen_random_uuid() where id is null;
alter table public.friend_request alter column id set default gen_random_uuid();
alter table public.friend_request alter column id set not null;

do $$
declare v_constraint record;
begin
  for v_constraint in
    select conname from pg_constraint
     where conrelid = 'public.friend_request'::regclass and contype = 'p'
  loop
    execute format('alter table public.friend_request drop constraint %I', v_constraint.conname);
  end loop;
end $$;
alter table public.friend_request add constraint friend_request_pkey primary key (id);

drop index if exists public.unique_friend_request_pair;
alter table public.friend_request
  drop constraint if exists friend_request_no_self_check;
alter table public.friend_request
  add constraint friend_request_no_self_check check (sender_id <> receiver_id);
alter table public.friend_request
  drop constraint if exists friend_request_status_check;
alter table public.friend_request
  add constraint friend_request_status_check
  check (status in ('pending', 'accepted', 'declined', 'cancelled', 'revoked'));
alter table public.friend_request
  drop constraint if exists friend_request_resolution_check;
alter table public.friend_request
  add constraint friend_request_resolution_check
  check ((status = 'pending') = (resolved_at is null and resolved_by is null));

create unique index if not exists friend_request_one_pending_pair
  on public.friend_request (least(sender_id, receiver_id), greatest(sender_id, receiver_id))
  where status = 'pending';
create unique index if not exists friend_request_sender_idempotency
  on public.friend_request (sender_id, idempotency_key)
  where idempotency_key is not null;
create index if not exists friend_request_incoming
  on public.friend_request (receiver_id, status, created_at desc, id);
create index if not exists friend_request_outgoing
  on public.friend_request (sender_id, status, created_at desc, id);

-- One canonical unordered friendship already exists through friend's ordering
-- check and key. Add the same explicit pair guard for clarity.
alter table public.friend
  drop constraint if exists friend_no_self_check;
alter table public.friend
  add constraint friend_no_self_check check (user1_id < user2_id);

-- Remove permissive client write paths. The backend uses a verified actor and
-- service-role grants; authenticated clients may read search/status data but
-- must call the backend API for every transition.
alter table public.friend_request enable row level security;
alter table public.friend enable row level security;
revoke all on public.friend_request, public.friend from public, anon, authenticated;
grant select on public.friend_request, public.friend to authenticated;
grant select, insert, update, delete on public.friend_request, public.friend to service_role;

-- Replace the legacy delete-on-accept RPC with a status-aware atomic path.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = 'accept_friend_request'
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end $$;

create or replace function public.accept_friend_request(p_sender_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_low uuid := least(v_actor, p_sender_id);
  v_high uuid := greatest(v_actor, p_sender_id);
  v_request public.friend_request%rowtype;
begin
  if v_actor is null or p_sender_id is null or v_actor = p_sender_id then
    raise exception 'Invalid friend request acceptance';
  end if;
  perform pg_advisory_xact_lock(
    hashtextextended(v_low::text || ':' || v_high::text, 0));
  select * into v_request from public.friend_request fr
   where fr.sender_id = p_sender_id and fr.receiver_id = v_actor and fr.status = 'pending'
   for update;
  if not found then
    raise exception 'Friend request is no longer pending';
  end if;
  update public.friend_request
     set status = 'accepted', resolved_at = now(), resolved_by = v_actor
   where id = v_request.id;
  insert into public.friend (user1_id, user2_id) values (v_low, v_high)
  on conflict do nothing;
  update public.friend_request
     set status = 'revoked', resolved_at = now(), resolved_by = v_actor
   where least(sender_id, receiver_id) = v_low
     and greatest(sender_id, receiver_id) = v_high
     and status = 'pending'
     and id <> v_request.id;
  return v_request.id;
end;
$$;

revoke all on function public.accept_friend_request(uuid) from public, anon;
grant execute on function public.accept_friend_request(uuid) to authenticated, service_role;

commit;
