# Buddy-Bank

> Group expense splitting: create groups, add expenses, split per item, simplify debts and record offline settlements.

## Status

- Frontend targets **Expo SDK 54 / React Native 0.81.5**. CI pins Node `22.23.5` / npm `10.9.9` and uses `npm ci`.
- Expense CRUD, receipt scanning, user search, signup/login/profile flows and offline settlement are wired to real APIs.
- SQL migrations `001`–`007` are prepared and rehearsed on disposable PostgreSQL, but **none has been applied to live Supabase**. See [`supabase/sql/README.md`](supabase/sql/README.md).
- Public deployment, app-store publishing and account/group deletion remain deferred.
- Local iOS Simulator launch requires a full Xcode installation; only Command Line Tools are present on the current Mac.

## Features

- Group management: create, list and edit groups.
- Expense tracking: manual or AI-assisted receipts, categories, descriptions and per-item splits.
- Debt simplification: greedy minimum-transfer calculation.
- Offline settlement: only the borrower records a payment; the backend writes a settlement event and derives current debt, without moving money.
- Friends: search, send and accept requests.
- Auth/profile: Supabase email/password, Google OAuth, profile and avatar editing.
- Private receipts: uploads go to a private bucket; viewing uses a short-lived signed URL after authorization.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React Native 0.81.5, Expo SDK 54, expo-router v6, TypeScript |
| Backend | Python 3.12, FastAPI, SQLAlchemy async, Pydantic v2 |
| Database | Supabase PostgreSQL; local disposable PostgreSQL 16 for tests |
| Auth | Supabase Auth (email/password + Google) |
| Storage | Supabase Storage, private `receipts` bucket |
| AI | OpenRouter for receipt parsing |

## Prerequisites

- Node.js `22.23.5` and npm `10.9.9` (CI versions; newer local versions may work but are not authoritative).
- Python `3.12`.
- A Supabase project and an OpenRouter API key for full E2E. Never commit keys.
- PostgreSQL 16 (Docker is fine) for backend integration tests.
- Full Xcode plus an iOS Simulator runtime if launching on the iOS Simulator.

## Local startup

See [`docs/local-demo-guide.md`](docs/local-demo-guide.md) for the exact command sequence and E2E checklist.

Backend:

```bash
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.lock
cp .env.example .env       # fill values locally; never commit .env
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Verify: `curl http://127.0.0.1:8000/health` → `{"status":"ok"}`.

Frontend:

```bash
cd frontend
npm ci
cp .env.example .env       # set EXPO_PUBLIC_SUPABASE_URL / KEY / API_URL
npx expo install --check
npx expo-doctor
npx expo start
```

Press `i` for iOS Simulator (requires Xcode), `a` for Android Emulator, or scan the QR code with Expo Go. Expo Go is sufficient for the current dependency set; a native development build is not required unless custom native code is added. Use your Mac LAN IP instead of `localhost` in `EXPO_PUBLIC_API_URL` when testing on a physical device.

## API endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Liveness probe |
| `POST` | `/api/receipts/` | Analyze an uploaded private receipt path with OpenRouter |
| `GET` | `/api/receipts/signed-url` | Authorize and sign an existing receipt object path |
| `POST` | `/api/users/?q=<query>` | Search users (requires bearer token) |
| `POST` | `/api/expenses/` | Create expense with exact decimal strings |
| `GET` | `/api/expenses/{id}` | Get expense details |
| `PUT` | `/api/expenses/{id}` | Update an expense |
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
- Live ledger drift (`236.00`) requires human review before `002`; the reconciliation script is prepared but not applied.
- Migration `003` needs separate technical-lead approval; account deletion/pseudonymous identity remains a deferred design decision.
- iOS Simulator cannot start until Xcode is installed and selected.
- `npm audit` still reports advisories that require major SDK upgrades; none was applied.
- No public deployment, store publishing or live financial writes are performed by this repository's CI.
