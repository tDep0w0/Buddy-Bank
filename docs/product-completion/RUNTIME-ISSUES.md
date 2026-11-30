# Runtime issues

Final Phase 11: the `default:pig` Create Group crash came from passing a bundled avatar identifier to a native URI loader. Shared resolution and on-error fallback are implemented; interactive sign-off is pending. See [final report](PHASE-11-FINAL-REPORT.md).

Statuses: IMPLEMENTED, TESTED, VERIFIED, BLOCKED.

## Issue 1 — `GET /v1/models 404`

- **Symptom:** repeated `GET /v1/models HTTP/1.1 404 Not Found` in uvicorn logs next to `GET /health 200`.
- **Root cause:** an unrelated OpenAI-compatible client probing `http://localhost:8000/v1/models`. Buddy-Bank has no such route and never calls it.
- **Evidence:** repository and local-config searches found no `/v1/models` caller in Buddy-Bank or configured provider files. The only port-8000 listener is Buddy-Bank uvicorn. The earlier `127.0.0.1:8000` config hit was old terminal history from unrelated `Diary_w_Fura`.
- **Changed files:** none for this probe.
- **Fix:** no fake endpoint was added and access logs were not disabled. Correct the unrelated client's provider base URL instead.
- **Regression test:** not applicable; no Buddy-Bank defect.
- **Before/after:** still an external probe; Buddy-Bank returns 404.
- **Remaining limitation:** exact probing process was not observed during the short monitoring window.
- **Status:** VERIFIED as unrelated to Buddy-Bank.

## Issue 2 — React Native `TypeError: Network request failed`

- **Symptom:** Expo fetch failed with `fetch.umd.js` `xhr.onerror`.
- **Root cause:** the configured API host depended on a Mac LAN address that changed. At one check the active address was `172.31.2.69` while `EXPO_PUBLIC_API_URL` remained `http://10.0.0.248:8000/api`; a direct request to the stale address timed out. Later the active address returned to `10.0.0.248`, where `/health` responded in ~1.8 ms.
- **Evidence:** `ipconfig getifaddr en0` observed both addresses; `curl` to the stale address returned `000`; backend binds `0.0.0.0:8000`.
- **Changed files:** `scripts/update-dev-api-url.sh`, `frontend/src/services/apiClient.ts`, `frontend/src/services/apiClient.test.ts`, `README.md`.
- **Fix:** a reproducible script resolves the current LAN address and rewrites only `EXPO_PUBLIC_API_URL` in ignored `frontend/.env`. The API client converts fetch failures into an actionable `ApiClientError` and logs only method, sanitized pathname, duration, category, and status in development.
- **Regression test:** verifies actionable error and that query strings/tokens are not logged.
- **Before/after:** stale-address request `000`/timeout; current-address `/health` `200` in 1.8 ms. Authenticated screen-level flow remains BLOCKED by schema mismatch.
- **Status:** IMPLEMENTED / TESTED; VERIFIED at host network level.

## Issue 3 — Authenticated API failures from old schema

- **Symptom:** 76 of 80 read-only authenticated endpoint calls returned HTTP 500 with a 21-byte plain-text body.
- **Root cause:** hosted database has the old 9-table schema; backend expects migrations `009`–`018` objects such as `user_group.active`, `group.archived_at`, `financial_activity`, `settlement`, `expense.created_by`.
- **Evidence:** read-only `information_schema` inspection confirmed missing objects; unauthorized calls correctly returned 401.
- **Changed files:** none; approved reset is blocked by unverifiable account ownership.
- **Fix:** no speculative migration was applied; additive migration was assessed and rejected as unsafe.
- **Before/after:** unchanged until reset/schema installation.
- **Status:** BLOCKED.

## Issue 4 — Receipts bucket is public

- **Symptom:** Supabase Storage reports `receipts` as `public: true` with one object.
- **Root cause:** pre-reset hosted configuration drift.
- **Fix:** deferred to the authorized reset window with policy validation.
- **Status:** BLOCKED.

## Hosted follow-up

- An already-running Uvicorn process timed out on its first protected query after the schema change. Restarting the known Buddy-Bank process restored that path; no unrelated processes were terminated. The exact cause of that one timeout was not isolated.
- **Receipt draft/attach 403:** hosted Storage `info()` omits owner fields. The backend now consults provider-managed `storage.objects.owner_id` (legacy `owner` fallback) after group/path authorization, keeping the image byte and format checks. Real ordinary-user upload, draft signing, attachment and protected download passed.
- **Dated activity 500:** PostgreSQL returns `DATE` as a Python date; output validation now accepts that representation but still rejects timestamps.
- **Friend Detail 500:** the reused debt query needed an explicit null group filter, and zero-debt shared rows did not provide the aliases required by the assembler. Both fixed with an integration fixture covering shared history.
- **Diagnostics:** frontend route logs now mask UUID path segments and drop query/fragment. Expo sign-in rendered on Simulator; authenticated mobile UX has not been verified.
- **AI extraction remains blocked:** an actual synthetic private receipt request returned 502. OpenRouter's key endpoint returned 401 with the configured key, while its public catalog listed the configured model. Replace the backend-only key before retrying; manual receipt attachment is verified independently.

## Phase 11.6: stale development API host

Use `./scripts/update-dev-api-url.sh --simulator` and restart Metro with `--localhost -c`. Only physical devices should use `--lan`. Direct Supabase Profile/Groups succeeding is not proof of FastAPI transport. Use `/health` via both Mac and Simulator, but also run an authenticated read against the same base URL. See [incident evidence and remaining QA](PHASE-11.6-REPORT.md).
