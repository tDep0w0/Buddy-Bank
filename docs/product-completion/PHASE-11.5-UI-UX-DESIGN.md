# Phase 11.5 — Modern Minimal Fintech

The owner’s authenticated Simulator findings are the baseline observations, not screenshots captured by this work. Scope is frontend only: preserve APIs, actor boundaries, money math, draft protection and payment transitions.

| Route family | Inventory and findings | Priority |
| --- | --- | --- |
| Root and auth | Index/session recovery, login, signup, forgot/reset, callback/confirmation; mixed hardcoded dark palette, form chrome, startup flashes | Theme before redirect, system status bar, labeled and keyboard-safe inputs |
| Primary navigation | Home, Groups, Friends and Profile use independent headers and inconsistent icons | Semantic React Navigation theme, four consistent tabs |
| Home | Duplicate header, double safe area, disconnected money cards, hidden headings, permanent refresh footer | One header, full-width net plus gross values, pull-to-refresh, bounded actionable previews |
| Groups | Group search, archived list, create/settings, members and invitations; oversized rows and inconsistent selection styles | Compact rows, contextual status, accessible targets |
| Group detail | Expenses, Balances and Debts, filters/date/payer selectors, pagination; date competes with the title, other members shown in first person | Secondary metadata, responsive amount placement, accurate perspective, scroll-safe add action |
| Friends | List, add, requests and detail; shared contexts, direct expense, activity and payments | Shared list/card treatment and semantic labels, no cross-group settlement implication |
| Expenses | Create/edit, detail and receipt viewer; amount/date, split/payer inputs, draft guard | Shared contrast and interactive states; preserve advanced modes and money precision |
| Receipt review | Review, add/edit item, preview, adjustments and reconciliation | Theme all fields/actions; support expanding text without hiding discrepancies |
| Money actions | Spending, debt detail, reports, confirmations, refunds, corrections and activity | Semantic feedback and visible amounts; preserve sensitive confirmations and complete-data gating |
| Profile | Profile/detail/edit, sign out and appearance | Persistent System/Light/Dark, immediate navigation recoloring |

One palette source, native type, 4/8/12/16/20/24/32 spacing, 12–16 radius, and 44 pt action targets. Screen shells own only the insets not already handled by navigation. Semantic positive/negative/warning pair with wording or signs. Expense metadata wraps below the primary row; at narrow widths, enlarged text or large amounts the amount moves below the title. Prefer adapting existing components over adding duplicates. Simulator visual evidence is tracked separately from deterministic tests.
