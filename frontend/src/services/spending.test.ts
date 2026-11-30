import { describe, expect, it } from "vitest";
import { spendingSummary, type SpendingExpense, type SpendingInput } from "./spending";

const expense = (overrides: Partial<SpendingExpense> = {}): SpendingExpense => ({
  id: "expense-1",
  group_id: "group-1",
  amount: "20.00",
  payer_id: "actor-1",
  ...overrides,
});

const input = (overrides: Partial<SpendingInput> = {}): SpendingInput => ({
  complete: true,
  actorId: "actor-1",
  memberships: [{ group_id: "group-1", expense: "5.00" }],
  expenses: [expense()],
  refunds: [],
  ...overrides,
});

describe("spendingSummary", () => {
  it("hides every total when the projection is incomplete", () => {
    expect(spendingSummary(input({ complete: false }))).toBeNull();
    expect(
      spendingSummary({
        complete: false,
        memberships: [{ group_id: "group-1", expense: "not money" }],
      }),
    ).toBeNull();
  });

  it("computes allocated, paid, group and refund cents exactly", () => {
    const result = spendingSummary(
      input({
        memberships: [
          { group_id: "group-1", expense: "0.01" },
          { group_id: "group-2", expense: "0.02" },
        ],
        expenses: [
          expense({ id: "expense-1", group_id: "group-1", amount: "20.00", payer_id: "actor-1" }),
          expense({ id: "expense-2", group_id: "group-2", amount: "10.01", payer_id: "someone-else" }),
        ],
        refunds: [
          { id: "refund-1", group_id: "group-1", amount: "3.03", expense_id: "expense-1" },
        ],
      }),
    );

    expect(result).toMatchObject({
      allocatedCents: 3,
      paidCents: 2000,
      refundedCents: 303,
      groupCents: 3001,
    });
    expect(result?.allocatedLabel).toBe("$0.03");
    expect(result?.paidLabel).toBe("$20.00");
    expect(result?.refundedLabel).toBe("$3.03");
    expect(result?.groupLabel).toBe("$30.01");
  });

  it("keeps a per-group breakdown without cross-group netting", () => {
    const result = spendingSummary(
      input({
        memberships: [
          { group_id: "group-1", expense: "1.00" },
          { group_id: "group-2", expense: "2.00" },
        ],
        expenses: [
          expense({ id: "expense-1", group_id: "group-1", amount: "4.00" }),
          expense({ id: "expense-2", group_id: "group-2", amount: "5.00", payer_id: "actor-1" }),
        ],
        refunds: [{ id: "refund-1", group_id: "group-2", amount: "0.50" }],
      }),
    );

    expect(result?.byGroup).toEqual([
      {
        groupId: "group-1",
        allocatedCents: 100,
        paidCents: 400,
        refundedCents: 0,
        groupCents: 400,
      },
      {
        groupId: "group-2",
        allocatedCents: 200,
        paidCents: 500,
        refundedCents: 50,
        groupCents: 500,
      },
    ]);
  });

  it("never counts transfers or settlement rows as spending", () => {
    const result = spendingSummary(
      input({
        memberships: [{ group_id: "group-1", expense: "1.00" }],
        expenses: [
          expense({ id: "expense-1", amount: "20.00" }),
          expense({ id: "transfer-1", amount: "900.00", kind: "transfer", payer_id: "actor-1" }),
          expense({ id: "settlement-1", amount: "800.00", event_type: "payment_confirmed", payer_id: "actor-1" }),
          expense({ id: "legacy-1", amount: "700.00", type: "applied_legacy", payer_id: "actor-1" }),
        ],
        refunds: [
          { id: "refund-transfer", amount: "100.00", expense_id: "transfer-1" },
          { id: "refund-real", amount: "1.00", expense_id: "expense-1", group_id: "group-1" },
        ],
      }),
    );

    expect(result).toMatchObject({
      allocatedCents: 100,
      paidCents: 2000,
      groupCents: 2000,
      refundedCents: 100,
    });
  });

  it("uses expense refund amounts only when no complete refund page set is supplied", () => {
    const result = spendingSummary(
      input({
        refunds: undefined,
        expenses: [
          expense({ id: "expense-1", amount: "10.00", refunded_amount: "2.50" }),
          expense({ id: "transfer-1", amount: "90.00", kind: "transfer", refunded_amount: "9.00" }),
        ],
      }),
    );

    expect(result?.refundedCents).toBe(250);
    expect(result?.groupCents).toBe(1000);
  });

  it("falls back to expense amounts for allocated shares when no memberships exist", () => {
    const result = spendingSummary(
      input({
        memberships: undefined,
        expenses: [
          expense({ id: "expense-1", group_id: "group-1", amount: "1.01", allocated: "0.50" }),
          expense({ id: "expense-2", group_id: "group-2", amount: "2.02" }),
        ],
      }),
    );

    expect(result?.allocatedCents).toBe(252);
    expect(result?.groupCents).toBe(303);
  });

  it("rejects malformed decimals with an error rather than coercing to zero", () => {
    expect(() => spendingSummary(input({ memberships: [{ group_id: "g", expense: "1.234" }] }))).toThrow();
    expect(() => spendingSummary(input({ expenses: [expense({ amount: "oops" })] }))).toThrow();
    expect(() =>
      spendingSummary(input({ refunds: [{ id: "r", amount: "bad", group_id: "g" }] })),
    ).toThrow();
  });

  it("accepts payer and nested refund rows from expense-detail projections", () => {
    const result = spendingSummary({
      complete: true,
      expenses: [
        {
          id: "expense-1",
          groupId: "group-1",
          createdAt: "2026-11-27T12:00:00Z",
          amount: "18.00",
          payers: [{ userId: "actor-1", amount: "18.00" }],
          refunds: [{ amount: "2.00" }],
        },
      ],
    });

    expect(result).toMatchObject({
      allocatedCents: 1800,
      paidCents: 1800,
      refundedCents: 200,
      groupSpendCents: 1800,
      groupSpendLabel: "$18.00",
    });
  });

  it("returns zero totals for a complete empty projection", () => {
    const result = spendingSummary({
      complete: true,
      actorId: "actor-1",
      memberships: [],
      expenses: [],
      refunds: [],
    });

    expect(result).toMatchObject({
      allocatedCents: 0,
      paidCents: 0,
      refundedCents: 0,
      groupCents: 0,
      byGroup: [],
      groupLabel: "$0.00",
    });
  });
});
