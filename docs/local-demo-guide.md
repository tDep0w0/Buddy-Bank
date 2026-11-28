# Local demo guide

This guide is for a **local, non-public demo only**. Do not run SQL migrations,
financial writes or signup against an unapproved database. No live Supabase
mutation is performed by these steps.

## 1. Verify the environment

```bash
node --version          # CI: v22.23.5
npm --version           # CI: 10.9.9
python3 --version       # 3.12.x
xcode-select -p         # must end in /Applications/Xcode.app/Contents/Developer for iOS Simulator
xcrun simctl list devices available
```

Only key **presence**, never values:

```bash
sed -E 's/=.*/=<redacted>/' backend/.env
sed -E 's/=.*/=<redacted>/' frontend/.env
```

Required names:

- `backend/.env`: `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `SUPABASE_URL`, `SUPABASE_KEY`, `OPENROUTER_API_KEY`.
- `frontend/.env`: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY`, optionally `EXPO_PUBLIC_API_URL` (default `http://localhost:8000/api`) and `EXPO_PUBLIC_AUTH_REDIRECT_BASE` (runtime callback base, not an API address).

For authenticated testing, follow the [isolated Supabase setup](product-completion/SUPABASE-TEST-SETUP.md).
Use exact route-specific redirect allowlists for Expo Go, development builds
and web. Expo Go supports email flows, not Google. On a physical device use a
reachable API host and the exact Metro LAN address for email redirects; the two
addresses are independent. Keep email confirmation on when testing delivery.

## 2. Start the backend

```bash
cd backend
source venv/bin/activate          # or: python3 -m venv venv && pip install -r requirements.lock
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

In another shell:

```bash
curl -sS -i http://127.0.0.1:8000/health
curl -sS -o /dev/null -w '%{http_code}\n' http://localhost:8000/docs
```

Expected: `200` with `{"status":"ok"}` and docs `200`. This is process liveness,
not Auth, Storage, migration or domain readiness. For approved LAN testing bind
only the intended Mac interface and use the device setup in the linked runbook.

## 3. Prepare the frontend

```bash
cd frontend
npm ci                            # must succeed; do not replace with npm install
npx expo install --check
npx expo-doctor
npm run lint
npm run typecheck
npm test
```

Expected on CI-equivalent Node 22/npm 10: `npm ci` adds 1020 packages, lint has
0 errors (7 warnings), typecheck has 0 errors, Vitest passes 5 files / 36 tests,
`expo install --check` reports “Dependencies are up to date”, and Expo Doctor
reports `18/18 checks passed`.

## 4. Launch options

### Expo Go (recommended for this dependency set)

```bash
cd frontend
npx expo start --host lan
```

Scan the QR code with Expo Go on the same Wi-Fi. The current packages
(`expo-secure-store`, `expo-sqlite`, `expo-image-picker`, `expo-web-browser`,
`react-native-svg`) are supported by Expo Go. A native development build is only
needed if custom native code/config plugins are added later.

### iOS Simulator

This Mac has Xcode 27.2 at `/Applications/Xcode.app` with simulators available,
but Expo SDK 54's CLI expects `Simulator.app`. Xcode 27 renamed it to
`DeviceHub.app`, so apply the local shim after `npm ci`:

```bash
cd frontend
npm ci
cd ..
./scripts/patch-expo-xcode27.sh   # idempotent; patches frontend/node_modules only
cd frontend
EXPO_OFFLINE=1 npx expo start --ios --port 8081
```

`EXPO_OFFLINE=1` avoids the Expo Go 54.0.6 → 54.0.7 upgrade prompt in
non-interactive terminals. In an interactive terminal you can omit it and accept
the upgrade. Re-run the shim after every `npm ci`; the patch is not tracked by
git and is reset with `node_modules`.

If `xcode-select -p` does not point at
`/Applications/Xcode.app/Contents/Developer`, run:

```bash
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
xcrun simctl list devices available
```

### Bundle-only verification (no simulator needed)

```bash
cd frontend
npx expo export --platform ios --output-dir /tmp/buddy-bank-ios-export
```

A successful export proves the JavaScript bundle compiles, **not** that the app
ran end-to-end on a simulator.

## 5. Practical E2E checklist

Use a disposable/test account and test group. Do not use real financial data.

1. **Auth** — sign up or log in with a test account; confirm session persists after reload (SecureStore on native).
2. **Groups** — create a test group, open it, and verify the member list.
3. **Friends** — search for another test user, send/accept a request, and see the friendship status update.
4. **Expense (manual)** — add an expense with an exact decimal amount, choose split participants, save, and verify amount/splits in detail view.
5. **Expense (receipt)** — upload a receipt; confirm it is stored at a private `groupId/...` path, not a public URL; open it via signed URL; verify a non-owner group member can view an attached receipt.
6. **Balances/debts** — verify the simplified debt list matches the test expense splits.
7. **Offline settlement** — as the borrower, record a full settlement; confirm the app states no money was transferred, history shows the event with actor/time, and current debt is derived from it. Retry the same idempotency key and confirm no duplicate.
8. **Legacy paid debt** — open a historical `is_paid` row; confirm it is displayed as legacy history and not backfilled into settlement history.
9. **Backend** — check `/docs`, `/health`, and that requests carry a bearer token.

Stop after step 9 if any screen asks to apply SQL migrations or change live storage policies.

## 6. SQL/dashboard actions (manual approval required)

Live Supabase is currently read-only verified: no migrations applied, six money
columns still `double precision`, permissive policies, three non-hardened RPCs,
public receipts bucket, no settlement table, and one `236.00` drift group with
paid debt `70.00`.

The exact apply order and verification queries are in
[`supabase/sql/README.md`](../supabase/sql/README.md). In short:

1. Backup/PITR, capture grants/policies/functions/FKs and stop old writers.
2. `001` → reconciliation → `002` report (review every row) → `002` conversion.
3. `003` **only after separate technical-lead approval**; account deletion stays deferred.
4. `004` + `005` atomically → `006` → `007`.
5. Regenerate `frontend/src/types/database.ts` from the migrated schema.

Never run these against live Supabase without explicit approval.
