# Account deletion and financial history policy (prepared, not production-ready)

This document records the account-deletion design review for the expense
backend. No production deletion endpoint is implemented. The only locally
actionable change is the prepared protective migration
`supabase/sql/003_protect_financial_history_on_account_deletion.sql`, which must
not be applied remotely without technical-lead approval.

## 1. Current foreign-key graph (from `backend/app/db/models.py`)

| Relationship | Current action | Financial impact |
|---|---|---|
| `auth.users.id -> public.user.id` (`users_id_fkey`) | `CASCADE` | Deleting an auth user deletes the profile row. |
| `expense.payer_id -> public.user.id` (`expenses_payer_id_fkey`) | `CASCADE` | Can delete the expense and, by cascade, its items/splits. |
| `expense.created_by -> public.user.id` (`expenses_created_by_fkey`, migration 001) | `SET NULL` | Preserves the expense only when the creator is not also payer/participant/member; loses creator audit identity. |
| `expense_split.user_id -> public.user.id` (`expense_splits_user_id_fkey`) | `CASCADE` | Can remove one allocation while the expense total remains, breaking split totals. |
| `user_group.user_id -> public.user.id` (`user_group_user_id_fkey`) | `CASCADE` | Removes a member's balance/spend row and can make group balances non-zero. |
| `debt.borrower_id/lender_id -> public.user.id` (`debts_borrower_id_fkey`, `debts_lender_id_fkey`) | `CASCADE` | Can erase unpaid or paid debt history. |
| `friend.user1_id/user2_id -> public.user.id` | `CASCADE` | Personal relationship only; not part of the ledger. |
| `friend_request.sender_id/receiver_id -> public.user.id` | no explicit action (`NO ACTION`) | Personal relationship only; pending requests block delete until handled. |
| `group.id -> expense/user_group/debt` | `CASCADE` | Group deletion still cascades all financial history; out of scope here. |
| `expense.id -> receipt_item/expense_split`; `receipt_item.id -> expense_split.receipt_item_id` | `CASCADE` | Removes detail rows when an expense is deleted. |
| `receipt_image_url`, `group.image_url`, `user.image_url` | text URL, no FK | Supabase Storage objects are not protected by any FK. |

There is no group owner column. Group authorization is membership-based through
`user_group`; `expense.created_by` is audit ownership only, and `payer_id` is
never treated as owner.

## 2. Prepared protective action

Migration `003_protect_financial_history_on_account_deletion.sql` changes the
five financial identity FKs (payer, split participant, group member, debt
borrower and debt lender) to `ON DELETE RESTRICT`. This blocks an accidental
cascade from `auth.users` into `public.user` while any financial reference
exists. It does **not**:

- delete an account;
- anonymize personal data;
- detach financial identity from login identity;
- clean Storage objects;
- preserve `created_by` if that row is deleted and no RESTRICT applies;
- or replace a deliberate archival/reassignment process.

`RESTRICT`, `SET NULL` and anonymization are protective mechanisms only. None of
them alone constitutes complete account deletion.

## 3. Required deletion policy (awaiting technical-lead approval)

A complete policy must satisfy all of the following:

1. **Retain ledger rows and accounting invariants.** Expense totals, canonical
   top-level splits, item allocations, group balance sums and paid-debt rows
   must remain consistent. No cascade may delete or partially rewrite them.
2. **Separate retained financial identity from personal data.** Live financial
   rows need a stable, non-login identity. Personal fields (`username`,
   `realname`, `image_url`, auth email) must be removable independently.
3. **Actually delete the account.** Login identity and personal profile rows
   must be removable; merely disabling login or setting `deleted_at` is not
   sufficient.
4. **Remove personal data and Storage objects where appropriate.** Avatars,
   group photos and receipt images are text URLs with no FK; a reviewed
   `storage.objects` cleanup must delete files after the profile is retired.
5. **Do not expose deleted users' personal information.** Future API/RLS
   responses must render retired identities as pseudonymous labels or IDs,
   never deleted users' names, emails or images.
6. **Use the shared financial locking protocol.** Any deletion/retirement that
   touches balances, debts or allocations must acquire the group advisory lock,
   then ordered `user_group` row locks, revalidate membership/balances, and
   commit once in the outer transaction.

## 4. Exact redesign options for approval

| Option | Result | Why it needs approval |
|---|---|---|
| A. Financial principal table | Add `financial_identity(id, created_at)`; point expense/split/user_group/debt at it; keep `public.user` as the login/personal profile; delete `public.user` and auth user while financial rows keep the principal ID. Backfill principals from existing user IDs. | Requires FK rewrites, application query changes, RLS changes and a backfill strategy. This is the recommended direction but is a significant identity-model redesign. |
| B. Archive-then-delete | Copy immutable ledger snapshots to archive tables, verify totals, then delete live financial rows and profile in one transaction. | Legal/audit decision required; deleting live balances changes group history and cannot be reversed from the migration alone. |
| C. Reassign to a system identity | Move all financial references to a reserved system user before deleting the profile. | Destroys per-person attribution and may misrepresent who paid or owed; requires consent/legal review. |
| D. Retired profile only | Keep `public.user`, clear personal fields and disable auth login. | Explicitly **not** account deletion; may retain personal identifiers in auth and Storage. |

**Status: STOPPED for technical-lead approval.** Option A is recommended, but no
large identity rewrite is implemented in this hardening milestone. The prepared
migration 003 is the only schema change, and it is protective rather than a
deletion implementation.

## 5. Integration test intent (prepared for isolated PostgreSQL)

`backend/tests/integration/test_postgres_concurrency.py` includes tests that:

- apply 001/002/003 to the disposable schema;
- attempt deletion of an auth user that still owns expense/split/member/debt
  rows and assert a foreign-key violation with all financial rows intact;
- delete an auth user with no financial references and assert the personal
  profile is removed while unrelated financial rows are unaffected.

These tests require `BUDDY_BANK_TEST_DATABASE_URL` pointing to a loopback,
disposable test database. They do not create a production deletion endpoint.

## 6. Proposed transaction and recovery boundaries (not implemented)

After approval of a retained pseudonymous financial principal and retention
schedule, implement deletion as a durable, idempotent server workflow:

1. The client shows explicit destructive confirmation and requires a recent
   credential check. The server validates the access token and recent-auth
   time. The client never receives a service-role key.
2. In one database transaction, create/update a deletion request keyed by Auth
   ID, mark the identity inaccessible to application APIs, anonymize profile
   fields and remove personal relationships. Financial references and ledger
   rows are untouched. Commit before external Auth or Storage calls.
3. A server worker bans the Auth identity and revokes refresh sessions. Keep the
   request pending on failure. Once Auth is banned, the account cannot access
   app data while retries continue.
4. Delete user-owned avatar objects. Apply the approved ownership/retention
   rule to group photos and receipts; never delete shared receipt evidence just
   because its uploader requested deletion unless the approved rule requires it.
5. Delete the Auth identity only after anonymization, financial FK checks and
   durable recording of earlier steps. Redesign Auth-to-profile FK behavior so
   Auth deletion cannot cascade into a retained financial identity.
6. Retry transient Auth/Storage failures idempotently with backoff and reconcile
   pending requests. If Auth deletion already succeeded, continue storage
   cleanup without requiring the user's session. Do not restore profile data or
   login access during recovery.

The DB transaction cannot include Supabase Auth or Storage. A durable request
and inaccessible/banned state form the recovery boundary. The retained
identifier, legal basis, retention duration, and shared asset rules need
owner/privacy approval before a migration or endpoint is prepared. This is a
proposal only; the current app has no deletion UI or worker.
