# Test strategy

**Phase 11.5:** unit tests cover theme state and storage restoration, selected semantic contrast pairs, exact currency and member perspective, date provenance, responsive breakpoint decisions, coalesced Home refresh and actor separation, and complete-data spending/category projections. They do not validate native geometry, gestures, or VoiceOver. Run the [Simulator matrix](VISUAL-QA-CHECKLIST.md) separately with the retained development data; keep real screenshot evidence outside Git. Scan the actual `origin/main..HEAD` PR range with Gitleaks before push.

**Phase 11 checkpoint:** **251 PostgreSQL/backend and 253 frontend tests passed** (see [exact evidence](PHASE-11-REPORT.md)); retained checkpoints were Phase 10 `251/125`, Phase 9 `236/66`, Phase 8 `218/59`, Phase 7 `203/47`. Upgrade integration tests start from legacy fixtures and verify pre-010 hashes, paid history, and simultaneous lifecycle/financial requests against real PostgreSQL. Fresh install uses the exact sanitized renderer in a separate schema rehearsal. Auth exchanges, receipt AI and Storage calls are mocked or represented by stand-ins locally. The [isolated Supabase runbook](SUPABASE-TEST-SETUP.md) defines actual provider/Storage, Simulator/iPhone and multi-account E2E; a render or `/health` response cannot satisfy those gates.

Use unit tests for exact arithmetic, validators, DTOs, drafts and navigation decisions. Integration tests exercise FastAPI + PostgreSQL transactions, authorization and two-request races; test absence of unauthorized writes as well as response status. Keep RLS/RPC/Storage SQL rehearsals separate from actual Supabase integration. Run unit and database suites before checkpoints; no silent skips when integration is expected.

Phase 9 adds these local layers:

- Exact vectors: `$120` percentage/shares, 3 drinks `$18` at `2:1`, cent remainders and lexical ties, zero-cent calculated allocations and max weights.
- PostgreSQL migration/upgrade: one backfilled payer per legacy expense, deferred alias/total checks, receipt metadata preservation, immutable refund triggers and unchanged balances/debts/settlements.
- Financial races: two concurrent refunds capped at remaining payer contribution, refund-versus-edit/delete, stale `If-Match`, actor-scoped replay equality, archive rejection and zero-sum restoration after settlement.
- Receipt unit/integration: strict extraction schema, hostile/malformed/timeouts, `$57.15` reconciliation to `[1905, 2540, 1270]` cents, `$60.00` blocked by `$2.85`, quantity rules, persistence, mismatch rejection and versioned endpoint statuses.
- Frontend units: reconciler, item allocation, decimal-cent parsing, scoped draft isolation/CAS/replay and stale request guard. UI-only paths (attach-gallery review, batch assignment, camera/physical iPhone) remain explicitly **IMPLEMENTED**, not **TESTED** on a device.

Phase 10 adds these local layers:

- Friend lifecycle: actor-verified request/send/accept/decline/cancel/remove, unordered-pair advisory locks, replay, one canonical two-person direct group, preserved shared history.
- Payment lifecycle: borrower report with no balance effect, recipient confirmation under group lock with single application, dispute/cancel, append-only full-reversal corrections with approval/rejection, `410` retired direct-write route, idempotency and stale-actor guards.
- Authorized reads: global incoming/outgoing reports, global/group/friend activity, per-group debts, legacy paid history, archived read-only behavior and status filters.
- Frontend units: authenticated actor-bound fetch wrapper, exact payment form/intent validation, finance projections, payment workflow, debt and friend API contracts. Baseline was `76 passed across 16 files`; Phase 10 added 49 tests for `125 passed across 22 files`. The historical `66` was the Phase 9 checkpoint and `19` was a subset, not a full-suite count.

Phase 11 adds these local layers (backend unchanged):

- Service helpers: complete-authorized Home projection, eligible Add Expense contexts, activity links, stable activity ordering, gross per-group balance cards, complete-only spending summaries and privacy-safe receipt cache keys. No partial total, transfer-as-spending, cross-group netting or relabeled legacy settlement.
- State helpers: view phases with background refresh preservation, actor-scoped sync invalidation, sanitized error classes, toast queue, consequence confirmations, dirty-navigation decisions, keyboard/layout/motion/haptic/offline/string/a11y helpers.
- Frontend units: Phase 11 added 128 tests over Phase 10 — `54 state`, `69 service`, `5 theme` — for `253 passed across 43 files`. Real hosted/device/VoiceOver/hardware checks remain explicitly BLOCKED.

```bash
docker run --rm -d --name buddy-bank-product-test \
  -e POSTGRES_USER=buddy_bank_ci -e POSTGRES_PASSWORD=test_password \
  -e POSTGRES_DB=buddy_bank_test_product \
  -p 127.0.0.1:55437:5432 postgres:16-alpine
cd backend
BUDDY_BANK_TEST_DATABASE_URL=postgresql+asyncpg://buddy_bank_ci:test_password@127.0.0.1:55437/buddy_bank_test_product \
  venv/bin/python -m pytest -q -ra
```

Fixtures reset the named database schemas. Never point them at a shared system. The sample password is for that throwaway container only. Stop it with `docker stop buddy-bank-product-test`; no volume is reused.

```bash
# Separate shell at repository root, Node 22.23.5 / npm 10.9.9
cd frontend
npm ci
npm run lint
npm run typecheck
npm test
npx expo install --check
npx --yes expo-doctor
npx expo export --platform ios --output-dir "$(mktemp -d)/buddy-bank-ios-export"
```

On an **approved isolated Supabase** project, follow the migration plan and local demo guide to configure auth callback allowlists and storage. Start backend with `uvicorn app.main:app --reload --host 0.0.0.0 --port 8000` in its venv (use loopback for simulator only). From root, after `npm ci`, apply `./scripts/patch-expo-xcode27.sh` when using Xcode 27. From `frontend`, run `EXPO_OFFLINE=1 npx expo start --ios --port 8081` if compatible Expo Go is already installed. For physical iPhone use `npx expo start --host lan --port 8081` and `EXPO_PUBLIC_API_URL=http://<Mac-LAN-IP>:8000/api`, same network, plus a matching SDK 54 Expo Go or a separately provisioned compatible development build. The App Store build may not match SDK 54; do not claim support without checking.

Record static checks, unit, DB integration, bundle, simulator UI, real iPhone and multi-user E2E as separate evidence. E2E uses 2–3 disposable accounts and exercises the full invitation, expense/receipt/refund, settlement, group lifecycle and account-switch scenarios in T03. Include after-each-event balances/debts, stale retries, user isolation and cross-device refresh behavior. No live financial test writes.

## Runtime audit addendum (2026-11-28)

Read-only hosted measurements were added to `PERFORMANCE-AUDIT.md`: login A/B/C, `/health`, direct DB round trip, Home/Groups/Friends/Group Detail/Friend Detail/Spending request counts and latencies. These are evidence, not pass claims: 76/80 authenticated calls failed because the hosted schema predates migrations needed by the backend.

The targeted API client regression suite passed 7/7 after adding network-error classification. Full suites and hosted E2E remain gated by the blocked reset. No credential, token, email, ID, or receipt content was written to reports.

## Full validation run (2026-11-28)

| Check | Result |
| --- | --- |
| Backend pytest (disposable PostgreSQL container) | 251 passed, 4 pre-existing warnings |
| Frontend `npm ci` (Node 22.23.5 / npm 10.9.9) | passed; 46 advisories reported, no forced major fixes applied |
| Frontend lint | 0 errors, 8 pre-existing warnings |
| Frontend typecheck | passed |
| Frontend Vitest | 43 files, 253 tests passed |
| Expo Doctor | 18/18 checks passed |
| iOS export (`expo export --platform ios`) | passed, 1419 modules bundled |
| Gitleaks Git-history scan | 1 finding: synthetic placeholder string in `errorMap.test.ts`; no real secret, no allowlist added |
| Gitleaks filesystem scan with `--no-git` | 4 findings, all in ignored `.env` files; not committed |

Hosted authenticated E2E remains blocked by the reset preconditions documented in `AUTHENTICATED-E2E-REPORT.md`.

### Authorized hosted validation follow-up

The local rebuild rehearsal is a separate regression alongside the unchanged fresh-project and upgrade tests. Frontend validation: `npm ci`, lint (zero warnings/errors), typecheck, 43 files / 253 Vitest tests, Expo compatibility and Doctor (18/18), and iOS export passed. The eight warnings were reproduced before editing: six unused definitions, one import order issue and one unstable/stale header callback dependency. These were fixed rather than suppressed.

Backend: 253 passed against disposable PostgreSQL, including fresh-schema and historical preservation coverage. Hosted read matrix: 80/80 successful after the runtime fixes and using valid query parameters. The frontend install reports 46 dependency advisories; no forced upgrade was applied.

[GitHub Actions run 46224805595](https://github.com/tDep0w0/Buddy-Bank/actions/runs/46224805595) passed backend, frontend and secret-scan at `c2e83eeacafc15dc6ff64fee85fd54c12984705f`, the implementation checkpoint before the final documentation follow-up.

GitHub's prior Gitleaks log showed v8.24.3 and `--no-merges --first-parent 6315c10^..50e5513` (six commits). The earlier local v8.30.1 whole-history scan included the off-range `2f1b372` synthetic fixture; the directory scan also included ignored dotenv files. The synthetic assignment was changed without dropping the redaction assertion; no check bypass, allowlist, or history rewrite was applied.
