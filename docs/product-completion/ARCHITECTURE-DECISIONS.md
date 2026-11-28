# Architecture decisions

**Accepted boundaries**

**Phase 8 elaborations:** A group's owner is its single `owner_id` referencing an active membership via a deferred FK; Admin and Member are the only assignable membership roles. Transfers leave the former owner Admin. Inactive membership stays for history but is not access; archive keeps active reads. Reversing an expense involving an inactive participant is disallowed. Invitation history is durable, recipient acceptance is the only enrollment path, and stale invitations are cancelled under the group lock. The [permission matrix](PHASE-08-REPORT.md#effective-permission-matrix) defines exceptions.

Calendar dates are nullable, not instants; legacy nulls show UTC recorded dates with explicit unknown purchase date. Receipt scanning may suggest a date, but only user acceptance can persist it. OAuth callbacks, email confirmation and recovery are distinct; runtime redirect configuration is independent of the API host and native PKCE uses Expo cryptographic primitives. Local tests and provider/runtime acceptance are separate gates.

1. Retain Expo 54, Expo Router, FastAPI, async SQLAlchemy and Supabase. Financial and privileged writes derive identity from verified auth; API authorization does not depend on hidden controls or legacy client grants.
2. Keep Decimal, NUMERIC and decimal strings across API boundaries. Frontend inputs map to checked integer cents. Weighted allocations use largest remainder with stable user-ID ties; percentage input uses scaled integers summing exactly to 100%. No silent rebalance of imported data.
3. Keep one PostgreSQL transaction per financial mutation: group advisory lock, memberships locked in user-ID order, then resource and authorization recheck. Group membership/archive operations use the same order. Avoid storage/provider calls under a financial lock when practicable; account for race boundaries and compensate via delayed cleanup, not unscoped deletes.
4. Keep historical identity, purchase date and confirmation status explicitly unknown unless evidenced. Never infer creator from payer or owner from member ordering. Keep occurrence dates as local ISO calendar dates (`DATE`) independently from insertion timestamps.
5. Drafts are in-memory and scoped to the acting user, group, random draft ID, and mode/expense, unless a later secure persistence design is justified. Review working copy is separate from accepted form data; stale asynchronous results must not overwrite either.

**Proposed policies to test before rollout**

- Owner: settings, role changes, transfer/archive; admin: settings and ordinary invitations/removals; member: view and mutate owned expenses. None of the roles may edit another user's financial records. Departures preserve membership references; block if obligations or unresolved payments exist. Legacy owner-null groups require a reviewed claim rather than a guessed owner.
- Refunds are linked exact negative contributions with explicit payer/participant reversals, capped cumulatively per original expense and allocation. Block incompatible original edits/deletes after a linked refund unless a separately auditable correction is designed.
- Settlement reports should be pending and affect balances once on recipient confirmation after locked revalidation. Existing settled rows are applied historical events with unknown recipient confirmation. Corrections append linked compensating events; confirmation and reversal cannot double-apply. Product policy must be validated before deployment.
- Financial activity is an append-only group-authorized projection from mutations with immutable display snapshots; never depend on a deleted row to render its event. Home and friend rollups use complete authorized projections, not pagination pages. Start with explicit/focus refresh, not claimed realtime.
- Accounts keep a stable historical ledger identity independent of authentication access; retaining shared receipt histories and outstanding debt needs owner approval. Currency preference is non-converting until an explicit currency ledger exists.
