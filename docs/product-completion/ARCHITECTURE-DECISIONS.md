# Architecture decisions

**Accepted boundaries**

**Phase 8 elaborations:** A group's owner is its single `owner_id` referencing an active membership via a deferred FK; Admin and Member are the only assignable membership roles. Transfers leave the former owner Admin. Inactive membership stays for history but is not access; archive keeps active reads. Reversing an expense involving an inactive participant is disallowed. Invitation history is durable, recipient acceptance is the only enrollment path, and stale invitations are cancelled under the group lock. The [permission matrix](PHASE-08-REPORT.md#effective-permission-matrix) defines exceptions.

Calendar dates are nullable, not instants; legacy nulls show UTC recorded dates with explicit unknown purchase date. Receipt scanning may suggest a date, but only user acceptance can persist it. OAuth callbacks, email confirmation and recovery are distinct; runtime redirect configuration is independent of the API host and native PKCE uses Expo cryptographic primitives. Local tests and provider/runtime acceptance are separate gates.

1. Retain Expo 54, Expo Router, FastAPI, async SQLAlchemy and Supabase. Financial and privileged writes derive identity from verified auth; API authorization does not depend on hidden controls or legacy client grants.
2. Keep Decimal, NUMERIC and decimal strings across API boundaries. Frontend inputs map to checked integer cents. Weighted allocations use largest remainder with stable user-ID ties; percentage input uses scaled integers summing exactly to 100%. No silent rebalance of imported data.
3. Keep one PostgreSQL transaction per financial mutation: group advisory lock, memberships locked in user-ID order, then resource and authorization recheck. Group membership/archive operations use the same order. Avoid storage/provider calls under a financial lock when practicable; account for race boundaries and compensate via delayed cleanup, not unscoped deletes.
4. Keep historical identity, purchase date and confirmation status explicitly unknown unless evidenced. Never infer creator from payer or owner from member ordering. Keep occurrence dates as local ISO calendar dates (`DATE`) independently from insertion timestamps.
5. Drafts are in-memory and scoped to the acting user, group, random draft ID, and mode/expense, unless a later secure persistence design is justified. Review working copy is separate from accepted form data; stale asynchronous results must not overwrite either.

**Phase 9 elaborations:** `expense_payer` rows are the authoritative source for who paid and how much; the legacy `payer_id` is only a display alias and backfill seed. The insert trigger supplies the implicit row for old clients, but advanced writes replace all payer rows atomically under the group lock. Allocation rules are proven server-side in integer cents and item rules only prove the canonical top-level shares; they never post a second ledger effect.

Refunds are append-only records, not negative expenses. A refund first verifies actor/creator, archive state and exact replay, then the revision, then caps each recipient against remaining original contributions, reduces participant shares proportionally to the remaining unreversed shares, and applies `−cash returned + share returned`. Settlements already applied remain applied. Any refund freezes the original expense for further edit/delete; history rows are protected by SQL triggers and never updated or deleted.

Receipt extraction is an untrusted suggestion channel. A strict bounded schema separates extracted, computed and user-confirmed totals. The server recomputes payables from raw net line totals: receipt discount is allocated first, then positive tax/fees/tip on post-discount lines, with no inferred tax rates, hidden balancing items or currency conversion. A mismatch blocks acceptance; the user must correct the source values. `line_detail` preserves raw receipt data for re-reconciliation while `price` stores the accepted payable.

Device drafts are deliberately local and scoped by Supabase project, account, group, form/mode and expense ID. They store durable object paths and numeric state only — never bearer tokens, signed URLs, raw images or temporary URIs. A saved draft ID acts as a compare-and-swap guard, so a second mounted form cannot silently overwrite pending work. Account/group changes clear review working state, and stale async results are ignored by the latest-request guard.

**Phase 10 decisions:** An ordinary offline payment is a borrower report, not a
balance mutation. `POST /api/groups/{group_id}/payment-reports` reserves an
amount under the group lock; only the named recipient may confirm it once, also
under the group lock, after the outstanding debt is revalidated. The legacy
`POST /settlements` write path now returns `410 Gone` so no old client can erase
a debt by assertion. Already-applied legacy settlements remain `applied_legacy`
with unknown confirmation metadata and are never relabelled as confirmed.

Corrections are append-only full reversals requested by either involved party
and approved or rejected by the other. A pending report is never reversed: it
must be cancelled by the borrower or disputed by the lender. Reversal restores
the exact original directed debt; no history row is deleted or silently edited.
Group lifecycle guards block archive/departure while reports or corrections are
unresolved, and all financial reads are scoped to active membership or explicit
historical involvement. Friendship writes are backend-only; a canonical direct
pair is a two-member group guarded by a unique index and immutable membership.
Financial activity is written in the causing transaction, deduplicated, and
immutable; the UI must treat a pending report as pending, never as a completed
settlement.

**Proposed policies to test before rollout**

- Owner: settings, role changes, transfer/archive; admin: settings and ordinary invitations/removals; member: view and mutate owned expenses. None of the roles may edit another user's financial records. Departures preserve membership references; block if obligations or unresolved payments exist. Legacy owner-null groups require a reviewed claim rather than a guessed owner.
- Refunds are linked exact negative contributions with explicit payer/participant reversals, capped cumulatively per original expense and allocation, as described above. Incompatible original edits/deletes stay blocked after a linked refund unless a separately auditable correction is designed.
- Settlement reports should be pending and affect balances once on recipient confirmation after locked revalidation. Existing settled rows are applied historical events with unknown recipient confirmation. Corrections append linked compensating events; confirmation and reversal cannot double-apply. Product policy must be validated before deployment.
- Financial activity is an append-only group-authorized projection from mutations with immutable display snapshots; never depend on a deleted row to render its event. Home and friend rollups use complete authorized projections, not pagination pages. Start with explicit/focus refresh, not claimed realtime.
- Accounts keep a stable historical ledger identity independent of authentication access; retaining shared receipt histories and outstanding debt needs owner approval. Currency preference is non-converting until an explicit currency ledger exists.
