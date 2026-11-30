# Phase 11.5 owner visual review

**Final Phase 11 merge gate:** In Groups → Create group, find a friend whose existing avatar is `default:pig`. In Light and Dark, verify the available row shows the pig without a red screen, select the friend and check the selected row shows the same avatar and full name, then remove the selection. On a separate test group, submit once with an invited friend and confirm that only the owner joins immediately and the friend sees a pending invite. Do not modify the original demo groups. Confirm the result before merging PR #6.

Start FastAPI and Expo using the README, boot a Simulator and open `exp://127.0.0.1:8081` with `xcrun simctl openurl booted 'exp://127.0.0.1:8081'`. On Xcode 27 open Device Hub and select the running device in the sidebar; on older Xcode open Simulator. If automating, enable the controlling terminal in **System Settings → Privacy & Security → Accessibility**, reopen it, and ensure the display window is visible. Enter the approved development credentials locally; do not paste them into a report or terminal log.

- [x] iPhone 16 Plus: login opened with System appearance switched to light and dark; private captures for both states.
- [x] iPhone 16 Plus: Profile visible in an existing session under both OS appearances; this was a render check, not a selector or logout interaction.
- [ ] Sign in as A. Home: one header, clean signed net and separate gross totals, contextual pending state, pull-to-refresh, all three quick actions, See all → Groups, and routeable recent activity.
- [ ] Groups and group detail: search and archived filter, invitations, Expenses/Balances/Debts, add action clear of safe area. Try long descriptions, payer names and unknown purchase dates; verify another member never displays “You owe” for their own balance.
- [ ] Friends/requests/detail: badges, permissions, shared groups, direct expense action, activity and no implied cross-group settlement.
- [ ] Spending: select a group, toggle All time/This month, compare actual split allocation and confirm category amounts reconcile to group spending after refunds.
- [ ] Open Add Expense, Edit Expense, receipt review/preview and item editor; check keyboard, label order, split/payer modes, amounts, reconciliation and cancel/discard without changing demo data.
- [ ] Open payment reports, debt details, refund, correction and activity; read consequences and cancel before committing changes to the retained demo.
- [ ] Profile: switch Light/Dark/System, reopen app, check selection and navigation chrome. Sign out and repeat read-only walkthrough as B/C; verify cache/draft isolation.
- [ ] Repeat at roughly 375/390–402/428–440 pt (e.g. SE 3, iPhone 16/16 Pro, iPhone 16 Plus). Use Settings → Accessibility → Display & Text Size → Larger Text; check VoiceOver focus/order and Reduce Motion. Check no clipping, overflow, color-only state, or bottom-action/keyboard overlap.

For screenshots use a private directory (`umask 077`; `xcrun simctl io booted screenshot "$PRIVATE_DIR/SCREEN-THEME.png"`). Do not commit authenticated screenshots, emails, receipt images, credentials, or signed URLs. Use captures from the original build only if available; do not reconstruct before screenshots as evidence.

## Phase 11.6 interactive follow-up

- [ ] Run the loopback setup in README and restart Metro. On each A/B/C login, time submit to Home balances; navigate Groups, Friends and Profile, then retry with a disconnected backend to confirm independent bounded error states.
- [ ] Confirm password eye, selection, edits after toggle, accessibility labels and autofill across all four forms without storing screenshots containing passwords.
- [ ] Open Profile → Settings → Appearance. Select each preview and terminate/relaunch to confirm persistence and status bar/header update. Do not actually change shared account passwords.
- [ ] On the separate zero-balance QA group, open the ellipsis, restore/archive via confirmation and inspect the Archived filter. Do not transition or mutate the original demo groups.
