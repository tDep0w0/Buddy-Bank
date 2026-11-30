# Product report — local foundations complete, not release acceptance

The [final Phase 11 checkpoint](PHASE-11-FINAL-REPORT.md) documents the avatar fix, validation, and remaining merge gate. Phase 12 is not started as part of this checkpoint.

## 1–3. Status, feature matrix and architecture

Phases 7–10 were merged to `main` by PR #4. Phase 11 (G01–G06, H01–H18) is locally **IMPLEMENTED / TESTED** on `feat/phase11-ux-dashboard-clean`, branched from `main` `eb4de0dd43ed6a991d6111925171684d992d6015`; it is in draft PR #6, not VERIFIED and not merged. [Feature tracker](FEATURE-TRACKER.md) is the per-ID matrix; [architecture decisions](ARCHITECTURE-DECISIONS.md) separate accepted boundaries from future proposals.

## 4–8. Data, implementation, finance and security

- [Migration plan](DATABASE-MIGRATION-PLAN.md): migrations `001`–`007` and `009`–`018` install fresh in a disposable local PostgreSQL rehearsal (`FRESH_SCHEMA_OK tables=17 constraints=34`). Upgrade rehearsal preserved `$100.00` two-payer expense, two payers, `$10.00` refund, `$70.00` legacy paid debt, zero-sum balances and no fabricated activity (`UPGRADE_PRESERVATION_OK expense=100 payers=2 refunds=1 legacy_paid_debt=70 fabricated_activity=0`). No hosted Supabase schema, storage or ledger write was made.
- Hosted read-only evidence still shows a `$236.00` discrepancy and a `$70.00` legacy paid debt; neither was changed. Hosted migration, Auth/Storage/RLS/RPC verification and generated types remain BLOCKED pending an approved isolated project.
- Phase 10 friend lifecycle: actor-verified requests, cancellation/acceptance/decline/removal, friend detail, shared groups, per-group balances, direct two-person expense contexts and an account-scoped badge. [Friendship](../friendship-api-contract.md) and [direct expense](../direct-expense-api-contract.md) contracts record the exact API.
- Phase 10 payment lifecycle: ordinary payment is a borrower report followed by recipient confirmation under a group lock; the effect applies once. The retired direct-settlement POST returns `410 Gone` and writes nothing. Corrections are append-only full reversals requested by one party and approved/rejected by the other; pending reports are cancelled/disputed, not reversed. Legacy applied settlements remain applied and are never relabeled confirmed. [Settlement](../settlement-api-contract.md), [activity](../financial-activity-api-contract.md) and [lifecycle spec](SETTLEMENT-LIFECYCLE-SPEC.md) record the rules.
- Decimal/NUMERIC and decimal-string arithmetic remain authoritative server-side; the frontend uses integer cents. Mutations stay atomic, group-locked, actor-verified, membership-scoped, idempotent, revision-safe and append-only where finance history is involved.

## 9–12. Validation, runtime, limitations, and blockers

- Backend: `251 passed, 4 warnings in 32.10s` against disposable PostgreSQL 16; compile check passed.
- Frontend: fresh `npm ci` succeeded (pre-existing ERESOLVE warnings and `46 vulnerabilities (35 moderate, 11 high)`; no forced dependency changes). Phase 10 was `125` tests across `22` files. Phase 11: `npm run lint` passed with 0 errors and 2 pre-existing warnings, `npm run typecheck` passed, `npm test` → `43 passed (43)` files / `253 passed (253)` tests in `759ms`.
- Mobile tooling: `npx expo install --check` → dependencies up to date; `npx expo-doctor` → 18/18. Phase 10 iOS export → `entry-05b89ff1e1c825a54d32fe23f8c07f98.hbc` (4.33 MB); Phase 11 iOS export → `entry-265863e5c46fdcba50183aa1b85154a3.hbc` (4.41 MB).
- GitHub Actions: [PR #4](https://github.com/tDep0w0/Buddy-Bank/pull/4) passed all three required jobs — backend (1m45s), frontend (1m17s) and secret-scan (7s), run `46197080180`. Draft [PR #6](https://github.com/tDep0w0/Buddy-Bank/pull/6) passed all three jobs — backend (1m52s), frontend (42s) and secret-scan (14s), run `46199135294`. Closed PR #5 ends with secret-scan `FAILURE` on a historical fixture; its final run was `46198575304`. Device/hosted checks are local-only evidence and are not CI claims.
- BLOCKED: hosted Auth, RLS, PostgREST RPC, Storage, private bucket, generated types, migrations, approved provider extraction; authenticated mobile E2E, multi-device refresh, physical iPhone, real camera/gallery, VoiceOver/real accessibility and reduced-motion/haptic/cache verification.
- Simulator: Expo Go 54 on the booted iPhone 16 Plus rendered the Phase 10 bundle (`iOS Bundled 749ms`, 1514 modules) and, after a clean Metro rebuild and two runtime fixes, the Phase 11 bundle (`iOS Bundled 6263ms`, 1543 modules, no console warnings/errors) from dummy loopback configuration. OCR showed the Home header, tab bar, `Loading overview…` and `Refresh Home`; no authenticated data or financial flow was exercised. `npx expo start --ios` could not auto-open Simulator because `xcode-select` points away from `/Applications/Xcode.app`, so the URL was opened with `simctl`. Stale pre-rebuild servers produced false module-resolution/SHA-1 errors and were discarded, not worked around.

## 13–14. Startup and Git

Use [test strategy](TEST-STRATEGY.md) for exact disposable PostgreSQL, backend, iOS and phone commands, and [local demo guide](../local-demo-guide.md) for `.env` and current callback configuration. Do not point acceptance flows at the unmigrated hosted database. Backend `/health` alone does not prove domain readiness.

Phases 7–10 were merged from `feat/product-completion` into `main` by [PR #4](https://github.com/tDep0w0/Buddy-Bank/pull/4) at merge commit `e183caadffca678a17c4a58482e758e4e308524a`; post-merge docs commit `eb4de0d` was pushed to `main` and local `main` matched `origin/main`. Active branch is `feat/phase11-ux-dashboard-clean` from `eb4de0d`. The earlier draft PR #5 was closed because its commit history contained an already-replaced high-entropy test fixture; the same final tree was replayed as one clean commit for draft [PR #6](https://github.com/tDep0w0/Buddy-Bank/pull/6). No force-push, allowlist or check bypass was used. Phase 11 remains unmerged.

## 15. Manual acceptance to perform on an approved disposable environment

1. Configure provider callbacks, migrate fresh and upgraded schemas, generate DB types, and verify roles and private storage before writes.
2. Use three disposable accounts. Verify confirmation/login/reset and account switching, connection errors, username conflicts and existing profile preservation.
3. Compare friend gross totals and group breakdowns in both directions. Exercise search, no matches and rapid query changes.
4. Create/edit manual and itemized expenses, retry a timed-out create with the same key, test a stale owner edit, and reject unauthorized edits and attachment replacement. Check exact totals, debt, payment reports and historical rows after each action.
5. Verify that a borrower report does not change balances, that recipient confirmation applies once, that dispute/cancel do not apply, and that correction request/approve/reject reverses exactly once without touching pending reports.
6. Verify archived read-only history, incoming/outgoing global reports, activity links and account-scoped badge refresh after mutations and focus. Exercise the same flows on simulator and physical iPhone, including the Phase 11 Home, Add Expense context picker, group cards, activity links and Spending screen; recheck with multiple devices after Phase 11 is approved for hosted testing.

No hosted writes, deployment, App Store/Play release or Phase 12 work is authorized by this report.
