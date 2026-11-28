# Phase 9 report — product completion (local)

**Branch:** `feat/product-completion`. **Stop point:** Phase 9 only; no Phase 10 work.
**Remote state:** nothing pushed, no merge into `main`, no force-push/reset, no live Supabase
writes. `main` and `origin/main` remain at `101190b476733f10840dcc8a25dcbba58b2d373f`.

Statuses are deliberately separated: **IMPLEMENTED** means code and compiled UI exist;
**TESTED** means deterministic local unit/integration evidence exists; **VERIFIED** is
reserved for approved hosted/device evidence, which is not available; **BLOCKED** records
gates that cannot be claimed locally.

## Checkpoints

| Commit | Scope |
|---|---|
| `0b7166d` | Design approved before schema changes — `PHASE-09-DESIGN.md`. |
| `4e299e8` | 9A/search: exact top-level rules, authoritative payers, group search/filter/sort, advanced edit/delete revision protection (224 backend tests at that checkpoint). |
| `665e636` | C11: append-only, capped refund accounting and mobile refund history/form. |
| `a04ffeb` | D01–D06 service/API: strict versioned extraction, server-side reconciliation, exact receipt metadata persistence. |
| `fe91a2a` | D07–D12 and C07/C08 UI: structured review, adjustments, batch assignment, image preparation, scoped device drafts, item-level rules. |

## Feature status

| ID | Feature | Status | Evidence / boundary |
|---|---|---|---|
| C01 | Percentage split | **TESTED** | Integer basis points must total 10000; `test_exact_rules`; percentage UI and cent preview. |
| C02 | Shares split | **TESTED** | Positive integer weights, largest remainder and stable tie rule; `test_exact_rules`. |
| C03 | Multiple payers | **TESTED** | `$120` two-payer transition, single-payer backfill, zero-sum CRUD/refunds; `test_multiple_payer_partial_and_full_refunds`, migration `012`. |
| C04 | Expense search | **TESTED** | Case-insensitive escaped description/merchant query, paged contract and stale/unauthorized guard; `test_combined_search_secondary_payer_and_order`. |
| C05 | Expense filters | **TESTED** | Combined date/category/payer/participant query and clear-all UI; same integration test. |
| C06 | Expense sorting | **TESTED** | Stable `oldest`/`newest`/amount ordering with bounded offset; same integration test. |
| C07 | Expense drafts | **TESTED** | `expenseDraft.test.ts` verifies project/account/group/mode/expense isolation, compare-and-swap and replay intent; UI restore/discard compiled. No cross-device E2E. |
| C08 | Non-AI attachment | **IMPLEMENTED** | Separate attach-without-AI action, JPEG preparation, preview/replace/remove and authorized private upload; backend Storage ownership tests remain green. Device camera/gallery not exercised. |
| C11 | Refunds | **TESTED** | Creator-only, payer caps, proportional share reversal, replay/stale race, post-refund freeze, zero-sum after settlement and immutable SQL triggers; `test_refunds.py`. |
| D01 | Merchant recognition | **TESTED** | Optional extraction suggestion, editable in review, persisted in `ExpenseRead`; `test_receipt_reconciliation.py`, `receiptV1.test.ts`. |
| D02 | Receipt date recognition | **TESTED** | ISO `DATE` only when known/unambiguous; unknown/ambiguous stay null; explicit “Use receipt date” action. Strict schema tests reject malformed dates. |
| D03 | Structured extraction | **TESTED** | Strict bounded schema with unknown/warning fields; duplicate keys, malformed models, timeouts and 502/504 endpoint behavior covered by `test_receipt_v1.py` and `test_auth.py`. |
| D04 | Receipt adjustments | **TESTED** | Editable tax/tip/fee/discount/final total/subtotal; discount allocated before positive adjustments; `receiptV1.test.ts`. |
| D05 | Reconciliation | **TESTED** | `$45.00 + $3.15 + $9.00 = $57.15` → `[1905, 2540, 1270]` cents → `$25.40/$31.75` final shares; `$100.30`, quantity and persistence tests. |
| D06 | Mismatch warnings | **TESTED** | `$60.00` extracted against `$57.15` computed blocks by exactly `$2.85`; missing line totals and non-USD suggestions are rejected/corrected; no balancing item is created. |
| D07 | Select all per item | **IMPLEMENTED** | Participant selection and select-all in the item editor; unallocated/invalid lines block confirmation. UI only. |
| D08 | Batch assignment | **IMPLEMENTED** | Selected receipt lines can be reassigned together without touching unrelated lines; replacement warns before clearing exact amounts. UI only. |
| D09 | Image preparation | **IMPLEMENTED** | `expo-image-manipulator` rotates, caps width at 2048 and re-encodes JPEG at 0.85 before upload; type and 5 MiB checks retained. No physical-device verification. |
| D10 | Manual itemized | **IMPLEMENTED** | Retained from Phase 7; review/add item flow also works with no image and no AI. |
| D11 | Retry and cancel | **IMPLEMENTED** | Latest-request guard ignores cancelled/stale scans, retry reuses the prepared image and identical refund/create intents; local latest-request unit coverage exists, but no receipt-specific UI E2E. |
| D12 | Advanced item splitting | **TESTED** | Equal/exact/shares/quantity/percent per item; 3 drinks `$18.00` → `$12.00/$6.00`; `itemAllocation.test.ts` and `test_item_quantity_rule_splits_three_drinks_exactly`. |

No Phase 9 row is marked **VERIFIED**: there is no approved isolated Supabase project, no
real provider credential/test receipt, and no authenticated multi-user device run.

## Accounting invariants retained

- `payer_id` is only the legacy display alias; `expense_payer` rows are authoritative and
  must sum exactly to `amount`. Backfill writes one exact row per historical expense and
  changes no balances, debts, dates, identities or settlements.
- All money remains `NUMERIC(12,2)`/Decimal/decimal strings in the backend and checked
  integer cents in the frontend. Calculated rules may yield zero cents; manually entered
  exact shares remain positive.
- Item rules are proven by exact allocations and never applied twice. Itemized expenses
  reject a top-level rule and require item shares to aggregate to the canonical top-level
  shares.
- Edits reverse the old contribution and apply the new one inside the group lock; advanced
  writes require `If-Match`; create/refund replay keys are actor-scoped and body-bound.
- Refunds never rewrite history: recipients are original payers within their remaining
  contribution, participant reductions are proportional to remaining unreversed shares,
  prior settlements remain applied, and the original expense becomes immutable.
- Archived groups remain readable but reject receipt uploads, scans, expense writes and
  refunds. Unknown legacy creators and absent historical participants stay read-only.

## TESTED — local deterministic evidence

- Python **3.12.5**, disposable PostgreSQL **16**, from `backend`:
  `BUDDY_BANK_TEST_DATABASE_URL=postgresql+asyncpg://buddy_bank_ci:test_password@127.0.0.1:55437/buddy_bank_test_product venv/bin/python -m pytest -q -ra --tb=short`
  → **236 passed, 0 failed, 0 skipped, 4 warnings in 25.44s**. The warnings are the
  existing Starlette `BlockingPortal` alias, SQLAlchemy `users.created_at` attribute
  collision, and two Supabase storage client deprecations. Fresh/upgrade rehearsals,
  authorization, group lifecycle, settlement races, payer transitions, exact rules,
  receipt reconciliation, refund races and immutable SQL history are included.
- Node **22.23.5**, npm **10.9.9**, Expo **54**, RN **0.81.5**: a fresh `npm ci` installed
  1016 packages; `npm run typecheck` passed; `npm run lint` reported **0 errors and 7
  pre-existing warnings**; `npm test` reported **66 passed in 13 files**. `npm ci`
  reported **46 advisories (35 moderate, 11 high)**; no `npm audit fix --force` or other
  destructive dependency change was run.
- `npx expo install --check`: dependencies up to date. `npx expo-doctor`: **18/18 checks
  passed**. `npx expo export --platform ios` with dummy loopback configuration passed:
  **1377 modules**, Hermes bundle SHA-256
  `7a056b4476adece033183d97da4fa625d429e17c4cf30117478cd4093c1089d2`.
- Exact rendered fresh SQL (sanitized `000` → `001`–`007` → `009`–`013` → avatars, `008`
  reserved) SHA-256: `986c9e1e07973e8859454848e6caffa912b70d0b1ffc6f990efbcc5dd39c93cf`.
  `012` SHA-256 `eb11ebe54a01af5bacfcbaa9c89a0a25c1369e471ac23761ddbd6ad3ab0e945b`;
  `013` SHA-256 `65c6ec3df12e511a2dd1c9cd7b900d8c696a8d9c856754b9da844c7987077bbe`.
  Canonical client/server reconciliation helpers:
  `frontend/src/services/receiptV1.ts` SHA-256 `2264785451bf97eb93fdf348f814a5914be2f4471a2aa8b12707c5570d2517b8`;
  `backend/app/services/receipt_accounting.py` SHA-256 `6090cc092185724c1b8d2272b6cca04b356e984b706efb83ac31cc46081745e7`.

## BLOCKED — not claimed

- Approved isolated Supabase project, test operators/mailboxes, real Auth/Google/SMTP,
  Storage and PostgREST verification. The existing hosted project was not touched; the
  `$236.00` derived discrepancy and `$70.00` legacy paid debt were not altered.
- Approved OpenRouter credential and synthetic receipt: actual extraction quality,
  provider prompt robustness and real signed-URL behavior remain unverified.
- Authenticated mobile E2E: multi-user receipt review, account/group switching, real camera
  and gallery, physical iPhone and generated types from the migrated approved project.
- Simulator smoke in earlier phases is not repeated evidence for this phase's new UI.

## Handoff

Phase 9 implementation and local validation are complete. The next permitted work is only
after explicit approval: hosted rehearsal and the separate Phase 10 scope. No Phase 10
code, migration or documentation was added in this phase.
