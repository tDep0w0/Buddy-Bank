-- RPC: create a group and add the creator + selected members to user_group.
-- Run this in the Supabase SQL Editor.
--
-- Called from the app as:
--   supabase.rpc("create_group", {
--     p_creator_id, p_name, p_image_url, p_member_ids
--   })
-- Returns the new group id (uuid).

create or replace function public.create_group(
  p_creator_id uuid,
  p_name text,
  p_image_url text,
  p_member_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group_id uuid;
  v_member uuid;
  v_members uuid[];
begin
  if p_name is null or length(trim(p_name)) = 0 then
    raise exception 'Group name is required';
  end if;

  insert into public."group" (name, image_url)
  values (trim(p_name), nullif(p_image_url, ''))
  returning id into v_group_id;

  -- Deduplicated set of creator + members.
  select array_agg(distinct m)
    into v_members
  from unnest(array[p_creator_id] || coalesce(p_member_ids, array[]::uuid[])) as m;

  foreach v_member in array v_members loop
    insert into public.user_group (user_id, group_id)
    values (v_member, v_group_id)
    on conflict do nothing;
  end loop;

  return v_group_id;
end;
$$;

revoke all on function public.create_group(uuid, text, text, uuid[]) from public;
grant execute on function public.create_group(uuid, text, text, uuid[]) to authenticated;
