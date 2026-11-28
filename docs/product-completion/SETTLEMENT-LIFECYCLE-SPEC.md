# Settlement lifecycle specification (Phase 10)

All records are **offline bookkeeping**. Buddy-Bank never moves money and never
claims a provider verified a transfer. Backend money is `Decimal`; stored money
is `NUMERIC(12,2)`; API amounts are decimal strings; frontend arithmetic is
exact integer cents.

## State machine

```
                    recipient dispute
                 ┌──────────────────────────────> disputed ─┐
borrower report  │                                          │ new report
            ┌────▼─────┐  recipient confirm  ┌──────────┐    │
            │ reported ├────────────────────>│ confirmed│    │
            └────┬─────┘  (effect once)      └────┬─────┘    │
                 │ borrower cancel                │ approved │
                 ▼                                ▼ correction│
             cancelled                       reversed <───────┘
                                                  ▲
legacy applied ───────────────────────────────────┘ (only via same approval model)
```

`applied_legacy` is a distinct compatibility value: the historical row's effect
was applied when created, but no recipient confirmation evidence exists. Its
`confirmed_by`, `occurred_on` and method are `NULL`/`unknown`.

## Effect table

| Transition | Actor | Balance effect | Debt effect | Activity |
| --- | --- | --- | --- | --- |
| report | borrower | none | none; reservation recorded for eligibility only | `payment_reported` |
| cancel | borrower | none | reservation released | `payment_cancelled` |
| dispute | lender | none | reservation released | `payment_disputed` |
| confirm | lender | borrower `+a`, lender `-a`; zero-sum asserted | `refresh_debt` | `payment_confirmed` |
| retired `POST /settlements` | any member | none — HTTP `410` | none | none |
| correction request | borrower or lender | none | none | `correction_requested` |
| correction approve | other party | exact inverse of original: borrower `-a`, lender `+a` | `refresh_debt` | `correction_approved` |
| correction reject | other party | none | none | `correction_rejected` |

Repeating report/cancel/dispute/confirm with a new state-changing outcome is a
`409`; repeating the same terminal transition with the same idempotency key
returns the stored record without a second mutation or event.

## Eligibility and conflicts

- Report amount: strict decimal string, exactly 2 decimals, `> 0`.
- `amount <= current canonical obligation(borrower → lender)`, computed after
  locks. Existing `reported` reservations for that pair reduce available room.
- Confirmation recomputes the obligation. If a new expense/refund/settlement
  reduced it below the reported amount, confirmation returns
  `409 payment_conflict` and does **not** truncate the real-world payment. The
  borrower or lender must cancel and create a new accurate report or reconcile
  manually.
- Overpayment, wrong borrower/lender, inactive membership, archived group and
  self-payment are rejected before any write.
- Legacy paid `debt` rows are history and never become settlement reports.

## Metadata

`payment_method`: `cash`, `venmo`, `zelle`, `bank_transfer`, `other`.
`note`: optional, <= 500 chars, no payment credentials.
`occurred_on`: optional `YYYY-MM-DD`; `NULL` means “date unknown”, never
“today”. Sorting uses `(occurred_on, created_at, id)` with null dates anchored
by record time and labelled in the UI.

## Reversal policy

Full reversal only. Either involved party requests with a non-empty reason; the
other approves. The original row remains unchanged except for a linked
`reversal_correction_id` marker. Cumulative approved reversals are at most one
per settlement. Corrections toward a pending report cancel instead of applying
an inverse. Group must be unarchived before approval.
