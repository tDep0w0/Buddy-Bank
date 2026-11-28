# Friendship API contract

All friendship transitions go through the authenticated FastAPI backend. The
client never inserts, deletes, or updates `public.friend_request` or
`public.friend` directly; Supabase RLS grants those writes only to the backend
service role. Routes require a valid Supabase bearer token and derive the actor
from the verified token.

## Friend request lifecycle

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/friends/requests` | Send a request |
| `GET` | `/api/friends/requests/incoming` | Requests received by the actor |
| `GET` | `/api/friends/requests/outgoing` | Requests sent by the actor |
| `GET` | `/api/friends/requests/{id}` | One authorized request |
| `POST` | `/api/friends/requests/{id}/accept` | Receiver accepts |
| `POST` | `/api/friends/requests/{id}/decline` | Receiver declines |
| `POST` | `/api/friends/requests/{id}/cancel` | Sender cancels |
| `GET` | `/api/friends/badge` | `{ "count": n }` pending incoming count |
| `GET` | `/api/friends/status/{user_id}` | `{ friend, status }` |
| `DELETE` | `/api/friends/{friend_id}` | Remove friendship |

`POST /requests` body:

```json
{
  "receiver_id": "11111111-1111-4111-8111-111111111111",
  "idempotency_key": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
}
```

The key is client-generated and stable across retries. Only one pending request
is allowed for an unordered pair; a repeated key returns the original request.
Accepting uses an atomic lock on the canonical unordered pair, creates the
friend edge once, and marks any competing pending request `revoked`. Decline,
cancel, and remove are append-only status changes or explicit deletions of the
friend edge only; request history is retained.

`status` in `/status/{user_id}` is one of `friend`, `not_friend`,
`pending_outgoing`, `pending_incoming`. Search results use the same values so
the UI never shows a stale "Add friend" button for a pending request.

`GET /api/friends/{friend_id}/detail` requires an existing friendship and
returns the friend profile, directed amounts, informational net, shared groups,
and per-group debt edges. It never nets or settles debts across groups.

## Errors

| Status | Meaning |
|---|---|
| `200`/`204` | Success. |
| `401` | Missing or invalid bearer token. |
| `403` | Actor is not authorized for the transition or is not a friend. |
| `404` | User, request, or friend detail is unavailable. |
| `409` | Pair is already friends, another pending request exists, or the request is no longer in the required state. |
| `422` | Invalid UUID/body, self-request, extra field, or missing key. |
| `503` | Token verification temporarily unavailable. |

Refresh the badge, request lists, status, and friend list after any mutation so
counts and labels remain account-scoped and current.
