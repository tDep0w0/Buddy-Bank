# Authenticated E2E report

**Status: mostly BLOCKED.** Pre-reset verification found five additional Auth accounts whose ownership cannot be verified. Destructive work was stopped. Only read-only authenticated checks were performed.

Accounts are aliases A, B, C. No credentials, emails, tokens, or IDs are published.

| Check | Result |
| --- | --- |
| `.env.e2e.local` ignored and untracked | VERIFIED |
| A/B/C exist in target project | VERIFIED |
| A/B/C password sign-in | VERIFIED |
| Target project ref consistent | VERIFIED |
| Latest schema installed | BLOCKED |
| Reset completed | BLOCKED |

| Scenario | Accounts | Actual | Result | Blocker |
| --- | --- | --- | --- | --- |
| A — Authentication | A, B, C | Three sign-ins succeeded; 401 without token | PARTIAL / VERIFIED login only | In-app persistence, logout, switching not exercised |
| B — Friendship lifecycle | A, B, C | Not run | BLOCKED | Reset/schema |
| C — Group management | A, B, C | Not run | BLOCKED | Reset/schema |
| D — Basic expense | A, B, C | Not run | BLOCKED | Reset/schema |
| E — Multiple payers | A, B, C | Not run | BLOCKED | Reset/schema |
| F — Advanced splitting | A, B, C | Not run | BLOCKED | Reset/schema |
| G — Payment confirmation | A, B | Not run | BLOCKED | Reset/schema |
| H — Settlement correction | A, B | Not run | BLOCKED | Reset/schema |
| I — Refund after settlement | A, B | Not run | BLOCKED | Reset/schema |
| J — Direct expense | A, B, C | Not run | BLOCKED | Reset/schema |
| K — Receipt/AI | A, B | Not run | BLOCKED | Reset blocked; bucket public |
| L — Authorization/security | A, B, C | 401 without token verified | PARTIAL / BLOCKED | Needs seeded data and latest RLS/RPC |

Real mobile UX is not claimed: authenticated screens were not exercised in Simulator because the hosted schema makes them fail. No sensitive screenshots were captured. No synthetic financial fixtures were created.

Remaining blockers: owner verification of five additional Auth accounts and the public receipt object; authorized clean reset and latest schema; Storage policy correction and type regeneration; then rerun A–L.
