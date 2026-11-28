-- Hardened replacements for the three live group/friendship RPCs.
-- PREPARED ONLY: do not apply to the live Supabase project without review,
-- backup and a separate deployment decision.
--
-- Why this file exists:
--   * Live catalog inspection found create_group, accept_friend_request and
--     update_group are NOT SECURITY DEFINER and accept client-supplied user IDs.
--   * Live update_group deletes every user_group row for the group and inserts
--     a client-supplied member list without ownership or target validation.
--   * EXECUTE is currently granted to PUBLIC, anon, authenticated and
--     service_role.
--
-- These replacements derive the actor from auth.uid(), reject spoofed IDs,
-- validate all target profiles, use a fixed empty search_path with fully
-- qualified references, and grant EXECUTE only to authenticated/service_role.
--
-- Residual decision: the live schema has no group owner/admin column, so
-- update_group cannot distinguish a creator from an ordinary member. Until a
-- reviewed ownership model exists, it is deliberately append-only for
-- membership (no removals). Direct group DELETE remains disabled; see 004.

create or replace function public.create_group(
  p_creator_id uuid,
  p_name text,
  p_image_url text,
  p_member_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_group_id uuid;
  v_member uuid;
  v_members uuid[];
  v_expected integer;
  v_found integer;
begin
  if v_actor is null then
    raise exception 'RPC requires an authenticated user';
  end if;
  if p_creator_id is distinct from v_actor then
    raise exception 'create_group: creator must be the authenticated user';
  end if;
  if p_name is null or length(btrim(p_name)) = 0 then
    raise exception 'Group name is required';
  end if;
  if not exists (select 1 from public."user" u where u.id = v_actor) then
    raise exception 'create_group: authenticated user has no profile';
  end if;
  if exists (
    select 1
      from unnest(coalesce(p_member_ids, array[]::uuid[])) as m
     where m is null
  ) then
    raise exception 'create_group: member ids must not contain null';
  end if;

  select array_agg(distinct m)
    into v_members
    from unnest(array[v_actor] || coalesce(p_member_ids, array[]::uuid[])) as m;

  select count(*) into v_expected from unnest(v_members) as m;
  select count(distinct u.id) into v_found
    from public."user" u
    join unnest(v_members) as m on m = u.id;
  if v_found <> v_expected then
    raise exception 'create_group: unknown member id';
  end if;

  insert into public."group" (id, name, image_url)
  values (pg_catalog.gen_random_uuid(), btrim(p_name), nullif(p_image_url, ''))
  returning id into v_group_id;

  foreach v_member in array v_members loop
    insert into public.user_group (user_id, group_id)
    values (v_member, v_group_id)
    on conflict do nothing;
  end loop;

  return v_group_id;
end;
$$;

create or replace function public.accept_friend_request(
  p_user_id uuid,
  p_sender_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'RPC requires an authenticated user';
  end if;
  if p_user_id is distinct from v_actor then
    raise exception 'accept_friend_request: receiver must be the authenticated user';
  end if;
  if p_user_id = p_sender_id then
    raise exception 'Cannot accept a friend request from yourself';
  end if;

  if not exists (
    select 1
      from public.friend_request fr
     where fr.sender_id = p_sender_id
       and fr.receiver_id = v_actor
  ) then
    raise exception 'Friend request not found';
  end if;

  insert into public.friend (user1_id, user2_id)
  values (least(v_actor, p_sender_id), greatest(v_actor, p_sender_id))
  on conflict do nothing;

  delete from public.friend_request fr
   where fr.sender_id = p_sender_id
     and fr.receiver_id = v_actor;
end;
$$;

create or replace function public.update_group(
  p_user_id uuid,
  p_group_id uuid,
  p_name text,
  p_image_url text,
  p_member_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_member uuid;
  v_members uuid[];
  v_expected integer;
  v_found integer;
  v_removed integer;
begin
  if v_actor is null then
    raise exception 'RPC requires an authenticated user';
  end if;
  if p_user_id is distinct from v_actor then
    raise exception 'update_group: user must be the authenticated user';
  end if;
  if p_name is null or length(btrim(p_name)) = 0 then
    raise exception 'Group name is required';
  end if;
  if not exists (select 1 from public."group" g where g.id = p_group_id) then
    raise exception 'update_group: group not found';
  end if;
  if not exists (
    select 1 from public.user_group ug
     where ug.group_id = p_group_id and ug.user_id = v_actor
  ) then
    raise exception 'update_group: actor is not a group member';
  end if;
  if exists (
    select 1
      from unnest(coalesce(p_member_ids, array[]::uuid[])) as m
     where m is null
  ) then
    raise exception 'update_group: member ids must not contain null';
  end if;

  select array_agg(distinct m)
    into v_members
    from unnest(array[v_actor] || coalesce(p_member_ids, array[]::uuid[])) as m;

  select count(*) into v_expected from unnest(v_members) as m;
  select count(distinct u.id) into v_found
    from public."user" u
    join unnest(v_members) as m on m = u.id;
  if v_found <> v_expected then
    raise exception 'update_group: unknown member id';
  end if;

  -- No group-owner column exists yet. Prevent membership removal through this
  -- RPC until an ownership/role model is reviewed and implemented.
  select count(*) into v_removed
    from public.user_group ug
   where ug.group_id = p_group_id
     and not (ug.user_id = any(v_members));
  if v_removed > 0 then
    raise exception 'update_group: removing members is disabled';
  end if;

  update public."group" g
     set name = btrim(p_name),
         image_url = nullif(p_image_url, '')
   where g.id = p_group_id;

  foreach v_member in array v_members loop
    insert into public.user_group (user_id, group_id)
    values (v_member, p_group_id)
    on conflict do nothing;
  end loop;

  return p_group_id;
end;
$$;

revoke all on function public.create_group(uuid, text, text, uuid[]) from public;
revoke all on function public.accept_friend_request(uuid, uuid) from public;
revoke all on function public.update_group(uuid, uuid, text, text, uuid[]) from public;

revoke all on function public.create_group(uuid, text, text, uuid[]) from anon;
revoke all on function public.accept_friend_request(uuid, uuid) from anon;
revoke all on function public.update_group(uuid, uuid, text, text, uuid[]) from anon;

grant execute on function public.create_group(uuid, text, text, uuid[]) to authenticated, service_role;
grant execute on function public.accept_friend_request(uuid, uuid) to authenticated, service_role;
grant execute on function public.update_group(uuid, uuid, text, text, uuid[]) to authenticated, service_role;
