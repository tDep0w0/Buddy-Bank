# Product report — interim, not release acceptance

## 1–3. Status, feature matrix and architecture

Phase 7 has validated local implementation checkpoints but remains open; Buddy-Bank is not complete. The [feature tracker](FEATURE-TRACKER.md) is the per-ID matrix for all seven phases, including evidence, blocked work and acceptance criteria. [Architecture decisions](ARCHITECTURE-DECISIONS.md) record accepted boundaries and future proposals separately.

## 4–8. Data, implementation, finance and security

- [Migration plan](DATABASE-MIGRATION-PLAN.md): prerequisite 001–007 are still missing on hosted Supabase; 009 adds a backend-only replay record, exercised in PostgreSQL fixtures. No schema, storage or ledger writes were made to hosted Supabase. Read-only evidence found a $236.00 discrepancy and a legacy paid debt of $70.00; neither was changed.
- [Phase 7 report](PHASE-07-REPORT.md): scoped debt summaries, server-authorized expense editing and retry, private object-owner checks, scoped receipt review, stale-safe group search, and username conflicts. Owner checks derive identity from verified auth; unknown creators remain immutable. Decimal accounting remains atomic. Phase 7 receipt validation does not make the hosted public bucket private; that requires 006 and a verified deployment.

## 9–12. Validation, runtime, limitations, and blockers

203 backend tests passed on disposable loopback PostgreSQL, 47 frontend tests passed, typecheck and iOS bundle succeeded, Expo Doctor 18/18. A simulator shell rendered with dummy loopback configuration; no authenticated mobile financial workflow, physical iPhone or multi-user verification has been completed. No GitHub Actions run was triggered for the local branch. See the Phase 7 report for commands, warning counts and test scope.

Open: group editing, occurrence dates, auth provider and callback flow, later phases, supported hosted migration rehearsal, and final device checks. Owner decisions: approve an isolated Supabase test project/accounts and provider configuration; review existing ledger reconciliation before any hosted change; separately approve retention and account-deletion policy. No irreversible or external operation is implied by this report.

## 13–14. Startup and Git

Use the [test strategy](TEST-STRATEGY.md) for exact disposable PostgreSQL, backend, iOS and phone commands, and the [local demo guide](../local-demo-guide.md) for `.env` and current callback configuration. Do not point Phase 7 acceptance flows at the unmigrated hosted database. Backend `/health` alone does not prove domain readiness.

Branch: `feat/product-completion` (local only). Verified base `101190b476733f10840dcc8a25dcbba58b2d373f`; tested code checkpoint `c58d6ce`, with intermediate commits listed in [Progress](PROGRESS.md). No push or merge.

## 15. Manual acceptance to perform on an approved disposable environment

1. Configure provider callbacks, migrate fresh and upgraded schemas, generate DB types, and verify roles and private storage before writes.
2. Use three disposable accounts. Verify confirmation/login/reset and account switching, connection errors, username conflicts and existing profile preservation.
3. Compare friend gross totals and group breakdowns in both directions. Exercise search, no matches and rapid query changes.
4. Create/edit manual and itemized expenses, retry a timed-out create with the same key, test a stale owner edit, and reject unauthorized edits and attachment replacement. Check exact totals, debt, settlements and historical rows after each action.
5. Verify draft isolation, cancellation, network failure and receipt scans with test fixtures; exercise the same flows on simulator and physical iPhone. Recheck with multiple devices after remaining phases land.
