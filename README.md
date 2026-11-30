# Buddy-Bank

> Group expense splitting: create groups, add expenses, split per item, simplify debts and record offline settlements.

## Status

- Frontend targets **Expo SDK 54 / React Native 0.81.5**. CI pins Node `22.23.5` / npm `10.9.9` and uses `npm ci`.
- Expense CRUD, receipt scanning, user search, signup/login/profile, friendship lifecycle, direct expenses, payment reports with recipient confirmation, corrections and financial activity are wired to authorized backend APIs.
- Phases 0–10 are integrated into `main`. Phase 11 (G01–G06/H01–H18) is locally implemented and tested on `feat/phase11-ux-dashboard-clean` as draft [PR #6](https://github.com/tDep0w0/Buddy-Bank/pull/6), still unmerged. See the [tracker](docs/product-completion/FEATURE-TRACKER.md) and [Phase 11 report](docs/product-completion/PHASE-11-REPORT.md).
- SQL migrations `001`–`007` and `009`–`018` are prepared and rehearsed on disposable PostgreSQL, but **none has been applied to live Supabase**. See [`supabase/sql/README.md`](supabase/sql/README.md). Hosted financial flows require that approved migration window first.
- `POST /api/groups/{id}/settlements` is retired (`410 Gone`); new offline payments must use `POST /payment-reports` followed by recipient confirmation. Buddy-Bank records offline payments and never transfers money.
- Public deployment, app-store publishing and account/group deletion remain deferred.
- Xcode 27.2 is installed and `xcode-select -p` points at `/Applications/Xcode.app/Contents/Developer`. Expo SDK 54 still expects the old `Simulator.app` name, so `--ios` auto-open needs the optional shim below. The recommended manual `simctl` launch does not.

## Features

- Group management: create, list and edit groups.
- Expense tracking: manual or AI-assisted receipts, categories, descriptions and per-item splits.
- Debt simplification: authorized group debt graph with directed balances; no cross-group netting.
- Offline payments: borrower reports a full or partial payment; the recipient must confirm before balances change. Disputes, cancellation and linked full reversals are append-only.
- Friends: search, request lifecycle, status badges, detail with shared groups and directed debts, and canonical direct expenses.
- Auth/profile: Supabase email/password, Google OAuth, profile and avatar editing.
- Private receipts: uploads go to a private bucket; viewing uses a short-lived signed URL after authorization.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React Native 0.81.5, Expo SDK 54, expo-router v6, TypeScript |
| Backend | Python 3.12, FastAPI, SQLAlchemy async, Pydantic v2 |
| Database | Supabase PostgreSQL; local disposable PostgreSQL 16 for tests |
| Auth | Supabase Auth (email/password + Google) |
| Storage | Supabase Storage: private `receipts` bucket, public `avatars` bucket (created on first avatar upload) |
| AI | OpenRouter for receipt parsing |

## Prerequisites

- Node.js `22.23.5` and npm `10.9.9` (CI versions; newer local versions may work but are not authoritative).
- Python `3.12`.
- A Supabase project and an OpenRouter API key for full E2E. Never commit keys.
- PostgreSQL 16 (Docker is fine) for backend integration tests.
- Full Xcode plus an iOS Simulator runtime if launching on the iOS Simulator. With Xcode 27, apply the local shim described below.

## Local startup

Use two terminals from the repository root. For a physical phone, the backend
must listen on all interfaces and the frontend must use your Mac's LAN IP
instead of `localhost`.

See [`docs/local-demo-guide.md`](docs/local-demo-guide.md) for the longer E2E checklist.

### 1. Configure environment files

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Fill in:

- `backend/.env`: Supabase URL + **service-role** key, direct DB credentials, OpenRouter key.
- `frontend/.env`: Supabase URL + **anon/publishable** key only, and `EXPO_PUBLIC_API_URL`.

Never commit either `.env` file.

> Supabase Auth: in **Authentication → URL Configuration**, set **Site URL** to
> your Supabase project URL (or a real public web URL), not `http://localhost`.
> Add these Redirect URLs (adjust the IP to your Mac):
>
> - `exp://10.0.0.248:8081/--/auth/callback`
> - `exp://10.0.0.248:8081/--/authTab/reset-password`
> - `exp://localhost:8081/--/auth/callback`
>
> The app now sends `emailRedirectTo` from `EXPO_PUBLIC_AUTH_REDIRECT_URL`, or
> derives it from `EXPO_PUBLIC_API_URL`. Resend the confirmation email after
> changing these settings. For the fastest local demo, disable email confirmation
> under **Authentication → Providers → Email**; signup then logs in immediately.

Find the LAN IP of the machine running the backend:

```bash
ipconfig getifaddr en0    # macOS; use en1 if your Wi-Fi interface differs
```

Then set in `frontend/.env`:

```dotenv
EXPO_PUBLIC_API_URL=http://10.0.0.248:8000/api
```

Replace `10.0.0.248` with your actual IP. `localhost` only works when the app
runs on the same machine (simulator/web), not on a physical phone.

### 2. Backend (Python venv)

```bash
cd backend
python3 -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
python -m pip install --upgrade pip
pip install -r requirements.lock
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Verify in another shell:

```bash
curl http://127.0.0.1:8000/health                       # {"status":"ok"}
curl -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8000/docs   # 200
```

Use `--host 127.0.0.1` instead of `0.0.0.0` if you only need local
simulator/web access.

### 3. Frontend (Expo Go)

```bash
cd frontend
npm ci                            # CI-equivalent; do not replace with npm install
npx expo start --host lan
```

Scan the QR code with Expo Go on the same Wi-Fi. Press `i` for iOS Simulator
(requires full Xcode) or `a` for Android Emulator. Expo Go is sufficient for the
current dependency set; a native development build is only needed if custom
native code is added later.

#### iOS Simulator — reliable manual launch (recommended)

Do **not** use `npx expo start --ios` on this Mac. That flag makes Expo CLI
find and auto-open an app named `Simulator`; with Xcode 27's `DeviceHub.app` it
fails with `CommandError: Can't determine id of Simulator app ...`. Start Metro
without `--ios`, then open the bundle with `simctl` yourself.

From the repository root, use the CI-pinned Node and clear any stale server/cache:

```bash
export PATH="$HOME/.nvm/versions/node/v22.23.5/bin:$PATH"
node -v                                      # must print v22.23.5

# Only if port 8081 is already held by an old Expo process:
lsof -nP -iTCP:8081 -sTCP:LISTEN
kill <PID>                                   # replace <PID> with the listed PID

cd frontend
EXPO_NO_DOTENV=1 EXPO_OFFLINE=1 \
EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 \
EXPO_PUBLIC_SUPABASE_KEY=non-secret-placeholder \
EXPO_PUBLIC_API_URL=http://127.0.0.1:8000/api \
npx expo start --localhost --port 8081 -c
```

- `-c` clears Metro's cache; use it after switching branches or when you see
  `Unable to resolve ...` / SHA-1 errors for files that clearly exist.
- `EXPO_NO_DOTENV=1` and the dummy loopback values keep the local demo away from
  hosted Supabase. `EXPO_OFFLINE=1` skips the Expo Go upgrade prompt.
- If Metro offers `8082` because `8081` is busy, either reuse the existing server
  or open `exp://127.0.0.1:8082` below instead.

In a second terminal, with a simulator already booted:

```bash
xcrun simctl list devices booted             # confirm a booted device
xcrun simctl terminate booted host.exp.Exponent 2>/dev/null || true
xcrun simctl openurl booted 'exp://127.0.0.1:8081'
```

If no simulator is booted, open one first with `open -a Simulator` (or
`open -a DeviceHub` on Xcode 27), then re-run the `simctl` commands.

A clean run ends with `iOS Bundled ... ms ... (1543 modules)` and no Metro
warnings/errors. OCR of the simulator shows the Home header, the
Home/Groups/Friends/Profile tab bar, `Loading overview…` and `Refresh Home`.
No authenticated data is exercised because the dummy backend has no live API.

Optional shim — only if you deliberately want `expo start --ios` auto-open to
work on Xcode 27. It patches `frontend/node_modules` and must be re-run after
every `npm ci`:

```bash
./scripts/patch-expo-xcode27.sh               # from the repository root; idempotent
```

Optional checks before a demo:

```bash
npx expo install --check
npm run lint
npm run typecheck
npm test
```

## API endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Liveness probe |
| `POST` | `/api/receipts/` | Analyze an uploaded private receipt path with OpenRouter |
| `GET` | `/api/receipts/signed-url` | Authorize and sign an existing receipt object path |
| `POST` | `/api/users/?q=<query>` | Search users (requires bearer token) |
| `PUT` | `/api/users/me` | Create or update the current user's profile; explicit username conflicts return `409` |
| `POST` | `/api/users/me/bootstrap` | Create a missing profile without overwriting an existing one |
| `POST` | `/api/users/me/avatar` | Upload an avatar; creates the public `avatars` bucket on first use |
| `GET` | `/api/friends/financial-summary` | Gross directed friend debts across shared groups, including breakdowns |
| `POST` | `/api/expenses/` | Create expense with exact decimal strings; `Idempotency-Key` is replay-safe after `009` |
| `GET` | `/api/expenses/{id}` | Get expense details |
| `PUT` | `/api/expenses/{id}` | Update an owned expense; `If-Match` detects stale edits |
| `DELETE` | `/api/expenses/{id}` | Delete an expense |
| `POST` | `/api/groups/{group_id}/settlements` | Record a full offline settlement (borrower only) |
| `GET` | `/api/groups/{group_id}/settlements` | List verified settlement history (group members only) |

Money values are transported as decimal strings (for example `"12.34"`); JavaScript `number` is display-only.

## Offline settlement and private receipts

- Recording a settlement is an **offline bookkeeping action**. Buddy-Bank does not transfer funds.
- Only the borrower can record a full settlement. Lender, amount, group membership, idempotency and current outstanding debt are validated server-side.
- Legacy `is_paid` debt rows are historical. They are preserved but are not copied into settlement history because actor and payment time are unknown.
- Receipt images are uploaded to the private `receipts` bucket as `groupId/expenseId/...` paths. The backend signs a URL only after checking group membership and, for an attached receipt, the exact expense reference.

## Tests

```bash
# Backend (with disposable loopback PostgreSQL)
BUDDY_BANK_TEST_DATABASE_URL='postgresql+asyncpg://postgres:test_password@127.0.0.1:55432/buddy_bank_test' \
  backend/venv/bin/python -m pytest -q -ra

# Frontend (CI-equivalent)
cd frontend
npm ci
npm run lint
npm run typecheck
npm test
```

CI runs both jobs with a disposable `postgres:16-alpine` service and no Supabase secrets.

## Remaining limitations

- Live migrations and dashboard policy changes still need explicit approval and a maintenance window.
- The SQL signup trigger is not applied live; missing profiles are bootstrapped by the backend on signup/login/profile load instead.
- Live ledger drift (`236.00`) requires human review before `002`; the reconciliation script is prepared but not applied.
- Migration `003` needs separate technical-lead approval; account deletion/pseudonymous identity remains a deferred design decision.
- Xcode 27 requires the local Expo CLI shim; re-run it after every `npm ci`.
- `npm audit` still reports advisories that require major SDK upgrades; none was applied.
- No public deployment, store publishing or live financial writes are performed by this repository's CI.

## Runtime and development reset status (2026-11-28)

- The hosted development project targets the same Supabase ref from backend and frontend, but it still has the old 9-table schema. Current backend endpoints therefore return HTTP 500 for most authenticated reads; see `docs/product-completion/PERFORMANCE-AUDIT.md`.
- The authorized clean reset is **BLOCKED**: five Auth accounts beyond aliases A/B/C were found and their ownership cannot be verified. No Auth user, financial row, Storage object, or schema object was deleted.
- The `receipts` Storage bucket is currently public and needs owner review during the reset window.
- Repeated `GET /v1/models 404` requests are from an unrelated OpenAI-compatible client probing port 8000; Buddy-Bank has no such endpoint and did not call it.
- For iOS Simulator on the same Mac use `./scripts/update-dev-api-url.sh --simulator` (loopback), then stop and restart Metro with `expo start --localhost --port 8081 -c`. For a physical device use `--lan` and start Metro on the LAN.
- Network failures now produce an actionable error and sanitized development diagnostics; see `docs/product-completion/RUNTIME-ISSUES.md`.

### Hosted reset follow-up

The development project was rebuilt; the old-schema warning above is historical. A/B/C and a small synthetic demo are available. See [hosted verification and limits](docs/product-completion/AUTHENTICATED-E2E-REPORT.md).

Run the backend in one terminal and Expo in another from the repository root:

```sh
(cd backend && venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000)
./scripts/update-dev-api-url.sh --simulator
(cd frontend && npm exec -- expo start --localhost --port 8081 -c)
```

With an iPhone Simulator booted, open Expo Go with `xcrun simctl openurl booted 'exp://127.0.0.1:8081'`. Use the approved local test credentials, never committed. For a physical iPhone use the same reachable LAN for backend and Metro; physical device behavior was not verified here.
