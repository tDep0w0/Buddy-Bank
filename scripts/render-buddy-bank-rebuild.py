#!/usr/bin/env python3
"""Render (never execute) the transactional Phase 11 rebuild for the known legacy schema."""

import re
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def render() -> str:
    fresh = subprocess.check_output(
        ["bash", str(ROOT / "scripts/render-supabase-test-schema.sh")], text=True
    )
    auth_guard = "if exists (select from auth.users) then"
    if fresh.count(auth_guard) != 1:
        raise ValueError("Fresh schema Auth guard changed; review the rebuild")
    fresh = fresh.replace(
        auth_guard,
        "if (select array_agg(id order by id) from auth.users) is distinct from "
        "array(select unnest(current_setting('buddy_bank.expected_auth')::uuid[]) order by 1) then",
    ).replace("Fresh test project must not have Auth accounts yet", "Unexpected Auth account set")
    # Historical scripts each own a transaction. The rebuild caller owns a single
    # outer transaction; only strip standalone, top-level transaction markers.
    fresh, markers = re.subn(r"(?im)^(?:begin|commit);[ \t]*\n", "", fresh)
    if markers != 30:
        raise ValueError(f"Unexpected migration transaction marker count: {markers}")
    storage_rls = ("alter table storage.objects enable row level security;\n"
                   "alter table storage.buckets enable row level security;")
    if fresh.count(storage_rls) != 1:
        raise ValueError("Storage RLS setup changed; review the rebuild")
    # Hosted tables are provider-owned. Require existing RLS instead of changing it.
    fresh = fresh.replace(storage_rls, """do $$
begin
  if (select count(*) from pg_class where relrowsecurity
      and oid in ('storage.objects'::regclass, 'storage.buckets'::regclass)) <> 2 then
    raise exception 'Provider Storage RLS is not enabled';
  end if;
end $$;""")
    owner_check = "and owner = auth.uid()::text"
    if fresh.count(owner_check) != 1:
        raise ValueError("Storage owner check changed; review the rebuild")
    fresh = fresh.replace(owner_check, "and owner::text = auth.uid()::text")
    return """
-- Execute inside a caller-owned transaction, after verifying inventory and backup.
-- Set buddy_bank.expected_auth and buddy_bank.preserved_auth transaction-locally.
set local search_path = public;
do $$
declare
  expected uuid[] := current_setting('buddy_bank.expected_auth')::uuid[];
  preserved uuid[] := current_setting('buddy_bank.preserved_auth')::uuid[];
begin
  if cardinality(preserved) <> 3 or cardinality(expected) <> 8
    or (select count(distinct id) from unnest(preserved) as id) <> 3
    or not preserved <@ expected
    or (select array_agg(id order by id) from auth.users) is distinct from
       array(select unnest(expected) order by 1) then
    raise exception 'Unexpected Auth account scope';
  end if;
end $$;

-- Preserve Realtime membership on tables replaced by the rebuild.
create temporary table buddy_bank_realtime_members on commit drop as
  select tablename from pg_publication_tables
  where pubname = 'supabase_realtime' and schemaname = 'public'
    and tablename in ('user', 'group', 'friend', 'friend_request');

-- Keep the schema and managed providers. RESTRICT rejects unknown dependents.
drop function public.update_group(uuid, uuid, text, text, uuid[]) restrict;
drop function public.create_group(uuid, text, text, uuid[]) restrict;
drop function public.accept_friend_request(uuid, uuid) restrict;
drop table public.expense_split, public.receipt_item, public.expense,
  public.debt, public.user_group, public.friend_request, public.friend,
  public."group", public."user" restrict;
drop type public.expense_category restrict;
""" + fresh + """
insert into public."user" (id, username, realname)
select id, 'buddy_e2e_' || chr(96 + ord::integer), 'Test ' || chr(64 + ord::integer)
from unnest(current_setting('buddy_bank.preserved_auth')::uuid[]) with ordinality as a(id, ord);
do $$
declare r record;
begin
  for r in select tablename from buddy_bank_realtime_members loop
    execute format('alter publication supabase_realtime add table public.%I', r.tablename);
  end loop;
end $$;
notify pgrst, 'reload schema';
"""


if __name__ == "__main__":
    print(render(), end="")
