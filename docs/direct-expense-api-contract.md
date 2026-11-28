# Direct expense API contract

A direct expense is an ordinary group expense in a canonical two-person group.
There is no separate accounting implementation.

## Get or create the direct context

`POST /api/friends/{friend_id}/direct-context`

Requires an existing friendship. The backend locks the unordered pair and
returns:

```json
{
  "id": "44444444-4444-4444-8444-444444444444",
  "name": "Alice and Bob",
  "image_url": null,
  "created": true,
  "owner_id": "11111111-1111-4111-8111-111111111111"
}
```

`created` is `true` only when this call created the context. Repeated calls for
the same pair return the same group ID (`created: false`); the
`direct_group_pair_key` unique index enforces this at the database level.
Direct-group membership cannot be removed, deactivated, reassigned, or
converted to another pair because financial history must be preserved.

## Create the expense

Use the existing `POST /api/expenses/` flow documented in
`docs/expense-api-contract.md`, setting `group_id` to the returned direct
context. Existing splitting methods, multiple payers, receipt scanning,
itemized allocation, occurrence dates, and revision rules apply unchanged.

Read the context through:

- `GET /api/groups/{group_id}/debts` — directed outstanding edges.
- `GET /api/friends/{friend_id}/detail` — per-group debts and shared contexts.
- `GET /api/groups/{group_id}/settlements` and `/payment-reports` — history.

## Errors

| Status | Meaning |
|---|---|
| `200` | Existing context returned. |
| `201` | New context created. |
| `401` | Missing or invalid bearer token. |
| `403` | Actor is not friends with the requested user. |
| `404` | Friend not found. |
| `409` | Pair context exists but is inconsistent and needs review. |
| `422` | Invalid UUID/body. |

Direct contexts are never merged with other groups and outstanding amounts are
never netted across groups.
