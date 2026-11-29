import { describe, expect, it } from "vitest";
import { spendingByPeriod } from "./spendingByPeriod";

const split = (user_id: string, amount: string) => ({ id: user_id, expense_id: "expense", receipt_item_id: null, user_id, amount, created_at: "2026-11-02T00:00:00Z" });
const row = {
  id: "expense", group_id: "group", category: "fd" as const, amount: "120.00",
  occurred_on: "2026-10-31", created_at: "2026-11-02T00:00:00Z",
  payer_id: "A", payers: [{ user_id: "A", amount: "80.00" }, { user_id: "B", amount: "40.00" }],
  splits: [split("A", "60.00"), split("B", "40.00"), split("C", "20.00")], refunded_amount: "20.00",
};

describe("Spending projection", () => {
  it("uses each actor’s own gross split/contribution and carries refunds into the group category", () => {
    expect(spendingByPeriod([row], "A", true, "2026-10")).toMatchObject({
      allocatedCents: 6000, paidCents: 8000, refundedCents: 2000, groupSpendCents: 12000,
      categories: [{ category: "fd", cents: 10000 }],
    });
    expect(spendingByPeriod([row], "C", true)).toMatchObject({ allocatedCents: 2000, paidCents: 0 });
  });
  it("uses recorded month only when purchase date is absent", () => {
    expect(spendingByPeriod([row], "A", true, "2026-11")?.categories).toEqual([]);
    expect(spendingByPeriod([{ ...row, occurred_on: null }], "A", true, "2026-11")?.categories).toHaveLength(1);
  });
  it("does not expose partial totals or category rows", () => {
    expect(spendingByPeriod([row], "A", false)).toBeNull();
  });
});
