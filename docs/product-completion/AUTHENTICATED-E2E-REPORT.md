# Authenticated E2E report

**Current status: core hosted API scenarios VERIFIED; full authenticated mobile coverage incomplete.** The original blocked checkpoint is preserved below, followed by the executed hosted results.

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

## Hosted reset follow-up — actual API vs Simulator

All requests below used ordinary authenticated sessions. Simulator smoke verified the real Expo sign-in screen only; authenticated gestures, screens and device behaviors are **not verified** by the hosted API results.

| Scenario | Expected | Actual hosted API evidence | Mobile UI |
| --- | --- | --- | --- |
| A | Three working isolated identities | A/B/C sign-in with original identities and profile via PostgREST; missing token returns 401. Persistence, expiry, and switching not exercised in-app. | Sign-in screen rendered; authenticated flow pending |
| B | Friendship lifecycle and retained history | Send, duplicate-key replay, badge, cancel, decline, accept and remove. Friendship-only detail intentionally denies after removal; direct ledger stays visible to both members. | Not exercised |
| C | Group lifecycle and role isolation | Invite and accept, member edit denial, promote, admin edit, transfer both ways, archive and restore. Hosted decline/leave/removal not exercised. | Not exercised |
| D | $120 equal expense, zero-sum | +80/-40/-40 exactly; non-owner deletion rejected. | Not exercised |
| E | Multiple payers, zero-sum | +40/0/-40 exactly. | Not exercised |
| F | Advanced accounting | Hosted equal cent remainder (33.34/33.33/33.33), percentage (60/36/24) and weighted shares (60/30/30) verified. Each temporary expense was edited and deleted via the revision-checked API; balances returned to the original values. Itemized tax, tip, fees, discounts and full refund are not included in this hosted subset. | Not exercised |
| G | Confirmation gates and history | Pending has no effect; 15 confirmation reduces B's 40 to 25; replay unchanged, borrower denial; dispute and cancel tested on separate reports; retired route 410. | Not exercised |
| H | Append-only correction | Rejection and approval with requester authorization checks; exact restoration of +80/-40/-40 and retained activity. | Not exercised |
| I | Refund after settlement | A receives 40, reductions equally allocated. A -20/B +20; original 50 settlement remains confirmed. | Not exercised |
| J | Canonical direct ledger | Concurrent create returns one context; outsider rejected; activity remains visible after friendship removal. | Not exercised |
| K | Private receipt | Authenticated upload, owner draft, attachment without AI, other member signed download, public/outsider denied; TTL 300 seconds returned. Actual expiry wait and replacement not run. Real synthetic AI call returned 502; OpenRouter rejected the configured key (401 on its key endpoint). The temporary AI image was deleted. | Not exercised |
| L | Hosted permission boundaries | Uninvited and cross-group PostgREST rows hidden, retired RPC unavailable to ordinary actor, outsider group/receipt denied. Not a complete permission matrix. | Not exercised |

### Retained demonstration dataset

- **Demo · Shared trip** (A/B/C): one $120 expense, A +80/B −40/C −40. The $15 report is reversed following correction; the two $1 reports are terminal (one disputed, one cancelled), with no balance effect.
- **Demo · Multiple payers** (A/B/C): one $120 expense with 80/40 payer contributions, A +40/B 0/C −40. Temporary split exercises were deleted via the API; their immutable activity history remains.
- **Demo · Refund after settlement** (A/B): one $100 expense with one private synthetic image, one confirmed $50 report, one $40 refund to A; A −20/B +20.
- **Canonical A/B direct context**: one $8 expense, A +4/B −4. A/B friendship was removed; A/C friendship remains for the demo. Cancelled and declined request history remains. No pending demo payments are intended.

The included smoke script is an empty-environment fixture runner, not a hosted reset command. Do not rerun it against the retained demo; its recovery switches require the corresponding exact fixture stage.
