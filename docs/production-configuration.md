# Production configuration and deployment

## Frontend

1. Copy `frontend/.env.example` to a local `.env`; use only the Supabase URL,
   publishable/anon key, and API base URL. `EXPO_PUBLIC_*` values are embedded
   in the installed app and are never secrets.
2. Configure the same three public values in EAS environments (`development`,
   `preview`, and `production`). Do not add a service-role, database, or AI key
   to EAS or a mobile bundle.
3. The current iOS bundle ID and Android package are the placeholder `frontend`.
   The owner must choose globally unique release identifiers before a store
   build. They are intentionally not guessed here.
4. Configure the `frontend://` scheme and the exact password-reset redirect
   `frontend://authTab/reset-password` in Supabase Auth URL Configuration. Add
   the production app link(s), approved website redirect, and email templates;
   test links on physical iOS and Android devices. The Supabase Auth password
   recovery template must return the PKCE/token values expected by the app.
5. Add the chosen bundle/package IDs to the native app config and set production
   API URL to HTTPS. The repository still has an HTTP localhost example for
   simulators. Android cleartext traffic and iOS arbitrary ATS loads are not
   enabled for release builds.

## Backend environment

Copy `backend/.env.example` to a deployment secret store. Required server-only
values: `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`, `DB_NAME`,
`SUPABASE_URL`, `SUPABASE_KEY` (service role), and `OPENROUTER_API_KEY`. Never
put these in frontend variables, source control, mobile builds, or CI logs.
Use a restricted database role where possible; the current Supabase service
role is a broad credential and must be stored/rotated only on the server.

## Deployment sequence

1. Run all prepared SQL migrations against a disposable Supabase-compatible
   environment and verify schema, RLS, grants, storage policies and rollback.
2. Take a backup/PITR checkpoint and apply only the specifically approved
   migrations to the intended project. This repository does not apply them.
3. Deploy the backend over HTTPS with production CORS origins explicitly
   restricted at the hosting edge. Health-check `/health`, then smoke-test with
   test accounts and a non-production group.
4. Rebuild iOS/Android binaries after changing native identifiers or schemes.
   Verify secure session persistence, reset links, camera/photo permissions,
   push-free navigation and logout on physical devices.

Backend CI installs the committed `backend/requirements.lock`; frontend CI uses
`frontend/package-lock.json` with `npm ci`. Regenerate the Python lock only as a
reviewed dependency change. Dependency advisory triage is owned by the Phase 4
integration workstream; this phase does not upgrade packages.
