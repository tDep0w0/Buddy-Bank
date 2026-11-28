# Buddy-Bank

> Group expense splitting: create groups, add expenses, split per item, simplify debts and record offline settlements.

## Status

- Frontend targets **Expo SDK 54 / React Native 0.81.5**. CI pins Node `22.23.5` / npm `10.9.9` and uses `npm ci`.
- Expense CRUD, receipt scanning, user search, signup/login/profile, friendship lifecycle, direct expenses, payment reports with recipient confirmation, corrections and financial activity are wired to authorized backend APIs.
- Phases 0–6 are integrated into `main`; Phases 7–10 are being completed on `feat/product-completion`. See the [tracker](docs/product-completion/FEATURE-TRACKER.md) and [Phase 10 report](docs/product-completion/PHASE-10-REPORT.md).
- SQL migrations `001`–`007` and `009`–`018` are prepared and rehearsed on disposable PostgreSQL, but **none has been applied to live Supabase**. See [`supabase/sql/README.md`](supabase/sql/README.md). Hosted financial flows require that approved migration window first.
- `POST /api/groups/{id}/settlements` is retired (`410 Gone`); new offline payments must use `POST /payment-reports` followed by recipient confirmation. Buddy-Bank records offline payments and never transfers money.
- Public deployment, app-store publishing and account/group deletion remain deferred.
- Full Xcode 27.2 is installed and selected. Expo SDK 54 needs the local Xcode 27/DeviceHub shim (see below) before iOS Simulator launch.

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

#### iOS Simulator (Xcode 27)

Xcode 27 replaces `Simulator.app` with `DeviceHub.app`, but Expo SDK 54 still
looks for an app named `Simulator`. After `npm ci`, patch the local CLI copy from
the repository root:

```bash
./scripts/patch-expo-xcode27.sh   # idempotent; patches frontend/node_modules only
cd frontend
EXPO_OFFLINE=1 npx expo start --ios --port 8081
```

`EXPO_OFFLINE=1` skips the Expo Go 54.0.7 upgrade prompt; installed Expo Go
54.0.6 works with this SDK. Omit it in an interactive terminal if you want to
install the recommended Expo Go build. Re-run the shim after every `npm ci`,
because it only changes `frontend/node_modules`.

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
