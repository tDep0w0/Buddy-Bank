# Current-state audit

## Repository and runtime

- Started with a clean `main`; `origin/main` independently confirmed at `101190b476733f10840dcc8a25dcbba58b2d373f`. Compared with the previous reviewed `e3de8bc`, the delta was the Xcode DeviceHub shim and docs. Existing phase and worktree branches were not changed.
- CI uses PostgreSQL 16 with a disposable test DSN, Python 3.12, Node 22.23.5, npm lockfile and Gitleaks. The lockfile resolves Expo 54.0.38, RN 0.81.5 and Vitest 5.1.2. No SDK upgrade planned. Local Node 22.23.5 bundles npm 10.9.9; backend venv Python 3.12.5.
- Xcode 27.2 is selected. `Simulator.app` is absent; `DeviceHub.app` exists. iOS 18.1 and 27.2 runtimes were listed; iPhone 16 Plus (18.1) was booted. Previous `101190b` launch opened Expo Go and Metro bundled 1457 modules; not multi-user E2E. Current IP `172.31.2.69` differs from the previously documented `10.0.0.248`; backend `/health` responds on loopback only. Physical LAN path and compatible SDK 54 Expo Go on actual iPhone have not been verified. OpenRouter key presence only.

## Code inventory and verified gaps

- Backend: FastAPI routers for users, receipts, expense CRUD and full settlements. Bearer validation is server-side. SQLAlchemy accounting uses exact Decimal, derives debt from balances, and serializes financial writes through a group advisory lock and ordered membership row locks. Expense PUT reverses/reapplies allocations but has no stale-edit check; expense POST has no server idempotency. Attachment path shape is validated, but expense writes do not currently check actual Storage object ownership. Settlement metadata, partial amounts and history corrections are absent.
- Frontend: Groups/Friends/Profile tabs, native auth routes and callback, secondary group/detail/expense/review/debt routes. React local state and a global review singleton; no centralized session guard or shared refresh policy. Expense detail knows creator, list does not. Edit service exists but is unwired; group detail Edit is a stub. Group search uses an outer embedded filter and can map a null group; requests can arrive out of order. Friends collapses all balances to settled. Receipt failure offers sample money; focus reinitializes participants. Date UI component is unwired; no occurrence fields exist. Google UI and native PKCE flow are incomplete; current callback URL can be derived from backend IP.
- Group/friend reads and operations partly use direct Supabase queries/RPCs (typed in `frontend/src/types/database.ts`); backend covers financial mutations plus profile/storage workflows. Group `update_group` exists but its legacy live authorization differs from the hardened proposal. Do not wire member removal to it. Profile bootstrap uses service role but name conflict handling silently appends a suffix and uses a non-atomic read/check/upsert pattern.
- SQL: `001` nullable creator, `002` exact financial types + reconciliation/report, `003` history FKs, `004` grants/RLS, `005` RPCs, `006` private receipts, `007` settlements. Existing account lifecycle policy docs are proposals, not approval. Integration fixture constructs a representative pre-migration schema; it is not a fresh Supabase deployment test.

## Hosted read-only observations (2026-11-28)

Read-only PostgreSQL transaction queried `information_schema.columns`, `to_regclass`, `to_regprocedure`, `pg_constraint`, `pg_proc`, `pg_policies`, `storage.buckets` and aggregate ledger totals. No credentials, account IDs or group IDs reported; no writes. No migration registry, `expense.created_by`, `debt.id`, preflight function, or `settlement` table. Six money columns are `double precision`; five history FKs still cascade; three group/friend RPCs lack definer/search-path hardening. 21 `public`-schema policies, all include the `public` role; 18 names start with `Enable `. `receipts` is public; `avatars` absent. One aggregate discrepancy remains: stored allocated expense `360.00`, canonical expense total `596.00`, difference `236.00`. One legacy paid debt totals `70.00`; no event or ownership inferred. Hosted data cannot verify the hardened workflows; a separate approved disposable Supabase project has not been provisioned here.

## Baseline (`101190b` before feature edits)

| Check | Result |
| --- | --- |
| `BUDDY_BANK_TEST_DATABASE_URL=postgresql+asyncpg://buddy_bank_ci:test_password@127.0.0.1:55437/buddy_bank_test_product venv/bin/python -m pytest -q -ra` from `backend` | 192 passed, 0 skipped; 4 warnings (AnyIO alias, SQLAlchemy inherited columns, Storage client timeout/verify deprecations) |
| `npm ci` from `frontend` | 1015 packages installed; deprecated dependencies noted; 45 advisories reported (34 moderate, 11 high); no fixes attempted |
| `npm run lint`, `npm run typecheck`, `npm test` | 0 lint errors / 7 warnings; typecheck passes; 36 tests in 5 files pass |
| `npx expo install --check`, `npx --yes expo-doctor` | Dependencies up to date; 18/18 checks |
| `npx expo export --platform ios --output-dir "$(mktemp -d)/buddy-bank-ios-baseline"` | iOS export succeeded (1333 modules); not runtime E2E |
