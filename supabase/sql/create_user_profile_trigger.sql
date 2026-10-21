-- Auto-create a public.user profile row whenever a new auth user signs up.
-- Run this in the Supabase SQL Editor.
--
-- The signup screen sends name/username via signUp options.data, which Supabase
-- stores in auth.users.raw_user_meta_data. This trigger copies them into
-- public.user. If the requested username is taken, a short unique suffix is
-- appended so signup never fails on the unique constraint.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_username text;
  v_realname text;
begin
  v_username := coalesce(
    new.raw_user_meta_data ->> 'username',
    split_part(new.email, '@', 1)
  );
  v_realname := coalesce(
    new.raw_user_meta_data ->> 'full_name',
    split_part(new.email, '@', 1)
  );

  -- Ensure uniqueness: on collision, append a short fragment of the user id.
  if exists (select 1 from public.user where public.user.username = v_username) then
    v_username := v_username || '_' || substr(new.id::text, 1, 8);
  end if;

  insert into public.user (id, username, realname)
  values (new.id, v_username, v_realname);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
