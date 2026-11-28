# Phase 10 — friend lifecycle, direct contexts and confirmed payments

**Status:** locally **IMPLEMENTED / TESTED** on `feat/product-completion`; **VERIFIED** only for static/local tool evidence. Hosted Supabase, authenticated device and multi-account acceptance remain **BLOCKED**.

This report replaces the earlier “not started” placeholder. Phase 7 initially exposed directed outstanding debts only between friends in shared groups. Phase 10 completes friend management, the group debt graph, direct expense contexts and a confirmed-payment lifecycle without moving money.

## Definitions

- **IMPLEMENTED:** code, API contract, migration and/or screen exists locally.
- **TESTED:** deterministic local unit/integration evidence exists (Vitest, FastAPI + disposable PostgreSQL, schema rehearsal, lint/typecheck/bundle).
- **VERIFIED:** observed on the approved hosted/device environment. Not claimed here.
- **BLOCKED:** cannot be honestly verified locally; requires hosted project, accounts, provider/device approval or owner decision.

## Local evidence

| Evidence | Result |
| --- | --- |
| Backend, disposable PostgreSQL 16 | `251 passed, 4 warnings in 32.10s` |
| Backend compile | `python -m compileall -q app` passed |
| Frontend fresh install | `npm ci` succeeded; pre-existing peer warnings and `46 vulnerabilities (35 moderate, 11 high)` reported, no forced dependency change |
| Frontend lint | `npm run lint` passed |
| Frontend typecheck | `npm run typecheck` passed |
| Frontend tests | `22 passed (22)` files, `125 passed (125)` tests in `567ms` |
| Expo dependencies | `npx expo install --check` → `Dependencies are up to date` |
| Expo Doctor | `npx expo-doctor` → `18/18 checks passed. No issues detected!` |
| iOS export | `npx expo export --platform ios` → 1390 modules, `entry-05b89ff1e1c825a54d32fe23f8c07f98.hbc` (4.33 MB) |
| Fresh schema rehearsal | `FRESH_SCHEMA_OK tables=17 constraints=34` |
| Upgrade preservation rehearsal | `UPGRADE_PRESERVATION_OK expense=100 payers=2 refunds=1 legacy_paid_debt=70 fabricated_activity=0` |
| GitHub Actions | [PR #4](https://github.com/tDep0w0/Buddy-Bank/pull/4): backend PASS (1m45s), frontend PASS (1m17s), secret-scan PASS (7s); all checks successful |

The pre-Phase-10 working baseline was `76 passed across 16 files`; the earlier historical “66 passed” was the Phase 9 checkpoint and “19 passed” was a subset, not the full suite. Phase 10 adds 49 tests for a final `125` across `22` files. See [test strategy](TEST-STRATEGY.md).

## Commits on `feat/product-completion`

Base: `101190b476733f10840dcc8a25dcbba58b2d373f` (`main`/`origin/main` before the PR). Phase 10 work is:

| Commit | Scope |
| --- | --- |
| `f9a637161f7f9b31a416f41b7bec54a6180c648d` | Phase 9 prerequisite: receipt allocation/review helpers |
| `5d16db722540de2be131fab0803362ccbca918b1` | Phase 10 design |
| `8c8a91ee087f455bc9210f7dd6017bb628a94dc3` | Backend friend/direct/finance/settlement implementation and migrations |
| `f622e462fbf2a595b095bd432f806efeb1618508` | API contracts, migration rehearsal and documentation |
| `27f6745b7ef227e5366a12bba3f5afbe1b7a1c5e` | Payment-report `status` query fix and regression test |
| `646122a14409b08d2745858c943f90aee3d8cc23` | Authorized frontend services, screens, components and tests |

## Implemented and tested behavior

### Friend lifecycle (E01–E07, E09)

- **IMPLEMENTED / TESTED:** outgoing and incoming request tabs, sender-only cancellation, actor-verified acceptance/decline, friendship removal, friend detail, shared groups, per-group balances, direct contexts and an account-scoped pending badge.
- Request replay is actor-scoped; concurrent terminal transitions are serialized with a PostgreSQL advisory lock. Removing a friendship does not delete shared debts, expenses, settlements or activity.
- Direct expense contexts are one canonical group per accepted pair (`direct_pair_low`/`direct_pair_high`), reused by ID. The frontend navigates into the existing authorized expense flow; it never writes friendship tables from the client.
- APIs: [friendship contract](../friendship-api-contract.md), [direct expense contract](../direct-expense-api-contract.md).

### Confirmed payment lifecycle (F01–F08)

- **IMPLEMENTED / TESTED:** a borrower creates `POST /api/groups/{group_id}/payment-reports`; this records intent only and does **not** change balances. The recipient calls `POST /api/groups/{group_id}/payment-reports/{id}/confirm`; the effect is applied exactly once under a group lock. Dispute and borrower cancellation are terminal without balance changes.
- Ordinary new payments require confirmation. The retired `POST /api/groups/{group_id}/settlements` returns `410 Gone` with detail `Direct settlement recording is disabled. Use POST /payment-reports; the recipient must confirm the payment before balances change.` and writes nothing.
- Corrections are append-only full reversals: either involved party may request, the other may approve or reject. A pending report must be cancelled or disputed, never reversed. Reversal cannot exceed the original settlement or be applied twice.
- Amounts remain decimal/NUMERIC strings in API and integer cents in the frontend. Outstanding debt subtracts pending reports; overpay, sub-cent, zero, stale and wrong-actor operations are rejected.
- Global incoming/outgoing reports and authorized activity are exposed through `GET /api/finance/payment-reports/incoming`, `/outgoing` and `GET /api/finance/activity`. Group-scoped reports and activity honor active membership; archived groups remain readable for history but reject new writes.
- Legacy applied settlements remain applied and are labeled historical/unknown-confirmation. No fabricated confirmation, payment, date or cross-group settlement is generated.
- APIs: [settlement contract](../settlement-api-contract.md), [financial activity contract](../financial-activity-api-contract.md), [lifecycle spec](SETTLEMENT-LIFECYCLE-SPEC.md).

### Migration rehearsal

Fresh install of `001`–`007` and `009`–`018`, required indexes/grants, `$100.00` two-payer expense, `$10.00` refund, `$70.00` legacy paid debt/applied settlement, zero-sum balances and a pending legacy request were verified in separate disposable local databases. No hosted Supabase write, migration or deployment occurred. The hosted `$236.00` ledger discrepancy and `$70.00` legacy paid debt were not changed. See [migration plan](DATABASE-MIGRATION-PLAN.md) and [SQL README](../../supabase/sql/README.md).

## Not verified locally

- **BLOCKED:** hosted Auth, RLS, PostgREST RPC, Storage, private bucket, generated types, migration application and multi-account E2E.
- **BLOCKED:** authenticated mobile flows, two-device refresh, physical iPhone, real camera/gallery, payment-provider receipts and live financial writes.
- **IMPLEMENTED, not VERIFIED:** new screens and interaction states passed lint/typecheck/unit tests and iOS export; no visual/device acceptance is claimed.
- iOS export succeeded on this Mac. Expo Go 54 on the booted iPhone 16 Plus rendered the current iOS bundle from a dummy loopback configuration (`iOS Bundled 749ms`, 1514 modules); OCR of the screenshot showed the sign-in screen (`Welcome Back`, Email, Password, Login, Google, Sign Up). This confirms an unauthenticated render only; no Phase 10 screen or authenticated financial flow was exercised. `npx expo start --ios` could not auto-open Simulator because `xcode-select` points away from `/Applications/Xcode.app`, so the bundle was opened via `simctl openurl`.

## Acceptance

Phase 10 was merged into `main` by [PR #4](https://github.com/tDep0w0/Buddy-Bank/pull/4) at merge commit `e183caadffca678a17c4a58482e758e4e308524a`. Local `main` and `origin/main` were fast-forwarded to that commit. This is still not release acceptance and does not authorize hosted writes or deployment.
