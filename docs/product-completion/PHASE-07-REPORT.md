# Phase 7 — core implementation and acceptance gates

This records the original local baseline and subsequent core work. Authenticated/provider acceptance is still open. See the [tracker](FEATURE-TRACKER.md) and [Phase 8 report](PHASE-08-REPORT.md) for the latest evidence.

## Landed locally

- **A01/A05:** The expense list and detail expose Edit/Delete only for the known creator. The form hydrates exact values and item splits, retains an unchanged receipt, accepts explicit removal/replacement, and prompts before discarding form input. API mutations revalidate actor and participants under the group lock, check `If-Match` when provided, and apply the difference between the old and new contribution atomically. New attachments require actual object ownership and file validation; invalid or foreign replacements are rejected. Older callers that omit `If-Match` retain the old serialized-write behavior; they are not protected from lost updates. Edit history snapshots are planned with F08.
- **A03:** Friends now displays separate gross payable/receivable totals and shared-group breakdowns from current debts. No implicit cross-group netting or write. The endpoint excludes unrelated groups and legacy paid debts.
- **A04/A08/A10:** Fake receipt fallback removed. Retry, choose another photo, manual expense and manual item entry are available. A cancelled or failed rescan does not overwrite an accepted draft; the working store uses opaque IDs and clears on logout/account change. Membership refresh preserves existing amounts and visibly flags invalid selections; dates hydrate and survive review. The authenticated form journey has not been verified on a device.
- **A06:** Inner relationship filter, case-insensitive partial match, empty/no-match handling and stale-request guard.
- **A11:** `Idempotency-Key` replay response stored atomically in migration 009; payload mismatch returns `409`. A timeout presents retry of the same key and payload, not an automatic retry. The in-memory key is lost when leaving the form or restarting; check the group expense list before re-entering an uncertain expense.
- **A12:** Explicit username conflicts return `409`, not a renamed value. Concurrent bootstrap cannot replace a saved profile. Generated names retry collisions with full suffix room within 24 characters. Requires existing unique DB index. Use the backend bootstrap path; the old optional trigger script is not part of this flow and must not be enabled alongside it without reconciliation.

## Validation evidence

Base `101190b`: 192 backend tests, 36 frontend. Code checkpoint `c58d6ce` includes commits `cc90509`, `aa73ff1` and `1c60463`.

- Backend Python 3.12.5 on disposable PostgreSQL 16: `BUDDY_BANK_TEST_DATABASE_URL=postgresql+asyncpg://buddy_bank_ci:test_password@127.0.0.1:55437/buddy_bank_test_product venv/bin/python -m pytest -q -ra --tb=short` → **203 passed, 0 skipped**, 4 baseline warnings. Real PostgreSQL tests cover rollback, same-key concurrent POST, stale owner PUT (`412`), exact unequal shares, retaining/rejecting/removing attachments (Storage validator mocked at route boundary), edit after an applied full settlement, two-account username claims, and authorized directed friend totals. A $10 settled expense edited to $15 produces $5 new outstanding debt while preserving the $10 settlement row.
- Frontend Node 22.23.5/npm 10.9.9: baseline `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test` → **47 passed in 8 files**, no type or lint errors, 7 baseline warnings. No dependency changes.
- `npx expo install --check`, `npx --yes expo-doctor`, and `npx expo export --platform ios --output-dir <temporary-directory>` passed (18/18 Doctor checks; 1336 bundled modules in export).
- Simulator smoke: Xcode 27.2 / DeviceHub, iPhone 16 Plus (iOS 18.1), Expo Go 54.0.6. `EXPO_NO_DOTENV=1 EXPO_OFFLINE=1 npx expo start --ios --localhost --port 8087` with dummy loopback Supabase and API values opened the bundle (1460 modules) and rendered the Groups screen. No hosted auth, storage, AI calls or financial-write journey were part of this smoke. Physical iPhone and multi-user UI E2E were not exercised.

## Follow-up and remaining gates

- **IMPLEMENTED / TESTED:** A02 role-aware name/photo settings and explicit invitations; A07 nullable ISO date, calendar input, detail, sort/filter and opt-in receipt suggestion compatible with legacy array responses; A09 separate native OAuth, confirmation and recovery routes with SDK PKCE; A10 form regressions for refocus, edited dates and account/group isolation. The focused review also enforced itemized edits without `If-Match`, commits delete before success, and deduplicated friend identities. Final counts and commit hashes are in the Phase 8 report.
- **VERIFIED:** unauthenticated simulator deep links and render only. **BLOCKED:** email/OAuth/reset with the real provider, authenticated form and group journeys (including A01/A04/A05/A08/A10), receipt AI field accuracy and real device acceptance. Full settlement regression is not evidence for future partial settlements.
- Test deployment requires an approved isolated Supabase project, migrations and callback/provider setup. No live migrations, receipt writes, new profiles, or historical adjustments were performed. No push or merge. CI on GitHub was not triggered by this local work.
