# Development reset report

**Current status: VERIFIED — authorized development reset completed.** The initial blocked checkpoint is retained below; see the executed-reset section for current evidence.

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

## Authorized hosted reset — executed 2026-11-29 UTC

The owner resolved the scope blocker. HTTPS and PostgreSQL hostname/certificate verification both succeeded against `bxzvsnxjjohblxhgnqco`; the PostgreSQL connection used the Supabase CA. The exact eight Auth IDs and original single Storage object matched the private inventory. A new mode-0600 `legacy-public.dump` (45,781 bytes) was restored into a disposable PostgreSQL 17 database with dependency stubs; all nine row counts matched. Receipt bytes were separately backed up outside Git. The dump includes public application data, not a managed Auth/Storage backup.

The disposable rehearsal preserved the Auth set and Realtime publication and rejected mismatched identities. A second, always-rolled-back hosted rehearsal caught provider-owned Storage DDL and a UUID/text mismatch. The renderer asserts existing RLS instead of changing the managed table and casts the legacy owner field to text before the later migration installs the current owner check.

Execution order: transactionally replace only the allowlisted application objects, reinstall through `018`, seed three zero-state profiles, and notify PostgREST; then delete the one proven receipt using the Storage API; then remove the five obsolete Auth users using the Auth Admin API. `RESTRICT` prevents dropping unknown dependents. On SQL failure roll back; after a committed SQL phase, inventory each external resource and reconcile from observed state rather than rerunning the renderer. A fully deleted Auth user cannot be restored from this public dump. For emergency application recovery, restore the PostgreSQL dump into disposable storage first; the old schema requires legacy Auth FK targets, so restoring to hosted after Auth deletion requires a separately reviewed mapping rather than direct replay.

**VERIFIED:** five obsolete accounts and one obsolete receipt removed; exactly three accounts kept, with original IDs, identities, verified emails and metadata unchanged and existing passwords still working. Three valid profiles and no pre-existing group/friend/financial rows at the acceptance gate. Hosted: **17 application tables, 98 PostgreSQL constraints** (all public constraint kinds), 46 indexes, 17 public functions, 13 non-internal application triggers and 13 public policies; all 17 tables have RLS. Realtime membership preserved. Receipts private. Public TypeScript types generated against the installed schema, then compiled. Ordinary-user hosted RLS, RPC and storage evidence is recorded in the E2E report.
