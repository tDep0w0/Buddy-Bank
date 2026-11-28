-- Fresh, empty project only. Supabase owns auth and storage schemas.
begin;
set local search_path = public;
do $$
begin
  if to_regclass('auth.users') is null or to_regclass('storage.objects') is null then
    raise exception 'Initialize the test Auth/Storage provider first';
  end if;
  if exists (select from auth.users) then
    raise exception 'Fresh test project must not have Auth accounts yet';
  end if;
end $$;

create type public. expense_category as enum
  ('general', 'fd', 'transport', 'shopping', 'entertainment');

create table public."user" (
  id uuid primary key,
  username text not null,
  constraint profiles_username_key unique (username),
  realname text not null,
  created_at timestamptz not null default now(),
  image_url text,
  constraint users_id_fkey foreign key (id) references auth.users(id)
    on delete cascade on update cascade
);

create table public."group" (
  id uuid primary key,
  name text not null,
  created_at timestamptz not null default now(),
  image_url text
);

create table public.user_group (
  user_id uuid not null,
  group_id uuid not null,
  balance double precision not null default 0,
  expense double precision not null default 0,
  primary key (user_id, group_id),
  constraint user_group_user_id_fkey foreign key (user_id)
    references public."user"(id) on delete cascade on update cascade,
  constraint user_group_group_id_fkey foreign key (group_id)
    references public."group"(id) on delete cascade on update cascade
);

create table public.expense (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  group_id uuid not null,
  payer_id uuid not null,
  amount double precision not null,
  category public.expense_category not null default 'general',
  description text,
  receipt_image_url text,
  constraint expense_group_id_fkey foreign key (group_id)
    references public."group"(id) on delete cascade on update cascade,
  constraint expenses_payer_id_fkey foreign key (payer_id)
    references public."user"(id) on delete cascade on update cascade
);

create table public.receipt_item (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null,
  name text not null,
  price double precision not null,
  created_at timestamptz not null default now(),
  constraint receipt_items_expense_id_fkey foreign key (expense_id)
    references public.expense(id) on delete cascade on update cascade
);

create table public.expense_split (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null,
  receipt_item_id uuid,
  user_id uuid not null,
  amount double precision not null,
  created_at timestamptz not null default now(),
  constraint expense_split_expense_id_fkey foreign key (expense_id)
    references public.expense(id) on delete cascade on update cascade,
  constraint expense_split_receipt_item_id_fkey foreign key (receipt_item_id)
    references public.receipt_item(id) on delete cascade on update cascade,
  constraint expense_splits_user_id_fkey foreign key (user_id)
    references public."user"(id) on delete cascade on update cascade
);

create table public.debt (
  group_id uuid not null,
  lender_id uuid not null,
  borrower_id uuid not null,
  amount double precision not null,
  is_paid boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (group_id, lender_id, borrower_id),
  constraint debts_group_id_fkey foreign key (group_id)
    references public."group"(id) on delete cascade on update cascade,
  constraint debts_lender_id_fkey foreign key (lender_id)
    references public."user"(id) on delete cascade on update cascade,
  constraint debts_borrower_id_fkey foreign key (borrower_id)
    references public."user"(id) on delete cascade on update cascade
);

create table public.friend (
  user1_id uuid not null,
  user2_id uuid not null,
  check (user1_id < user2_id),
  primary key (user2_id, user1_id),
  constraint "Friends_user1_id_fkey" foreign key (user1_id)
    references public."user"(id) on delete cascade on update cascade,
  constraint "Friends_user2_id_fkey" foreign key (user2_id)
    references public."user"(id) on delete cascade on update cascade
);

create table public.friend_request (
  sender_id uuid not null,
  receiver_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (sender_id, receiver_id),
  constraint friend_request_sender_id_fkey foreign key (sender_id)
    references public."user"(id),
  constraint friend_request_receiver_id_fkey foreign key (receiver_id)
    references public."user"(id)
);

-- Profile writes go through FastAPI. Authenticated profile lookup is used by
-- group/friend embeds and the existing user discovery flow.
alter table public."user" enable row level security;
alter table public.friend enable row level security;
alter table public.friend_request enable row level security;
revoke all on public."user", public.friend, public.friend_request from public, anon, authenticated;
grant select on public."user" to authenticated;
create policy profile_authenticated_read on public."user" for select to authenticated using (true);
grant select, delete on public.friend to authenticated;
create policy friend_participant_read on public.friend for select to authenticated using (auth.uid() in (user1_id, user2_id));
create policy friend_participant_delete on public.friend for delete to authenticated using (auth.uid() in (user1_id, user2_id));
grant select, insert, delete on public.friend_request to authenticated;
create policy friend_request_participant_read on public.friend_request for select to authenticated using (auth.uid() in (sender_id, receiver_id));
create policy friend_request_sender_insert on public.friend_request for insert to authenticated with check (auth.uid() = sender_id and sender_id <> receiver_id);
create policy friend_request_participant_delete on public.friend_request for delete to authenticated using (auth.uid() in (sender_id, receiver_id));
grant all on public."user", public.friend, public.friend_request to service_role;
commit;
