# Phase 11.5 — UI/UX refinement report

**IMPLEMENTED:** one appearance provider and semantic palette; native-themed navigation and status bar; persistent appearance controls; redesigned Home; responsive expense and receipt list rows; improved group balance perspective; applied themed surfaces/text/inputs across auth, groups, friends, profile, expense create/edit, receipt review, Spending, invitations, debt, payment and activity routes. Forms and secondary routes retain their original workflows. No database, API, authorization, auth provider, financial rule or fixture changes.

| Owner observation | Change |
| --- | --- |
| Two Home titles, excessive top space and oversized Refresh Home action | Keep the native title, avoid duplicate vertical safe-area padding, use native pull-to-refresh and show retry only on errors. |
| Small disconnected balance cards, inconsistent buttons, dark headings | Full-width informational net and separate gross totals, aligned quick actions that stack, semantic headings, bounded groups/activities. |
| Expense date forced description into character wrapping | Move date and payer beneath the title; reserve the monetary column and stack it with narrow/large-type/large-amount layouts. No inferred purchase date. |
| Group members’ balances use the viewer’s perspective | Context-specific wording and exact cent rendering, independent of color. |

**TESTED:** palette contrast and preference restoration, exact currency, member perspective, compact dates and financial-row breakpoint logic, coalesced Home refresh and actor separation, and period/category projections using actual actor allocations and refund-adjusted group spending. Existing navigation resolver coverage remains; the Home tap and pull gestures still require device review. Geometry tests are not proof of on-device layout. See [visual checklist](VISUAL-QA-CHECKLIST.md).

| Check | Local result |
| --- | --- |
| `npm ci` | Passed; 46 dependency advisories reported (35 moderate, 11 high); no dependency changes in this phase |
| Frontend lint, typecheck and Vitest | Passed; 0 lint errors/warnings; 264 tests across 46 files |
| Expo dependency check and Doctor | Passed; 18/18 checks |
| iOS export | Passed; generated Hermes bundle and asset manifest outside version control |
| PostgreSQL regression (disposable DB) | 253 passed; 4 warnings |

**VERIFIED:** actual iPhone 16 Plus login render under System Light and Dark; real PNGs retained outside Git as `login-system-light.png` and `login-system-dark.png` in the private `buddy-bank-ui` directory. OCR identified the login heading and fields; backgrounds differed between modes. No equivalent baseline capture from this session; the comparison above is code changes against owner-reported observations, not authenticated visual evidence.

The 375 pt iPhone SE rendered the login heading behind the Expo Go first-launch overlay in both appearances; it does not count as a full narrow-width check. The 393 pt iPhone 16 was booted but did not yield usable login evidence. The additional devices and the retained 430 pt login captures do not satisfy the authenticated matrix.

The 430 pt iPhone 16 Plus also displayed **Profile** in an existing session when the app was reopened. The Appearance section, its three choices, the tab bar and logout were present; the background changed with the OS theme. The private captures `profile-after-os-light.png` and `profile-after-os-dark.png` show Profile only. The account alias, interactive controls and persistence on restart were not verified.

**BLOCKED / not verified:** this host reported Accessibility trusted, but Device Hub exposed no interactive Simulator window; simctl delivered launch and screenshot, not taps. No A/B/C walkthrough, other authenticated screen captures, real Dynamic Type/VoiceOver/keyboard or authenticated multiple-width acceptance, device appearance persistence walkthrough, or physical hardware verification. Some legacy controls still keep route-specific geometry, icon assets and sizing; full per-control accessibility and owner visual sign-off remain open.
