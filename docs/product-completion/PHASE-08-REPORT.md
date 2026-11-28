# Phase 8 — local implementation and test checkpoint

**IMPLEMENTED:** B01–B07, B09–B10 plus Phase 7 A02/A07/A09/A10 follow-up. Create a group with one owner; invite rather than directly enroll others. Members/settings, invitations, archive/restore, and Active/Archived views are wired. The SQL owner pointer references one active membership and is checked at commit. Group roles never confer expense ownership. See [test setup](SUPABASE-TEST-SETUP.md).

## Effective permission matrix

| Action | Owner | Admin | Member | Pending invitee / former member / outsider |
| --- | --- | --- | --- | --- |
| Read group, members and ledger history | Yes | Yes | Yes | No unless active again |
| See outgoing invitation history | Yes | Yes | No | No |
| Read/accept/decline incoming invitation | Recipient only | Recipient only | Recipient only | Recipient only for their own pending invite |
| Edit settings, search eligible users, send/cancel invitations | Yes | Yes | No | No |
| Remove target | Admin or Member | Member only | No | No |
| Leave voluntarily | Transfer first | With zero balance and no unpaid debt | With zero balance and no unpaid debt | Not applicable |
| Change role / transfer ownership | Active targets only | No | No | No |
| Archive / restore | Yes | No | No | No |
| Create expense / record settlement | Same financial rules as any other active member | Same | Same | No |
| Edit/delete expense | Known expense creator only, independently of role; all historical participants must still be active | Same | Same | No |

Except for restore, resolved history reads, and original successful expense replays, archived groups are read-only; no fresh draft receipt signing, scans or uploads. Archived attached receipts can still be signed for current members; already issued URLs remain valid up to their TTL. Removal/leave preserves membership and ledger history, clears inviter's pending invitations and disallows reversal when it could create debt for an inactive participant. Archive requires **every** balance to be zero and no unpaid debt, not merely a zero sum. Archive/demotion cancel affected pending invites; restore does not revive them. Legacy ownership remains unresolved; a sole legacy member cannot leave. No hard group deletion.

## TESTED — local only

- Python **3.12.5**, disposable PostgreSQL **16**, `BUDDY_BANK_TEST_DATABASE_URL=postgresql+asyncpg://buddy_bank_ci:test_password@127.0.0.1:55437/buddy_bank_test_product venv/bin/python -m pytest -q -ra --tb=short` from `backend`: **218 passed, 0 skipped, 4 warnings**. Includes exact rendered fresh install with stand-ins, legacy upgrade and pre-010 revision/replay compatibility, active-owner FK, invitation visibility/duplication/accept-cancel race, transfer race, expense vs archive/removal, authorization, Storage insert policy, retained paid history and exact zero-sum balances. Race tests accept either valid lock order and check its ledger result.
- Node **22.23.5**, npm **10.9.9**, Expo **54**, RN **0.81.5**: `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`: **59 passed in 10 files**, 0 lint errors / 7 existing warnings, typecheck passed. All 203/47 initial cases retained; group embed assertion updated for explicit FK hint and auth reset expectation for route-specific redirect base. `npm ci` reported 45 advisories (34 moderate, 11 high); no automatic dependency changes.
- `npx expo install --check`: dependencies up to date. `npx expo-doctor`: **18/18**. `npx expo export --platform ios --output-dir <private-temp-dir>` with dummy loopback environment passed: 1366 modules, Hermes bundle SHA-256 `25e6d149be48295378809116996b4743f6491706006bb1c96efe0aa001862fdb`.

## VERIFIED — simulator smoke, not E2E

Xcode 27.2 / DeviceHub, iPhone 16 Plus simulator on iOS 18.1, Expo Go 54.0.6. With `.env` loading disabled and dummy loopback values, loaded the app and used `xcrun simctl openurl booted 'exp://127.0.0.1:8087/--/<route>'`. Observed Login, the missing-link reset error without any password form after a cold launch, and the unauthenticated Group Members guard with a synthetic ID. No authenticated group navigation or provider request was verified.

## Migration and commit evidence

- Fresh chain: sanitized `000` → `001`–`007` → `009`–`011` → avatars. `008` reserved; no reconciliation or optional profile trigger. Exact rendered SQL SHA-256: `f19a23de74d223a3bdb205e0cfcc81e7388907faea0e8570c4a334f241fde018`.
- `010` SHA-256: `a24f9765c8a41e0b1bf04ece0b2ad6edee09e71d3460eec4caff9cb4389ae00b`; `011`: `8c0568434395a2ef74970a49d3c57caefcd036016aad36f72209cdd821dea100`.
- Phase 7 starting checkpoint `08839ca39ff2a242a109e4a3b92790b3fbf811aa`; reviewed fix `61d602f60002bda9a0c1fbf553b0d3045cb23e78`; auth `34e6f90687875f26e28fe1c08aa7c0002eb202f0`; group/date/schema `0f1db59e14cb95f0e70fb211bf9cdc887e801e02`.

## BLOCKED / not exercised

No approved isolated Supabase project, accounts, Google/SMTP, or receipt AI. Hosted initialization, generated Supabase types, PostgREST and real Auth/Storage policy behavior, real receipt date extraction quality, physical iPhone LAN/ATS, and authenticated multi-user navigation remain unverified. GitHub CI was not triggered. No production writes, legacy assignments, reconciliation, pushes or merges. Phase 9 was not started.
