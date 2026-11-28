# Phase 11 — not started

G01–G06 and H01–H18 remain **NOT STARTED**. Phase 11 may only begin after the Phase 7–10 PR is merged and local `main` matches `origin/main`. This document records the exact acceptance map and the local-only evidence standard; it is not a completion claim.

Use complete authorized data for Home and spending. Do not sum only the loaded page, do not treat settlements as spending, do not relabel `reported`/`applied_legacy` as confirmed, and do not net debts across groups. Implement shared states, interaction patterns and pure helpers before visual/device acceptance. The Phase 7 launch smoke is not a visual, accessibility or performance pass for Phase 11.

## G features

| ID | Acceptance | Planned local evidence |
| --- | --- | --- |
| G01 | Home: real authorized totals/groups/activity, no placeholders | `services/home.ts` projection tests: all `/friends/summary` rows, net informational, pending reports excluded, archived labeled, deleted subjects unlinked, malformed decimal → error state |
| G02 | Global Add Expense: eligible context selection and valid navigation | `services/eligibleContexts.ts`: active non-archived groups, direct context only for accepted friendship, reuse direct group, exact router params, actor-scoped clearing |
| G03 | Recent activity: authorized details links, deleted/archived handling | `services/activityNavigation.ts`: expense link, deleted/unavailable no link, archived read-only, unknown actor historical copy, cent formatting |
| G04 | Group balance cards: exact owed/receivable/settled with text labels | `services/groupBalanceCards.ts`: gross per group, no cross-group netting, zero → “Settled up”, legacy paid excluded/history-labeled, dedupe direct group by ID, text label not color-only |
| G05 | Group activity ordering: recent activity, stable ties and new/archived behavior | `services/groupActivityOrder.ts`: `created_at DESC, id DESC`, stable tie merge, archived retained, new replaces stale, invalid cursor empty, no cross-group leakage |
| G06 | Spending summaries: allocated/paid/group/refund totals separate from transfers | `services/spending.ts`: complete `user_group.expense`, payer/refund rows from full paged fetch, settlements never counted, `complete:false` hides total at cap; no complete global paid/refund aggregate endpoint exists |

## H features

| ID | Acceptance | Planned local evidence |
| --- | --- | --- |
| H01 | Skeletons for list/dashboard | `state/viewState.ts`: initial vs refresh selection, busy accessible state |
| H02 | Background refresh keeps content | `viewState.ts`: `hasLoaded && refreshing` keeps rows, no flicker |
| H03 | Sync/invalidation across mutations/accounts | `state/sync.ts`: all related views invalidated, actor-scoped, account switch clears, focus refresh, no realtime claim |
| H04 | Distinct actionable errors, no sensitive details | `state/errorMap.ts`: 401/403/404/409/410/412/422/503/timeouts strip tokens/URLs/UUIDs |
| H05 | Contextual empty states | `strings.ts` + `StateView`: no groups/friends/activity/no-match/archived distinct |
| H06 | Non-blocking success toasts | `state/toast.ts` + `ToastHost`: status role, dedupe, auto-dismiss, no success `Alert` |
| H07 | Consequences in confirmations | `state/confirmation.ts`: delete/reversal/confirm/dispute/cancel/remove copy and destructive styling |
| H08 | Unsaved-change guard | `state/dirty.ts` + `useUnsavedGuard`: form/draft scope, explicit discard, receipt working copy distinction |
| H09 | Keyboard handling | `state/keyboard.ts`: decimal-pad/number-pad/search/default, labels and `maxLength` |
| H10 | Safe areas/layout/text scaling | `state/layout.ts`: synthetic insets/widths/font scale, 44×44 targets, truncation |
| H11 | Meaningful, optional haptics | `state/haptics.ts`: success/confirm/error only, setting off disables, no duplicates |
| H12 | Shared design tokens/components | `theme/tokens.ts`: derive from existing `Colors`, no new palette/dependency, contrast mapping |
| H13 | Motion with reduced motion | `state/motion.ts`: reduced → duration 0, normal bounded, no refresh animation |
| H14 | System/manual theme | `theme/themeContext.tsx`: system scheme plus manual override, invalid persisted value ignored |
| H15 | Consistent English UI | `state/strings.ts`: dictionary labels, no raw literals, `$0.00` formatting snapshot |
| H16 | Receipt cache privacy | `services/imageCache.ts`: actor + durable path + version key, no signed URL persistence, logout clear |
| H17 | Accessibility labels/states/focus | `state/a11y.ts` + `AccessiblePressable`: roles/states, 44×44, deterministic focus order, no color-only status |
| H18 | Offline awareness without fake success | `state/offline.ts`: network/timeout keeps draft and idempotency key, uncertain outcome “not confirmed”, 409 refresh not replay |

## Honest limitations

- **BLOCKED:** whole phase until merge; hosted multi-account sync; real device gesture/VoiceOver/contrast/haptic/reduced-motion/cache verification; approved provider extraction.
- **Partial by dependency:** Settings-owned manual theme (I07), session guard (I10), profile cancel (I04) and storage/timeout lifecycle (T04/T05/T07) are later phases. Local helpers can be `TESTED`; hosted or Settings UI acceptance stays BLOCKED.
- G06 global paid/refund totals will be shown as unavailable where no complete authorized projection exists; no partial total will be invented.

After implementation, replace this with exact `IMPLEMENTED`/`TESTED`/`VERIFIED`/`BLOCKED` statuses and test counts. Do not mark Phase 11 merged; it will remain an open feature branch plus optional draft PR.
