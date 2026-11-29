# Development reset report

**Status: BLOCKED — destructive reset intentionally not performed.**

This report records the pre-reset verification performed on 2026-11-28. No Auth user, application row, Storage object, or schema object was deleted, updated, or recreated.

## Verified target environment

- Supabase project ref: `bxzvsnxjjohblxhgnqco` (safe identifier only).
- `backend/.env` `SUPABASE_URL` and `frontend/.env` `EXPO_PUBLIC_SUPABASE_URL` target the same project.
- Database host is the configured Supabase pooler; `current_database()` is `postgres`; PostgreSQL `17.6`.
- Admin REST credential has permission to list Auth users (`200`).

## Credential safety

- `.env.e2e.local` exists, is git-ignored, untracked, and contains only the six documented variables.
- Credentials were loaded only at runtime. No password, token, email, or Auth user ID is published here.
- Accounts are referred to only as A, B, and C.

## Auth account verification

| Check | Result |
| --- | --- |
| A / B / C present in target project | VERIFIED |
| A / B / C password sign-in | VERIFIED |
| Total Auth users from `X-Total-Count` | 8 |
| Unmatched/other Auth users | 5 |
| Unconfirmed Auth users | 1 |
| Created-month distribution | 2026-01: 4, 2026-11: 4 |
| Application profile rows | 4 |

The owner authorized three newly created accounts and a clean development reset. The project actually contains five additional Auth accounts, four of them created months earlier and one unconfirmed on the same date as A/B/C. Their ownership cannot be verified from the available evidence. Per the authorization rules, destructive work was stopped before any reset, Auth deletion, or financial cleanup.

## Backup

A recoverable, non-committed JSON backup of the public application database and schema metadata was created outside Git:

- Path: `/private/var/folders/qr/d3hchf191j538bgztw74p7n40000gn/T/opencode/buddy-bank-reset/backup-20261128-184702.json`
- Mode: `0600`
- Size: `111930` bytes
- SHA-256: `d20c5059a6ac7eb5f9026d289ecdf3b5e3e46d7f8fb6462ac5d054e9258f4f07`
- Row-count verification: all tables matched (debt 4, expense 15, expense_split 96, friend 5, friend_request 0, group 5, receipt_item 18, user 4, user_group 13).
- Metadata sections: columns, constraints, extensions, functions, indexes, policies, schema grants, table grants, tables, triggers, views.

`psql`/`pg_dump` are unavailable on this host; the backup was produced with `backend/venv/bin/python` and `asyncpg`.

## Existing schema and Storage inventory

- Public tables: 9 old-schema tables.
- Functions: `accept_friend_request`, `create_group`, `update_group`; triggers: 0; policies: 21; indexes: 12.
- Storage buckets: one `receipts` bucket, `public: true`, with one object. No object names, signed URLs, or image data are published.
- The public flag on `receipts` conflicts with the intended private receipt policy and needs owner review.
- Additive installation of migrations `009`–`018` was assessed and is **not** safe on this old schema: some migrations rewrite existing rows, drop/recreate constraints, or abort on missing prerequisites.

## Reset plan (not executed)

If the owner verifies the five additional accounts and decides the project is disposable, the next run must re-confirm project ref and A/B/C IDs, use the verified backup, remove obsolete Auth users through the supported admin API, delete application rows in dependency order, apply a private adapted renderer that skips the fresh-project Auth guard, recreate zero-balance profiles for A/B/C, make `receipts` private, validate RLS/RPC/Storage, and regenerate frontend types.

## Post-reset validation status

| Requirement | Status |
| --- | --- |
| A/B/C still exist and authenticate | VERIFIED before reset; not re-verified after reset |
| Auth IDs unchanged | BLOCKED — reset not performed |
| Profiles valid | BLOCKED — old schema only |
| Financial records zero | BLOCKED — reset not performed |
| Latest schema installed | BLOCKED — reset not performed |
| RLS/RPC/Storage validated against latest schema | BLOCKED |
| Generated types match latest schema | NOT EXECUTED — do not claim generation |
