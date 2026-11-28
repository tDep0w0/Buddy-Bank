# Phase 6 production readiness report

Date: 2026-11-28  
Baseline: `80c6d56` on `feat/phase6-production`

## Implemented in this pass

- Native Supabase session persistence now uses Expo SecureStore (OS keychain /
  keystore); web keeps origin-scoped browser storage. Local sign-out checks the
  Supabase error result.
- Added email password-reset request UI and a deep-link reset screen. Successful
  reset globally revokes sessions and sends the user back to login.
- Profile name/username validation, duplicate-save guard, post-save profile
  refresh, and stronger password length validation are in place. Signup enforces
  the same minimum password and username rules and retains Supabase's
  confirmation-required behavior.
- Added GitHub Actions for backend tests, frontend lint/typecheck/tests, and a
  repository secret scan. Both builds install from lockfiles (`pip install -r
  backend/requirements.lock`, `npm ci`).
- Added EAS build profiles and production configuration/deployment guidance.
  Existing `frontend` bundle/package identifiers remain explicit placeholders.
- Added privacy, retention, AI provider, offline settlement and store checklist
  drafts in `docs/release-policy-drafts.md`.

## Critical blocker: account deletion

No account deletion endpoint or UI is enabled. The existing graph ties
`auth.users` to `public.user` with cascade, while financial identity FKs need
RESTRICT to preserve payer/split/member/debt/settlement history (migration 003
is prepared only). Deleting Auth today can cascade-delete the profile and fail
on retained financial rows; anonymizing first can also strand an active login if
an external Auth operation fails. There is no durable cross-system deletion
state machine, storage ownership index, or approved retention period.

An owner/privacy decision is required on (1) retaining a pseudonymous stable
financial identity and which ledger fields remain, (2) retention period/legal
basis for expenses, settlement records and receipt images, and (3) whether
shared group/receipt assets are retained, deleted, or transferred. Until those
decisions are approved, a safe implementation cannot guarantee actual Auth
deletion, retry recovery, privacy erasure and shared ledger preservation
simultaneously. No migration 008 was prepared because its schema and irreversible
data retention behavior depend on that decision. Migration 003 remains prepared
and unapplied.

## Other release blockers / manual checks

- `frontend` is not a release-ready unique iOS/Android identifier. Owner must
  choose final identifiers; none were invented.
- Set Supabase allowed redirect URLs, email confirmation and reset templates,
  SMTP sender, HTTPS production API URL, and approved AI provider/retention
  terms in the respective dashboards. No live dashboard was modified.
- Backend CORS is currently permissive (`*`, credentials disabled); configure
  production origin restrictions at deployment before exposing the API.
- `npm ci` reports 43 existing audit findings (1 low, 19 moderate, 21 high,
  2 critical). Dependency advisory triage belongs to OpenCode's Phase 4 work;
  no dependency upgrades were made here.
- Verify OAuth is not required; this work adds no provider. Existing Google
  buttons are legacy UI and are not part of a production-ready configured flow.
- Physical iOS/Android verification is required for SecureStore persistence,
  universal/deep links, password recovery and photo permissions.

## Migration dependencies

No migration was applied. Existing planned sequence remains 001, 002 (after
read-only reconciliation), 003 only after deletion policy approval, 004/005
after security review, then merged Phase 4 `006_private_receipt_storage.sql`
before 007. The Phase 4 branch owns dependency/security triage and migration
readiness; reconcile its final migration set before any deployment. Account
deletion needs a separately reviewed migration 008+ after owner policy approval.

## Verification

Verified locally: backend `154 passed` (two SQLAlchemy/Starlette warnings);
frontend lint passes with existing warnings; frontend typecheck passes;
frontend tests pass (`4` files, `33` tests). Backend tests used only the
loopback PostgreSQL database `buddy_bank_test_production`; no production
credentials were used. `npm ci` completed from `package-lock.json`.
