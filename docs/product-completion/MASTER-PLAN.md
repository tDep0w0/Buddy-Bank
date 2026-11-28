# Product completion master plan

Base: `101190b476733f10840dcc8a25dcbba58b2d373f`. Work lands in validated commits on `feat/product-completion`. No push, merge, shared database writes, provider configuration changes, or release without authorization.

| Phase | Checkpoint and dependency order |
| --- | --- |
| 7 | Remove unsafe receipt fallback, fix search and form state; isolate and review drafts; make attachment and owner checks explicit; rehearse expense dates, idempotency and revisions before connecting edit/create workflows. Audit group RPC and auth callback configuration independently. |
| 8 | Add ownership, invitations and lifecycle under the existing financial lock protocol; validate departure/removal before exposing actions. Legacy owner reconciliation is separate. |
| 9 | Establish exact split algorithms and explicit payer contributions first. Add structured receipts, attachments, search/filter and refunds against the canonical contribution model. |
| 10 | Build friend lifecycle and direct groups on membership authorization. Extend settlement state and append-only activity atomically, then expose summaries and history. |
| 11 | Build real Home and spending views on complete authorized projections. Standardize UI states, refresh, theming and accessibility; inspect on device. |
| 12 | Centralize session boundaries, then wire account actions, preferences and export. Design deletion separately; do not enable irreversible actions without approval. |
| 13 | Rehearse upgrades/fresh deployment, review storage and dependency risk, and exercise approved disposable multi-user environments on simulator and real hardware. |

[Tracker](FEATURE-TRACKER.md) is authoritative for status. A test pass does not verify usability or hosted rollout. Each completed checkpoint needs a diff review, tests, report and local commit. Phase exit criteria require each unfinished item to be explicitly accounted for with evidence; no blanket completion claims.
