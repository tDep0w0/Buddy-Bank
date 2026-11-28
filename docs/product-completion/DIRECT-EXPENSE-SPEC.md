# Direct expense specification (Phase 10)

## Consent model

A direct expense is a two-person financial context. The explicit exception to
ordinary invitation-only group creation is: an **accepted friendship** permits
creation of one canonical direct context for that unordered pair. Friendship is
not consent to third-party membership, group ownership transfer, or arbitrary
ordinary-group operations. The backend derives both users from friendship rows
and verified identity; the client never supplies a member list for this path.

## Data model and invariants

Migration `015` adds `direct_pair_low` / `direct_pair_high` to `public.group`
and a unique index on the pair. For ordinary groups both are `NULL`. Direct
groups have `low < high` and exactly two active `user_group` rows.

A trigger enforces:

- no insert of a member outside the pair;
- no delete/deactivation that leaves fewer than two active members;
- no update that changes the pair or converts an ordinary group into a direct
  group with active financial history;
- no ordinary group RPC adding a third member.

Concurrent creation serializes on a pair advisory lock; unique-key violation
returns the existing context to the loser. Removing friendship does not delete
the context. Re-friendding reuses the same context and never creates a second
one.

## Accounting and lifecycle

Direct contexts reuse the existing group expense pipeline unchanged:

- multiple payer contributions, equal/custom/percentage/shares/quantity/itemized
  splits, receipts, refunds, group locks, revisions, idempotency and zero-sum
  balances are identical to ordinary groups;
- partial payments, recipient confirmation, disputes and reversals use the same
  settlement endpoints;
- creator is owner, other participant is admin; both may create and settle;
- archive blocks new mutations but preserves history; an unarchive workflow is
  required before a correction is approved;
- former friendship is irrelevant to an already-authorized settlement of an
  existing obligation.

## API

`POST /api/friends/{friend_id}/direct-context` returns the existing or newly
created context. Friend detail includes the context with shared groups. No
unrelated user can read or mutate the context; all financial endpoints validate
active membership from `user_group`.

## Tests

Coverage includes creation, concurrent duplicate creation, refusal without
friendship, two-member restriction, third-member RPC rejection, multiple payers,
itemized/refund flows, post-removal debt resolution, and archive/correction
interaction. Native/hosted/mobile checks remain separately blocked.
