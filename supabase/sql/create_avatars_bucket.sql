-- Public bucket for profile avatars.
-- The backend avatar endpoint now creates this bucket automatically on first
-- use, but you can also run this manually in the Supabase SQL Editor.
-- No storage policies are required: uploads go through the backend service
-- role, and objects are read from the public URL.

insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update
set public = excluded.public;
