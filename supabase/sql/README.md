# Supabase SQL scripts

Run these in the [Supabase SQL Editor](https://supabase.com/dashboard/project/_/sql/new)
of your project, **in order**, after the base schema (tables) already exists.

| Script | Phase | Purpose |
|---|---|---|
| `create_user_profile_trigger.sql` | 1 | Auto-create a `public.user` row when a new auth user signs up |
| `accept_friend_request.sql` | 2 | RPC: accept a friend request (moves it to the `friend` table) |
| `create_group.sql` | 3 | RPC: create a group and add all members to `user_group` |
| `001_add_expense_created_by.sql` | 4 | Prepared migration: nullable `expense.created_by` FK with index |

Each script is idempotent where possible (`CREATE OR REPLACE`,
`DROP FUNCTION IF EXISTS`, `CREATE OR REPLACE TRIGGER`).

> Note: this directory is part of the app codebase and **is committed** to git.
> Never put secrets (keys, passwords) in these files.

## Versioned migrations (prepared, not applied)

`001_*` is a reviewed migration file only. It was **not** applied to any real
database during local development. Apply steps:

1. Verify the live schema against the assumptions documented at the top of the
   migration (especially the FK target `public.user(id)`).
2. Apply `001_add_expense_created_by.sql` before deploying backend code that
   writes `created_by`; keep existing rows `NULL` — never backfill from
   `payer_id`.
3. Regenerate `frontend/src/types/database.ts` from the live database after
   the migration is applied. The current `created_by` addition in that file is
   marked manual/pending regeneration.

Rollback is documented inside the migration. Rolling back `001` destroys all
creator information written since deployment.
