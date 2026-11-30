# Isolated Supabase test setup

**Approval status: not provisioned or approved at the Phase 9 checkpoint.** Use only a new, disposable Supabase project with no production account, receipt, or ledger data. The existing hosted application is not a fallback. Obtain approval for the project ref, test operators/mailboxes, database writes, Storage, and separately for Google, SMTP and receipt AI. Record approvals privately; record only sanitized outcomes here. Never share passwords, tokens, signed links or service-role keys.

## 1. Rehearse locally without a provider

From the repository root, use a disposable DB dedicated to this test run. Do not reuse a tunnel, another service's port, or an existing project database. `pg` fixtures drop schemas and reset stand-in Storage tables; never run them against real Supabase (even a local Supabase stack).

```sh
docker run --rm -d --name buddy-bank-product-test \
  -e POSTGRES_USER=buddy_bank_ci -e POSTGRES_PASSWORD=test_password \
  -e POSTGRES_DB=buddy_bank_test_product \
  -p 127.0.0.1:55437:5432 postgres:16-alpine
cd backend
python3.12 -m venv venv
venv/bin/pip install -r requirements.lock -r requirements-dev.txt
BUDDY_BANK_TEST_DATABASE_URL=postgresql+asyncpg://buddy_bank_ci:test_password@127.0.0.1:55437/buddy_bank_test_product \
  venv/bin/python -m pytest -q -ra
```

`test_fresh_product_schema.py` applies the same rendered SQL that an approved operator will apply on hosted test; separate upgrade tests start with legacy rows and pre-010 replay data. Local Auth/Storage stand-ins do not send email, issue provider sessions, exercise PostgREST or sign hosted object URLs. Stop only the disposable container you started (`docker stop buddy-bank-product-test`) when done.

## 2. Initialize the approved empty hosted test project

1. Confirm the allowlisted project ref, empty Auth users/app schema and no imported dumps. Use the explicit approved project's SQL Editor with stop-on-error behavior (or `psql -v ON_ERROR_STOP=1` using a private direct or session-pooler DSN). Do not rely on the currently linked CLI project.
2. Run `bash scripts/render-supabase-test-schema.sh > <private-temp-dir>/buddy-bank-test.sql`; review and checksum it. The script emits SQL only. Apply once, **before** creating Auth accounts. Each migration commits independently; on failure stop, review the failed migration and reprovision only the disposable project after approval. Do not blindly replay the batch. It expects Supabase's own `auth` and `storage` schemas and creates no stand-ins there. It omits reconciliation, the optional profile trigger, and reserved `008`.
3. Verify six monetary columns are `NUMERIC(12,2)`, both receipt/avatar buckets exist (`receipts` private, `avatars` public), and the old group RPCs are not executable by app roles. For `012`, verify one exact `expense_payer` row per historical expense, matching `payer_id`, with unchanged balances/debts/settlements. For `013`, verify refund tables reject direct writes from `public`/`anon`/`authenticated`/`service_role` and UPDATE/DELETE/TRUNCATE is blocked by trigger. Verify profile bootstrap by calling `POST /api/users/me/bootstrap` via the app for each disposable account; don't seed `auth.users` with SQL. Use three mailboxes (Owner Alice, Admin Bob, Member Carol) and a fourth outsider if available. Store credentials out of band. Group photos are public; use synthetic images only. Keep real receipts and all personal data out of the test.
4. Generate types only after hosted verification: from `frontend`, `npx supabase gen types typescript --project-id <approved-test-ref> --schema public > <private-temp-dir>/database.ts`. Review and compare before replacing the checked-in file; current types are manually maintained, not generated evidence.

## 3. Configure Auth for the actual runtime

- Frontend: set `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY` (publishable or anon only) and `EXPO_PUBLIC_API_URL`. Backend: use that same project's `SUPABASE_URL`, server-only `SUPABASE_KEY`, and the actual test DB connection (`DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`, `DB_NAME`). Use a direct endpoint if reachable, otherwise a session pooler, not transaction mode. Never put private keys into Expo. Omit external receipt-analysis testing unless separately approved (a short-lived receipt URL is shared with the provider).
- In **Authentication → URL Configuration**, set a test-only Site URL, and allowlist exact runtime callback URLs. Do not use wildcards if the exact address is known. Default email links with `{{ .ConfirmationURL }}` use the SDK's PKCE flow; request and open on the same device/install/browser origin. Test with email confirmation enabled. If approved and needed, a custom email template can send `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=signup` (confirm) or `...&type=recovery` (reset); do not forward or log these one-time secrets. Test fresh, expired, duplicate, and wrong-route links. Generate a fresh link after changing the allowlist.
- **Expo Go Simulator**: `npx expo start --ios --localhost --port 8087` → `exp://127.0.0.1:8087/--/auth/confirm` and `exp://127.0.0.1:8087/--/authTab/reset-password` (use the exact displayed Metro host). API may use `127.0.0.1:8000`. Google sign-in is intentionally disabled in Expo Go.
- **Expo Go iPhone**: Mac and phone on the same approved private network; allow Local Network access, use `npx expo start --lan`, scan the QR, and use `ipconfig getifaddr en0` to resolve the Mac address. Use the exact Metro LAN host in the two `exp://…/--/` redirects; the API URL must also be reachable from the phone. Use trusted HTTPS on the device if ATS blocks HTTP; do not disable ATS globally. If serving on the LAN, bind the backend to the Mac LAN interface and limit exposure via firewall. Do not expose an approval-sensitive backend via a public tunnel.
- **Native development app**: build the existing SDK 54 app on the approved Xcode/simulator/device; use development signing only for the physical device. Allowlist `buddybank-dev://auth/callback`, `buddybank-dev://auth/confirm`, and `buddybank-dev://authTab/reset-password`. Google configuration (only if approved): register the provider callback `https://<approved-test-ref>.supabase.co/auth/v1/callback` with Google and configure the test Supabase provider. This provider callback is not the app redirect. Web uses the corresponding three paths on the approved app origin (HTTPS or secure localhost). `EXPO_PUBLIC_AUTH_REDIRECT_BASE` can override the runtime base, never the individual route; keep it unset for normal Expo Go.

Start FastAPI with the approved test environment and `venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000` from `backend`; change host only for the approved device setup above. From the repo root use Node 22.23.5/npm 10.9.9, `cd frontend && npm ci`; on Xcode 27 run `bash scripts/patch-expo-xcode27.sh` from the root. Restart Metro after environment changes. `/health` is liveness only. A ready test environment also needs a real test bearer accepted by `/api/users/me/bootstrap`, a group GET, an authenticated PostgREST group embed, and a disposable private receipt upload/read check.

## 4. Capture device evidence

On both Simulator and iPhone record the commit, device/runtime, approval references, and outcome of each step (no secret URLs or PII):

1. Confirm an email, sign in, verify bootstrap, sign out, and recover the password using a fresh link; confirm cold/warm callback behavior and reject an invalid link. Test Google success, browser cancellation and wrong/duplicate callback on the development build or web only.
2. Alice creates a group and invites Bob; Bob cannot see it before accepting. Bob accepts, Carol accepts another invitation, and Alice promotes Bob. Check allowed settings/invite actions and denied member/admin/outsider actions against the Phase 8 matrix.
3. Enter a manual expense with an occurrence date; verify sort/filter, edit, receipt review cancel/confirm, and allocations retained on return. Switch accounts/groups and verify no draft leak.
4. For approved AI, submit a synthetic USD receipt with a shared line and a known total. Confirm the extracted merchant/date are editable suggestions; decline the date and verify it stays null. Reconcile `$45.00 + $3.15 + $9.00 = $57.15` into `$25.40/$31.75` final shares; retry with `$60.00` extracted and confirm the `$2.85` mismatch blocks until corrected. Attach the same image without AI on a second expense, replace/remove the preview, and confirm no signed URL or token is stored in a recovered draft.
5. Use two payers and a shares rule, then settle and record a partial refund to one original payer. Verify recipient caps, proportional share reduction, opposite-direction balance change, persisted settlement, immutable refund history, `412` on stale retry, exact `409` on a changed replay key, and that edit/delete of the refunded expense is rejected. Confirm a non-creator gets `403` and an archived group rejects the refund.
6. Verify unsettled removal/leave/archive are rejected, record an offline settlement, remove a member and verify former access is gone while history remains. Reinvite, transfer ownership, archive/restore, check both tabs and immutable history. Verify a private receipt cannot be fetched by the outsider; an active member can sign attached history and an archived group cannot upload.

Record gaps explicitly as **BLOCKED** until exercised. A simulator launch, an offline deeplink, a mocked auth test and a liveness `200` are not authenticated E2E.

## Authorized reset attempt (2026-11-28) — BLOCKED

The configured project ref was verified as `bxzvsnxjjohblxhgnqco` from both backend and frontend configuration. A/B/C were found and could sign in. Admin inspection showed **8 Auth users**, not three: five additional accounts exist (one unconfirmed, four older), and four application profile rows exist. Ownership cannot be verified, so destructive reset was stopped before any delete, truncate, or Auth change.

A recoverable JSON backup of all public application rows plus schema metadata was created outside Git with mode `0600`; see `docs/product-completion/DEVELOPMENT-RESET-REPORT.md`. The `receipts` bucket was found public with one object; no Storage object was read for content or deleted.

Do not replay `scripts/render-supabase-test-schema.sh` verbatim against a project that already has Auth users: `supabase/test-setup/000_clean_app_schema.sql` intentionally raises in that case. Use a private adapted renderer only after owner verification and backup. Additive migration of `009`–`018` was assessed and rejected as unsafe because several scripts rewrite existing rows or fail on missing prerequisites.

### Authorized reset follow-up

Hosted reset now complete; see [reset evidence and recovery notes](DEVELOPMENT-RESET-REPORT.md). Do not run the empty-project renderer on hosted. `scripts/render-buddy-bank-rebuild.py` is SQL generation only, and the matching legacy rebuild was rehearsed under a caller-owned transaction with exact scope and backup checks. Do not replay it against the now-installed schema. Real Supabase Auth, Storage and PostgREST were checked separately from the disposable rehearsal.
