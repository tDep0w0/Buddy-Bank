# Supabase SQL scripts

Run these in the [Supabase SQL Editor](https://supabase.com/dashboard/project/_/sql/new)
of your project, **in order**, after the base schema (tables) already exists.

| Script | Phase | Purpose |
|---|---|---|
| `create_user_profile_trigger.sql` | 1 | Auto-create a `public.user` row when a new auth user signs up |
| `accept_friend_request.sql` | 2 | RPC: accept a friend request (moves it to the `friend` table) |
| `create_group.sql` | 3 | RPC: create a group and add all members to `user_group` |

Each script is idempotent where possible (`CREATE OR REPLACE`,
`DROP FUNCTION IF EXISTS`, `CREATE OR REPLACE TRIGGER`).

> Note: this directory is part of the app codebase and **is committed** to git.
> Never put secrets (keys, passwords) in these files.
