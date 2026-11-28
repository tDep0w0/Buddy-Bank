-- Version: 006
-- Purpose: make the `receipts` bucket private and replace permissive storage
-- policies with scoped, authenticated INSERT-only object access.
-- STATUS: PREPARED ONLY. Do NOT run against the live Supabase project without a
-- separate human-reviewed deployment decision. No live bucket/policy was changed.
--
-- Design contract:
--   * Durable object name: `<group_id>/<uuid>.<jpg|jpeg|png|webp>`.
--   * Only an authenticated member of that group may INSERT into the bucket.
--   * Clients do not receive SELECT/UPDATE/DELETE policies; the FastAPI backend
--     uses the privileged storage client to validate metadata and issue a fresh
--     short-lived signed URL after its own membership check.
--   * `expense.receipt_image_url` stores this path, never a public/signed URL.
--
-- Preconditions:
--   1. Apply 001-005 first. `public.expense_contract_group_ids()` from 004 is
--      required by the INSERT policy.
--   2. Snapshot current `storage.buckets` and `pg_policies` rows.
--   3. Confirm the backend uses a service-role key that is never shipped to clients.

begin;

-- Fail closed if live has storage policies this prepared script does not know
-- about. The named policies below are the permissive ones found in the audit.
drop policy if exists "Enable insert for all users" on storage.objects;
drop policy if exists "Enable read access for all users" on storage.objects;
drop policy if exists "Enable update for all users" on storage.objects;
drop policy if exists "Enable delete for all users" on storage.objects;
drop policy if exists "Give anon users access to JPG images in folder 1lnm9mj_0" on storage.objects;
drop policy if exists "Give anon users access to JPG images in folder 1lnm9mj_1" on storage.objects;
drop policy if exists "Give anon users access to JPG images in folder 1lnm9mj_2" on storage.objects;
drop policy if exists "Give anon users access to JPG images in folder 1lnm9mj_3" on storage.objects;
drop policy if exists "Enable insert for all users" on storage.buckets;
drop policy if exists "Enable read access for all users" on storage.buckets;
drop policy if exists "Enable update for all users" on storage.buckets;
drop policy if exists "Enable delete for all users" on storage.buckets;

do $$
declare
  v_unknown text;
begin
  select string_agg(tablename || '.' || policyname, ', ' order by tablename, policyname)
    into v_unknown
    from pg_policies
   where schemaname = 'storage'
     and tablename in ('objects', 'buckets')
     and policyname not in (
       'expense_contract_receipt_insert',
       'expense_contract_receipt_bucket_select'
     );
  if v_unknown is not null then
    raise exception '006 preflight: unrecognised storage policies remain: %', v_unknown;
  end if;
end $$;

alter table storage.objects enable row level security;
alter table storage.buckets enable row level security;

revoke all on storage.objects from public, anon, authenticated;
revoke all on storage.buckets from public, anon, authenticated;
grant select on storage.buckets to authenticated;
grant insert on storage.objects to authenticated;
grant select, insert, update, delete on storage.objects to service_role;
grant all on storage.buckets to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts',
  'receipts',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do update
   set public = false,
       file_size_limit = 5242880,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']::text[];

create policy expense_contract_receipt_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] in (
      select public.expense_contract_group_ids()::text
    )
    and owner = auth.uid()::text
  );

create policy expense_contract_receipt_bucket_select on storage.buckets
  for select to authenticated
  using (id = 'receipts');

do $$
declare
  v_bucket record;
begin
  select public, file_size_limit, allowed_mime_types into v_bucket
    from storage.buckets where id = 'receipts';
  if v_bucket.public
     or v_bucket.file_size_limit is distinct from 5242880
     or v_bucket.allowed_mime_types is distinct from
        array['image/jpeg', 'image/png', 'image/webp']::text[] then
    raise exception '006 preflight: receipts bucket is not private and constrained';
  end if;
end $$;

commit;
