-- RPC: accept a friend request.
-- Run this in the Supabase SQL Editor.
--
-- Called from the app as:
--   supabase.rpc("accept_friend_request", { p_user_id, p_sender_id })
-- where p_user_id is the receiver (the user accepting) and p_sender_id is the
-- user who sent the request.
--
-- It inserts the symmetric friendship into public.friend (user1_id < user2_id)
-- and removes the pending request. Safe to call twice (ON CONFLICT DO NOTHING).

create or replace function public.accept_friend_request(
  p_user_id uuid,
  p_sender_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_user_id = p_sender_id then
    raise exception 'Cannot accept a friend request from yourself';
  end if;

  if not exists (
    select 1
    from public.friend_request
    where sender_id = p_sender_id
      and receiver_id = p_user_id
  ) then
    raise exception 'Friend request not found';
  end if;

  insert into public.friend (user1_id, user2_id)
  values (
    least(p_user_id, p_sender_id),
    greatest(p_user_id, p_sender_id)
  )
  on conflict do nothing;

  delete from public.friend_request
  where sender_id = p_sender_id
    and receiver_id = p_user_id;
end;
$$;

revoke all on function public.accept_friend_request(uuid, uuid) from public;
grant execute on function public.accept_friend_request(uuid, uuid) to authenticated;
