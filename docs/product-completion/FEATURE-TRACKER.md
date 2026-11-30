# Feature tracker

Final Phase 11 avatar resolution and Create Group selection: **TESTED**; interactive sign-off is tracked in the [final report](PHASE-11-FINAL-REPORT.md).

Status applies to the full acceptance criteria, not just a subtask. Reciprocal dependencies indicate coordinated integration (e.g. callback and session boundaries); local tests may land independently. `—` means no prerequisite feature or no test evidence yet.

Allowed statuses: NOT STARTED, IN PROGRESS, IMPLEMENTED, TESTED, VERIFIED, BLOCKED, DEFERRED WITH APPROVAL.

## Phase 11.5

| Feature | Status | Acceptance & evidence |
| --- | --- | --- |
| Semantic Light/Dark/System, persistence and navigation | TESTED | Palette and storage tests; actual Login and Profile renders in both OS appearances; native override persistence walkthrough still open. |
| Home, responsive expense/receipt rows, balances and Spending | TESTED | Pure presentation/projection/refresh regressions; no authenticated Simulator acceptance. |
| Authenticated visual and accessibility review | BLOCKED | See [Simulator checklist](VISUAL-QA-CHECKLIST.md); no per-screen acceptance or VoiceOver claim. |

## Phase 7

| ID | Feature | Dependencies | Status | Acceptance & tests | Evidence |
| --- | --- | --- | --- | --- | --- |
| A01 | Expense edit | A05 A08 A10 A11 | TESTED | Owner/manual/itemized/settled/concurrent PUT and hydrated cancel; old contribution reversed exactly | PostgreSQL edit races, exact item shares, receipt retention/removal and post-settlement invariants; mobile write flow not verified |
| A02 | Group edit | T01 | TESTED | Owner/Admin name/photo settings and invitation controls | PostgreSQL permission tests and UI predicates; authenticated device acceptance blocked |
| A03 | Friend balances | Current debt projection; F02 extends it | TESTED | Across shared groups actual gross directed debt, no fabricated net settlement | PostgreSQL excludes paid, non-friend and non-shared group debt; cent-exact DTO |
| A04 | Remove receipt sample fallback | A08 | IMPLEMENTED | Retry, choose another image, manual and manual-item paths; no sample save | Removed sample route; tests cover draft logic, not interactive fallback |
| A05 | Owner actions | T01 | TESTED | Owner-only UI and API; unknown creator immutable | Ownership predicate and non-owner/legacy route regression; hosted RLS rollout pending |
| A06 | Group search | — | TESTED | Case-insensitive partial/empty/no-match, null relations and stale requests | Mocked PostgREST builder and latest-request tests; live UI not verified |
| A07 | Occurrence date | T01 D02 | TESTED | Nullable calendar date, sorting, filter and explicit receipt suggestion | Round trip, upgrade and date parser tests; real scan/device acceptance blocked |
| A08 | Receipt draft isolation | I10 | TESTED | Route/account/group/mode/expense separation; cancel/commit cleanup and stale scan events | Store and signing authorization tests; no real account-switch E2E |
| A09 | Auth redirects and Google OAuth | I10 | TESTED | Runtime-specific callback, PKCE, cancellation, reset and actual provider verification | Mocked callbacks and unauthenticated simulator smoke; provider E2E blocked on the approved isolated project |
| A10 | Form preservation | A08 A07 | TESTED | Refocus keeps entered money, dates, draft and selections, with explicit membership handling | Hydration, refocus and draft-scope regressions pass; authenticated mobile journey blocked |
| A11 | Expense idempotency | T01 | TESTED | Same-key replay, payload conflict, parallel retry/rollback and stale update check | Migration 009 PostgreSQL replay and rollback; in-memory client recovery; bounded POST deadline |
| A12 | Username uniqueness | T01 | TESTED | Database uniqueness, concurrent bootstrap, explicit conflict and length checks | Hosted unique index confirmed read-only; PostgreSQL competing claims, existing edit, generated collision and length cases |

## Phase 8

| ID | Feature | Dependencies | Status | Acceptance & tests | Evidence |
| --- | --- | --- | --- | --- | --- |
| B01 | Ownership and permissions | T01 | TESTED | One new owner; legacy ownership unresolved | Active-owner FK, matrix and old group RPC denial on PostgreSQL |
| B02 | Member screen | B01 F02 | TESTED | Show role, state and balance; scope data to active membership | Management API and permissions tested; authenticated screen blocked |
| B03 | Add members | B01 B10 | TESTED | Eligible invitees only; recipient accepts instead of direct enrollment | PostgreSQL role and duplicate protections |
| B04 | Leave | B01 F01 F07 | TESTED | Prevent owner/obligated departure; preserve historical membership | Settlement-dependent leave, blocked historical reversals and rejoin tested |
| B05 | Remove member | B01 B04 | TESTED | Prevent unauthorized, owner or obligated removal | Role checks and financial race tested |
| B06 | Archive/restore | B01 B04 | TESTED | Preserve reads, block writes and check each obligation | Lock race, ledger history, replay, and receipt INSERT guard tested |
| B07 | Transfer ownership | B01 | TESTED | Atomic transfer to active member under common lock | Concurrent transfer and one-active-owner invariant tested |
| B09 | Active/archived views | B06 | IMPLEMENTED | Filter without losing eligible history | Archived history API and UI permission predicates tested; authenticated tabs not exercised |
| B10 | Invitations | B01 | TESTED | Preserve statuses and scoped inbox/outgoing visibility | Concurrent duplicate and accept/cancel, decline/reinvite and revocation tested |

## Phase 9

Statuses apply to the full acceptance criteria, not just code presence. `TESTED` means deterministic local unit/PostgreSQL evidence; `IMPLEMENTED` means compiled code/UI without a dedicated device E2E. No Phase 9 acceptance is `VERIFIED` without an approved hosted/device run.

| ID | Feature | Dependencies | Status | Acceptance & tests | Evidence |
| --- | --- | --- | --- | --- | --- |
| C01 | Percentage split | A01 | TESTED | $120 50/30/20, exact 100%, exact remainder | Basis-point schema, `test_exact_rules`, UI mode; no device E2E |
| C02 | Shares split | A01 | TESTED | $120 2:1:1, positive weights and exact remainder | `test_exact_rules`, stable lexical tie rule; no device E2E |
| C03 | Multiple payers | A01 B01 T01 | TESTED | $120 example and migrated single contribution, edit/delete zero sum | Migration 012, `test_multiple_payer_partial_and_full_refunds` |
| C04 | Expense search | A07 T10 D01 | TESTED | Description/merchant, stale guard and paged query | `test_combined_search_secondary_payer_and_order`, secure `/api/expenses/search` |
| C05 | Expense filters | A07 C03 T10 | TESTED | Combined date/category/payer/participant and clear all | Same combined integration test; form filter controls compiled |
| C06 | Expense sorting | A07 T10 | TESTED | Stable asc/desc for dates and amounts, tie test | Same combined integration test with bounded offset |
| C07 | Expense drafts | A08 A10 I10 | TESTED | Restore/discard scoped form, no cross-session data | `expenseDraft.test.ts`; project/account/group/mode/expense isolation, no hosted switch test |
| C08 | Non-AI attachment | A08 T08 | IMPLEMENTED | Preview/replace/remove under private authorization | Separate attach action, image preparation and backend Storage ownership tests; camera/gallery not exercised |
| C11 | Refunds | C03 F01 T12 | TESTED | Full/partial/refund after payment, overshoot/concurrent cap and history | `test_refunds.py`, migration 013, immutable triggers and settlement race |
| D01 | Merchant recognition | D03 | TESTED | Optional structured merchant and editable suggestion | `receiptV1.test.ts`, `test_receipt_reconciliation.py` |
| D02 | Receipt date recognition | D03 | TESTED | Optional ISO date and editable suggestion, no invented data | Strict extraction schema and user-only date acceptance |
| D03 | Structured extraction | T08 | TESTED | Strict schema for metadata/items/adjustments; reject unmappable model responses | `test_receipt_v1.py`, versioned endpoint 502/504/422 tests |
| D04 | Receipt adjustments | D03 C02 | TESTED | Tax/tip/fee/discount cent allocation, nonnegative payables | `receiptV1.test.ts`, editable review controls |
| D05 | Reconciliation | D04 | TESTED | $45 + $3.15 + $9 = $57.15 and exact allocations | $57.15, $100.30 and quantity integration tests |
| D06 | Mismatch warnings | D05 | TESTED | Missing/inconsistent totals require correction, no fake balancing item | $2.85 mismatch blocked, missing lines and non-USD rejected |
| D07 | Select all per item | A08 | IMPLEMENTED | Toggle valid participants and reject unallocated lines | Item editor and validation; no UI E2E |
| D08 | Batch assignment | D07 | IMPLEMENTED | Assign selected lines without changing unrelated lines | Batch review control; no UI E2E |
| D09 | Image preparation | T08 | IMPLEMENTED | Size/type/preview/crop/rotation as platform supports | `receiptImage.ts`, Expo export and dependency check; no physical camera test |
| D10 | Manual itemized | A04 A08 | IMPLEMENTED | Create/edit/delete/allocate without AI or image | Shared receipt editor from Phase 7; mobile acceptance pending |
| D11 | Retry and cancel | A08 T05 | IMPLEMENTED | Cancellation/timeout/retry, prior draft survives, ignore stale results | Latest-request guard, retry intents and local latest-request test; no receipt UI E2E |
| D12 | Advanced item splitting | C02 D05 | TESTED | 3 drinks $18 → $12/$6, exact per-item allocations | `itemAllocation.test.ts`, item quantity integration test |

## Phase 10

| ID | Feature | Dependencies | Status | Acceptance & tests | Evidence |
| --- | --- | --- | --- | --- | --- |
| E01 | Outgoing requests | T06 | TESTED | Separate outgoing/incoming and correct states | `test_friendship_lifecycle`, `friend.test.ts`; API contract |
| E02 | Cancel request | E01 T06 | TESTED | Sender only; concurrent accept/cancel atomic | `test_friendship_lifecycle`, advisory pair lock; no hosted E2E |
| E03 | Remove friendship | T06 | TESTED | Scoped removal preserves shared financial history | `test_friendship_lifecycle`; migration rehearsal |
| E04 | Friend detail | E05 E06 F08 | IMPLEMENTED | Authorized summary, avatar, debts, shared groups, activity | `friendDetail.tsx`; static checks only, no device run |
| E05 | Shared groups | B04 B09 | TESTED | Scope to shared membership, include eligible archive/history | `test_friend_balances`, `finance.test.ts` |
| E06 | Group-specific balances | A03 F02 | TESTED | Gross debts by group, no implied cross-group settlement | `test_settlement_lifecycle`, `test_friend_financial_summary` |
| E07 | Direct expenses | B01 E03 T12 | TESTED | One canonical pair, reuse expense authorization and accounting | `test_direct_context_requires_friendship_is_canonical_and_two_person`, `friend.test.ts` |
| E09 | Request badge | E01 H03 | TESTED | Accurate pending total after mutations/refresh | `friendBadgeStore`, `friend.test.ts`; account-scoped |
| F01 | Partial settlement | T01 A11 | TESTED | $100 − $40 = $60, no overpay, stale or invalid actor | `test_settlement_lifecycle`, `paymentForm.test.ts` |
| F02 | Group debt graph | B01 | TESTED | Authorized scoped relationships and personal view | `test_settlement_lifecycle`, `debt.test.ts` |
| F03 | Global summary | F02 E07 | TESTED | Gross owed/receivable + net, no double-counts across all pages | `test_settlement_lifecycle`, `finance.test.ts` |
| F04 | Payment method and notes | F01 | TESTED | Optional validated metadata, no actual transfers | `paymentForm.test.ts`, `paymentWorkflow.test.ts` |
| F05 | Payment date | F01 | TESTED | Calendar date distinct from created time, legacy NULL | `paymentForm.test.ts`, `test_settlement_lifecycle` |
| F06 | Settlement reversal | F01 F07 T12 | TESTED | Linked corrections, cannot reverse twice or beyond original | `test_settlement_lifecycle`, `paymentWorkflow.test.ts` |
| F07 | Recipient confirmation | F01 | TESTED | Reported/confirmed/disputed with single application, legacy unknown | `test_settlement_lifecycle`, migration rehearsal |
| F08 | Financial timeline | A01 C11 F06 | TESTED | Authorized append-only activity with delete/update/refund/settlement snapshots | `test_group_debts_and_activity_scoping`, `finance.test.ts` |

## Phase 11

| ID | Feature | Dependencies | Status | Acceptance & tests | Evidence |
| --- | --- | --- | --- | --- | --- |
| G01 | Home | F03 F08 H03 | TESTED | Real authorized totals/groups/activity, no placeholders | `home.test.ts`; Home screen static only, no hosted/device run |
| G02 | Global Add Expense | G01 E07 | TESTED | Eligible context selection and valid navigation | `eligibleContexts.test.ts`; exact `/otherTab/addExpense` params |
| G03 | Recent activity | F08 | TESTED | Authorized details links, deleted/archived handling | `activityNavigation.test.ts`; Home renders links |
| G04 | Group balance cards | F02 | TESTED | Exact owed/receivable/settled with text labels | `groupBalanceCards.test.ts`; gross per-group, zero → Settled up |
| G05 | Group activity ordering | F08 B09 | TESTED | Recent activity, stable ties and new/archived behavior | `groupActivityOrder.test.ts`; `created_at DESC, id DESC` |
| G06 | Spending summaries | A07 C03 C11 F01 | TESTED | Allocated/paid/group/refund totals separate from transfers | `spending.test.ts`; incomplete → `null`/unavailable, no global paid/refund aggregate claimed |
| H01 | Skeletons | H12 | TESTED | Suitable list/dashboard loading states | `viewState.test.ts`, `Skeleton.tsx` |
| H02 | Background refresh | H03 | TESTED | Existing content remains visible | `viewState.test.ts`, `StateView.tsx` keeps loaded rows on refresh error |
| H03 | Sync/invalidation | I10 | TESTED | All related views refresh across mutations and accounts | `sync.test.ts`, `useSyncInvalidation.ts`; hosted multi-account BLOCKED |
| H04 | Error and retry | T04 | TESTED | Distinct actionable failures, no sensitive details | `errorMap.test.ts`; Home/Spending retry states |
| H05 | Empty states | H12 | TESTED | Clear empty results and contextual actions | `strings.test.ts`, `StateView.tsx` |
| H06 | Toasts | H12 | TESTED | Non-blocking success feedback | `toast.test.ts`, `ToastHost.tsx` |
| H07 | Confirmations | H12 | TESTED | Destructive/financial consequence messaging | `confirmation.test.ts`, `ConfirmDialog.tsx` |
| H08 | Unsaved changes | A10 I04 | TESTED | Guard expense/receipt/group/profile navigation | `dirty.test.ts`, `useUnsavedGuard.ts`; existing addExpense guard retained |
| H09 | Keyboard handling | H12 | TESTED | Numeric/text/search and actions accessible | `keyboard.test.ts`; existing decimal-pad/maxLength inputs |
| H10 | Safe areas/layout | H12 | TESTED | Small/large/notched screens and text scaling | `layout.test.ts`, `Screen.tsx`; real device BLOCKED |
| H11 | Haptics | H12 | TESTED | Optional and unobtrusive on meaningful actions | `haptics.test.ts`, `useHaptic.ts`; real hardware BLOCKED |
| H12 | Design consistency | — | TESTED | Shared Buddy-Bank tokens and components | `theme.test.ts`, `theme/tokens.ts`, `components/common/` |
| H13 | Motion | H12 | TESTED | Feedback/transitions with reduced motion | `motion.test.ts`, `useReducedMotion.ts`; real setting BLOCKED |
| H14 | Theme | H12 I07 | TESTED | System/manual settings, light/dark contrast | `theme.test.ts`, `themeContext.tsx`; Settings I07 still NOT STARTED |
| H15 | English UI | H12 | TESTED | Consistent reusable labels/messages | `strings.test.ts`; `$0.00` snapshot |
| H16 | Image performance | C08 T07 | TESTED | Receipt privacy, safe thumbnail/cache lifecycle | `imageCache.test.ts`; real camera/gallery BLOCKED |
| H17 | Accessibility | H10 H14 | TESTED | VoiceOver labels, state/focus/contrast and hit sizes | `a11y.test.ts`, `AccessiblePressable.tsx`; real VoiceOver BLOCKED |
| H18 | Offline awareness | T05 H03 | TESTED | Unsaved data survives errors, no unsafe replay or fake success | `offline.test.ts`; hosted error injection BLOCKED |

## Phase 12

| ID | Feature | Dependencies | Status | Acceptance & tests | Evidence |
| --- | --- | --- | --- | --- | --- |
| I01 | Resend verification | A09 I10 | NOT STARTED | Cooldown and clear provider response | — |
| I02 | Verification status | I10 | NOT STARTED | Actual auth email confirmation data | — |
| I03 | Username availability | A12 | NOT STARTED | Debounced formatting and advisory check; DB authoritative | — |
| I04 | Cancel profile edit | H08 | NOT STARTED | Restore persisted fields; warn when dirty | — |
| I05 | Change email | A09 I10 | NOT STARTED | Pending until confirmed and handle session change | — |
| I06 | Safe account deletion | T01 | BLOCKED | Approved retention/FK lifecycle design, retry and history tests before enablement | Owner retention/deletion approval required |
| I07 | Settings | I10 | NOT STARTED | Working settings and account actions only | — |
| I08 | Default currency | I07 | NOT STARTED | No relabeling or cross-currency aggregation | — |
| I09 | Data export | I10 F08 | NOT STARTED | Authorized JSON/CSV, redact unnecessary third-party data | — |
| I10 | Central session guard | A09 | NOT STARTED | Loading/deep links/expiry/logout/switch/cache isolation and server auth | — |

## Phase 13

| ID | Feature | Dependencies | Status | Acceptance & tests | Evidence |
| --- | --- | --- | --- | --- | --- |
| T01 | Database readiness | — | IN PROGRESS | Read-only evidence, fresh+upgrade rehearsals, grants/storage/types and recovery | Hosted catalog in audit; baseline SQL fixtures only |
| T02 | Historical reconciliation | T01 | IN PROGRESS | Exact before/after disposable check; preserve historical records, approval runbook | $236 discrepancy and $70 legacy entry independently confirmed |
| T03 | Multi-user E2E | A09 B10 C11 F07 | BLOCKED | 2–3 approved disposable accounts with full lifecycle and actual device evidence | Approved disposable Supabase environment/accounts not provisioned |
| T04 | API and auth consistency | I10 | NOT STARTED | Standard contracts/errors/headers/session recovery | — |
| T05 | Timeouts | A11 T04 | NOT STARTED | Cancel/deadline/recover safely without unsafe write replay | — |
| T06 | Friend request concurrency | T01 | NOT STARTED | Atomic reciprocal/duplicate/cancel/accept/decline operations | — |
| T07 | Storage lifecycle | C08 T08 | NOT STARTED | Retention and referenced-object safety; no live bulk cleanup | — |
| T08 | File validation | T01 | NOT STARTED | Type/bytes/size checks for avatar/group/receipt paths | — |
| T09 | Async backend performance | T04 | NOT STARTED | Avoid blocking I/O in async routes; preserve failure isolation | — |
| T10 | Pagination | T04 | NOT STARTED | Stable pagination across five collections; total projections independent | — |
| T11 | Frontend regression | A01 A08 F01 | IN PROGRESS | Form, split, receipt, auth, errors, permissions and retries | Added scoping, ownership, hydration, search and request contract coverage |
| T12 | Concurrent finance | A11 B04 C11 F06 | IN PROGRESS | Parallel mutations preserve accounting, locks and state | Creation replay and stale owner edits tested; remaining mutation types pending |
| T13 | Dependency security | — | NOT STARTED | Advisory review and compatible fixes without forced SDK upgrade | — |
| T14 | Documentation | T01 T03 | NOT STARTED | Accurate architecture/setup/migration/tests/LAN/callback instructions | — |
| T15 | Resettable demo | T01 | NOT STARTED | Disposable-only seeded users/receipts/finance, gated reset | — |
| T16 | Multi-device sync | T03 H03 | NOT STARTED | Verified supported refresh across lifecycle/financial changes | — |

## Runtime hardening delta (2026-11-28)

| Item | Status | Evidence |
| --- | --- | --- |
| LAN API URL helper | IMPLEMENTED | `scripts/update-dev-api-url.sh` resolves the active interface address |
| Actionable network error + sanitized diagnostics | IMPLEMENTED / TESTED | `apiClient.ts` and `apiClient.test.ts`; 7/7 targeted tests passed |
| `/v1/models` source classification | VERIFIED | Unrelated client probe; no Buddy-Bank caller or route |
| Clean development reset | BLOCKED | 5 unverifiable additional Auth accounts; reset not performed |
| Latest hosted schema | BLOCKED | Old 9-table schema; additive migration unsafe |
| Three-account E2E A–L | BLOCKED | Only sign-in and 401 checks verified |

### Hosted development update

Development rebuild and generated types: **VERIFIED**. Hosted smoke covers core group, friendship, settlement, correction, refund, direct context, and private receipt paths; coverage limits and the retained demonstration dataset are in [the E2E report](AUTHENTICATED-E2E-REPORT.md). Authenticated mobile test matrix remains open.
