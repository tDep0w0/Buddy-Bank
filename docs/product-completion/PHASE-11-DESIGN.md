# Phase 11 — local design contract

This document fixes the pure helper APIs used by G01–G06 and H01–H18. It is a local implementation contract, not hosted/device acceptance. Phase 11 adds no dependencies and derives all visual tokens from `frontend/src/constants/colors.ts`.

## Rules

1. Every displayed total comes from a complete authorized projection. Any paged source must be drained; a safety cap produces `complete: false` and the UI shows “Not available”, never a partial total.
2. Transfers are never spending. `reported` and `applied_legacy` are never relabeled confirmed. No cross-group netting or generated settlement.
3. Components are actor-keyed and invalidated on mutation/focus/account switch with latest-request guards.
4. Pure helpers and tests are local `TESTED` evidence. Real VoiceOver, haptics, reduced motion, text scaling, gestures, hosted sync and device cache behavior remain `BLOCKED`.

## `state/` contracts (H01–H18)

- `viewState.ts`: `ViewPhase`, `ViewState`, `initialViewState`, `viewStateFor(event, state, message?)`, `shouldShowSkeleton(state)`, `shouldShowContent(state)`, `busyLabel(state)`.
- `sync.ts`: `SyncReason`, `SyncArea`, `invalidationFor(reason)`, `createSyncScope(actor)` with `invalidate(reason)`, `isStale(snapshot)`, `clear()`.
- `errorMap.ts`: `AppErrorKind`, `classifyError(status, detail?)`, `friendlyError(kind, fallback?)`, `sanitizeDetail(detail)`.
- `toast.ts`: `ToastKind`, `Toast`, `toastMessage(kind, action)`, `shouldToast(kind)`, `createToastQueue(now?)` with `push`, `expire`, `dedupe`.
- `confirmation.ts`: `Consequence`, `confirmationFor(kind)`, `requiresConfirmation(kind)`.
- `dirty.ts`: `dirtyKey(actor, form, key)`, `isDirty(baseline, current)`, `navigationDecision(dirty, userConfirmed)`.
- `keyboard.ts`: `InputKind`, `keyboardProps(kind)` returning pure serializable props.
- `layout.ts`: `layoutFor(width, insets, fontScale)` returning columns/padding/minHit/compact/lines.
- `motion.ts`: `motionFor(reduced)`, `durationFor(reduced, base)`.
- `haptics.ts`: `HapticEvent`, `shouldHaptic(event, enabled)`, `hapticType(event)`.
- `offline.ts`: `Outcome`, `offlineStateFor(outcome, hasDraft, idempotencyKey)`.
- `strings.ts`: `STRINGS`, `t(key)`, `moneyLabel(cents)`.
- `a11y.ts`: `pressableA11y(label, options?)`, `statusLabel(kind)`.

## `services/` contracts (G01–G06)

- `home.ts`: `projectHome({summaries, activity, reports, groups})` → `{youOweCents, owedToYouCents, netCents, activeGroups, archivedGroups, recentActivity, pendingReportsCents, unavailable}`; throws on malformed decimal; no page-sum totals.
- `eligibleContexts.ts`: `eligibleContexts(groups, friends)` → `{id,label,kind,friendId?,route}[]`; direct context only for accepted friendship; active non-archived groups only.
- `activityNavigation.ts`: `activityLink(event, actorId)` → `{route?, params?, label, readOnly}`; deleted/unavailable subjects have no route.
- `groupActivityOrder.ts`: `mergeActivityPages(pages)` and `sortActivity(items)` using `created_at DESC, id DESC` with stable tie order.
- `groupBalanceCards.ts`: `balanceCards(summaries, debts?)` → gross per-group cards, no cross-group netting, zero → `Settled up`, archived/direct labels, text status.
- `spending.ts`: `spendingSummary(input)` → `null` when `complete: false`, otherwise allocated/paid/refunded/group cents from complete expense projections; transfers excluded.
- `imageCache.ts`: `cacheKey(actor, durablePath, version)`, `cachePolicy(entry)`, `clearOnActorChange(current, next)`; signed URLs and `http` URLs never retained.

## UI contracts

- `theme/tokens.ts` re-exports semantic tokens derived from `Colors`; `theme/themeContext.tsx` exposes `useTheme()` and `resolveTheme(system, manual)`.
- `components/common/` exports `Screen`, `Card`, `AccessiblePressable`, `StateView`, `Skeleton`, `ToastHost`, `ConfirmDialog`.
- `hooks/` exports `useViewState`, `useSyncInvalidation`, `useReducedMotion`, `useUnsavedGuard`, `useHaptic`.
- `app/appTab/home/index.tsx` is the new default tab; `app/otherTab/spending.tsx` is the spending detail screen.

## Verification standard

Run `npm run lint`, `npm run typecheck`, `npm test`, `npx expo install --check`, `npx expo-doctor`, `npx expo export --platform ios`. Claim `IMPLEMENTED`/`TESTED` for local code and helpers only; hosted/device items stay `BLOCKED`.
