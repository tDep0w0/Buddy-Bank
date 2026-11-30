# Phase 11 — Home, spending and shared UX foundations

See the [final Phase 11 report](PHASE-11-FINAL-REPORT.md) for the Create Group avatar fix and the remaining merge gate.

**Follow-up:** [Phase 11.5](PHASE-11.5-UI-UX-REPORT.md) supersedes this baseline's visual design and tracks Simulator evidence separately from prior [hosted API verification](AUTHENTICATED-E2E-REPORT.md).

**Status:** locally **IMPLEMENTED / TESTED** on `feat/phase11-ux-dashboard-clean` from `main` `eb4de0dd43ed6a991d6111925171684d992d6015`. G01–G06 and H01–H18 have local helper/screen evidence. Hosted, authenticated-device and real accessibility/hardware acceptance remain **BLOCKED**. Phase 11 is in draft [PR #6](https://github.com/tDep0w0/Buddy-Bank/pull/6) and remains unmerged.

## Definitions

- **IMPLEMENTED:** local code, screen, component or pure helper exists.
- **TESTED:** deterministic local Vitest evidence exists; lint/typecheck/iOS export also passed.
- **VERIFIED:** observed on approved hosted/device environment. Not claimed here.
- **BLOCKED:** cannot be honestly verified locally; requires hosted project, accounts, provider/device approval or owner decision.

## Local evidence

| Evidence | Result |
| --- | --- |
| Frontend tests | `43 passed (43)` files, `253 passed (253)` tests in `759ms` |
| Phase 11 delta | +21 files, +128 tests over Phase 10 (`125` across `22` files) |
| State helpers | `13 passed (13)` files, `54 passed (54)` tests |
| Service helpers | `7 passed (7)` files, `69 passed (69)` tests |
| Theme helpers | `1 passed (1)` file, `5 passed (5)` tests |
| Frontend lint | `npm run lint` passed, 0 errors; 2 pre-existing warnings (`profileTab/index.tsx`, `receiptImage.test.ts`) |
| Frontend typecheck | `npm run typecheck` passed |
| Expo dependencies | `npx expo install --check` → `Dependencies are up to date` |
| Expo Doctor | `npx expo-doctor` → `18/18 checks passed. No issues detected!` |
| iOS export | `npx expo export --platform ios` → `entry-265863e5c46fdcba50183aa1b85154a3.hbc` (4.41 MB) |
| Simulator | After clearing Metro cache (`expo start -c`) and relaunching Expo Go 54 on the booted iPhone 16 Plus with dummy loopback config, the current bundle rendered cleanly (`iOS Bundled 6263ms`, 1543 modules, no console warnings/errors). OCR showed the Home header, tab bar (Home/Groups/Friends/Profile), `Loading overview…` and `Refresh Home`. `simctl openurl` was used because `xcode-select` points away from `/Applications/Xcode.app`. No authenticated data or financial flow was exercised. |

Backend was unchanged in Phase 11; its Phase 10 evidence remains `251 passed, 4 warnings in 32.10s` against disposable PostgreSQL. See [test strategy](TEST-STRATEGY.md).

### Runtime fixes found during simulator verification

- Stale Expo/Metro servers from an older checkout caused false `whatwg-fetch`, `@expo/metro-runtime/rsc/runtime`, alias and SHA-1 errors. Killing those servers and restarting with `expo start -c` rebuilt a clean dependency graph; all listed files and packages were present on disk.
- A clean launch exposed two real Phase 11 issues, both fixed before final verification:
  - `appTab/home` lacked its own `_layout.tsx`, so Expo Router registered `home/index` instead of `home` and the tab reported a missing route. Added `frontend/src/app/appTab/home/_layout.tsx` with the existing header pattern.
  - `useSyncInvalidation` re-ran `useFocusEffect` whenever the caller passed an inline `onRefresh`; each load set view state and triggered another refresh, producing `Maximum update depth exceeded`. The hook now keeps the callback in a ref, recreates its actor scope via `useMemo`, and the Home screen memoizes `refresh`. The final clean Metro log has no warnings or errors.

## G features

| ID | Status | Acceptance and local evidence |
| --- | --- | --- |
| G01 | IMPLEMENTED / TESTED | Home uses `projectHome` over the complete authorized global summary, group metadata and both payment-report directions. `home.test.ts` verifies every summary row, exact cents, net informational only, pending reports excluded from balances, archived/direct labels, malformed decimal → `unavailable` and no page-sum totals. Home screen itself is static-only evidence. |
| G02 | IMPLEMENTED / TESTED | `eligibleContexts.ts` accepts only active non-archived groups and accepted friendships, reuses an existing direct group by ID and emits exact `/otherTab/addExpense` params (`groupId`, optional `directContext`). Home exposes the picker; no device flow claimed. |
| G03 | IMPLEMENTED / TESTED | `activityNavigation.ts` links expense/group subjects, suppresses links for deleted/unavailable subjects, labels archived events read-only and preserves historical actor copy. Home renders these links with stable ordering. |
| G04 | IMPLEMENTED / TESTED | `groupBalanceCards.ts` keeps gross per-group owed/receivable, zero → `Settled up`, text labels not color-only, legacy paid debt as history only, and dedupes direct groups by ID. No cross-group netting. |
| G05 | IMPLEMENTED / TESTED | `groupActivityOrder.ts` dedupes by id and sorts `created_at DESC, id DESC` with stable ties. Home applies `sortActivity` to the fetched authorized page. Archived/new behavior is covered by pure tests; hosted refresh is BLOCKED. |
| G06 | IMPLEMENTED / TESTED | `spending.ts` returns `null` unless the expense fetch is complete; transfers and settlement rows are excluded, refunds/payers use exact cents. The Spending screen drains pages to a safety cap and shows unavailable totals when truncated. No complete global paid/refund aggregate endpoint exists, so no global paid/refund total is displayed. |

## H features

| ID | Status | Acceptance and local evidence |
| --- | --- | --- |
| H01 | IMPLEMENTED / TESTED | `viewState.ts` separates initial/refreshing/ready/empty/error/unavailable; `Skeleton.tsx` provides list and dashboard shapes. |
| H02 | IMPLEMENTED / TESTED | `viewStateFor("refresh-start")` preserves `hasLoaded`; `StateView.tsx` keeps loaded rows mounted and shows an inline error on background refresh failure. |
| H03 | IMPLEMENTED / TESTED | `sync.ts` maps each mutation to all affected views, keys versions by actor, exposes `invalidate`/`snapshot`/`isStale`/`clear`; `useSyncInvalidation.ts` refreshes on focus and clears on actor change. Hosted multi-account sync BLOCKED. |
| H04 | IMPLEMENTED / TESTED | `errorMap.ts` classifies auth/permission/missing/conflict/gone/stale/validation/offline/server errors and strips tokens, URLs and UUIDs from details. Home/Spending render retry states. |
| H05 | IMPLEMENTED / TESTED | `strings.ts` and `StateView.tsx` distinguish no groups, no friends, no activity, no matches and archived history. |
| H06 | IMPLEMENTED / TESTED | `toast.ts` dedupes and expires messages; `ToastHost.tsx` provides role-based, auto-dismissing, non-blocking feedback. |
| H07 | IMPLEMENTED / TESTED | `confirmation.ts` supplies delete/reversal/confirm/dispute/cancel/remove consequence copy with a destructive flag; `ConfirmDialog.tsx` uses it. |
| H08 | IMPLEMENTED / TESTED | `dirty.ts` scopes baselines by actor/form/key and returns `allow`/`confirm`/`discard`; `useUnsavedGuard.ts` wraps `usePreventRemove`. The existing addExpense guard remains active for submitting/scanning/review states. |
| H09 | IMPLEMENTED / TESTED | `keyboard.ts` supplies serializable numeric/text/search props; existing payment and amount inputs use decimal-pad and bounded note length. |
| H10 | IMPLEMENTED / TESTED | `layout.ts` derives columns, padding, 44×44 hit targets and scaling from synthetic insets/width/fontScale; `Screen.tsx` uses `SafeAreaProvider`. Real notched/physical devices BLOCKED. |
| H11 | IMPLEMENTED / TESTED | `haptics.ts` restricts events to success/confirm/error; `useHaptic.ts` degrades silently when hardware is absent. Real haptics BLOCKED. |
| H12 | IMPLEMENTED / TESTED | `theme/tokens.ts` derives semantic tokens from existing `Colors` with no new palette/dependency; shared `Card`, `Screen`, `AccessiblePressable`, `StateView`, `Skeleton`, `ToastHost`, `ConfirmDialog` components are used by new screens. |
| H13 | IMPLEMENTED / TESTED | `motion.ts` caps durations at 240 ms and returns zero with reduced motion; `useReducedMotion.ts` listens to the OS setting. Real OS setting verification BLOCKED. |
| H14 | IMPLEMENTED / TESTED | `theme/theme.ts` resolves system/manual mode and rejects invalid persisted values; `ThemeProvider` exposes it. Settings-owned UI (I07) is still NOT STARTED. |
| H15 | IMPLEMENTED / TESTED | `strings.ts` centralizes English labels/messages and formats `$0.00` exactly; no raw money literals in new totals. |
| H16 | IMPLEMENTED / TESTED | `imageCache.ts` keys by actor + durable path + version and rejects signed/remote/temporary URIs; logout/switch clears scope. Real camera/gallery/storage BLOCKED. |
| H17 | IMPLEMENTED / TESTED | `a11y.ts` returns serializable roles/states/values; `AccessiblePressable.tsx` enforces 44-point minimum and text status. Real VoiceOver/focus order BLOCKED. |
| H18 | IMPLEMENTED / TESTED | `offline.ts` preserves drafts and idempotency keys on network/timeout, forbids replay after uncertain outcomes and requires refresh on 409. Hosted fault injection BLOCKED. |

## Honest limitations

- **BLOCKED:** hosted Supabase, Auth/RLS/RPC/Storage, generated types, migrations, multi-account sync, authenticated mobile E2E, physical device, real camera/gallery, real VoiceOver/contrast/haptic/reduced-motion/cache behavior, and approved provider extraction.
- **NOT VERIFIED:** Home and Spending screens passed lint/typecheck/unit tests and iOS export; no authenticated visual acceptance is claimed.
- **Partial by later-phase dependency:** manual theme lives in Settings (I07), session guard in I10, profile cancel in I04 and storage/timeout lifecycle in T04/T05/T07. Pure helpers are TESTED; their hosted/Settings UI acceptance stays BLOCKED or NOT STARTED.
- No hosted write, deployment, public release, App Store/Play submission or Phase 12 work was performed.

## Branch and PR state

- Original branch `feat/phase11-ux-dashboard` produced draft PR #5, whose secret-scan failed because the full commit range contained the already-replaced high-entropy fixture in `2f1b372`. The current tree was replayed as one clean commit on `feat/phase11-ux-dashboard-clean`; PR #5 was closed and superseded by draft PR #6. No force-push, allowlist or check bypass was used.
- Draft PR #6 CI [run `46199135294`](https://github.com/tDep0w0/Buddy-Bank/actions/runs/46199135294) passed all three jobs: backend `SUCCESS` (1m52s), frontend `SUCCESS` (42s), secret-scan `SUCCESS` (14s). PR #5 runs `46198344263` and `46198575304` both ended with backend/frontend `SUCCESS` but secret-scan `FAILURE` on that historical fixture; PR #5 is closed.
- Do not claim VERIFIED or merge until the blocked hosted/device gates are satisfied under a separately approved plan.

## Post-checkpoint runtime addendum (2026-11-28)

This Phase 11 branch remains locally implemented/tested. Hosted verification is still **BLOCKED**: the approved reset could not be performed because five additional Auth accounts with unverifiable ownership were found. The hosted schema is still the old 9-table schema, so Home/Groups/Friends/Detail/Spending API reads mostly return 500. Network diagnostics and a LAN URL helper were added; `/v1/models` was classified as an unrelated inbound probe. See `DEVELOPMENT-RESET-REPORT.md`, `PERFORMANCE-AUDIT.md`, `AUTHENTICATED-E2E-REPORT.md`, and `RUNTIME-ISSUES.md`.

### Authorized hosted verification follow-up

The development-only rebuild completed and A/B/C retained their identities; see [reset](DEVELOPMENT-RESET-REPORT.md), [E2E](AUTHENTICATED-E2E-REPORT.md), and [performance](PERFORMANCE-AUDIT.md). Hosted API evidence does not establish authenticated Simulator interaction coverage. PR #6 remains draft; Phase 12 has not started.
