import { expect, it } from "vitest";
import { canManageExpense, historicalParticipantsActive, hydrateExpense, isValidReviewItem, itemAllocations, refreshParticipants } from "./expenseFormState";
import { allocationFor } from "./itemAllocation";
import { defaultTotals, reconcile, totalsToSummary } from "./receiptV1";
import type { ExpenseReadDto } from "../types/expenseApi";

const split = (user_id: string, amount: string) => ({ id: user_id, expense_id: "expense", receipt_item_id: null, user_id, amount, created_at: "2026-11-01" });
const expense: ExpenseReadDto = {
  id: "expense", group_id: "group", created_by: "creator", payer_id: "payer", amount: "18.00",
  description: "Drinks", category: "fd", created_at: "2026-11-01", receipt_image_url: "group/receipt.jpg",
  splits: [split("alice", "12.00"), split("bob", "6.00")],
  items: [{ id: "item", expense_id: "expense", name: "Drinks", price: "18.00", created_at: "2026-11-01",
    splits: [split("alice", "12.00"), split("bob", "6.00")] }],
};

it("prepopulates exact unequal allocations instead of repartitioning stored items", () => {
  const hydrated = hydrateExpense(expense);
  expect(hydrated).toMatchObject({ amount: "18.00", description: "Drinks", payer: "payer", category: "food", receiptPath: "group/receipt.jpg" });
  expect(hydrated.participants.map((member) => member.amountText)).toEqual(["12.00", "6.00"]);
  expect(itemAllocations(hydrated.items[0])).toEqual([{ user_id: "alice", amount_cents: 1200 }, { user_id: "bob", amount_cents: 600 }]);
  expect(isValidReviewItem(hydrated.items[0])).toBe(true);
  expect(isValidReviewItem({ ...hydrated.items[0], priceCents: 1801 })).toBe(false);
});

it("never substitutes payer for owner or gives unknown owners actions", () => {
  expect(canManageExpense(expense.created_by, "creator")).toBe(true);
  expect(canManageExpense(expense.created_by, "payer")).toBe(false);
  expect(canManageExpense(null, "payer")).toBe(false);
  expect(canManageExpense(null, null)).toBe(false);
});

it("keeps edited dates, allocations and selections independent of refreshed membership", () => {
  const hydrated = hydrateExpense({ ...expense, occurred_on: "2024-02-29" });
  const refreshed = refreshParticipants(hydrated.participants, [{ id: "alice", name: "Alice" }, { id: "carol", name: "Carol" }], false);
  expect(hydrated.occurredOn).toBe("2024-02-29");
  expect(refreshed.map(({ id, amountText, included }) => [id, amountText, included])).toEqual([
    ["alice", "12.00", true], ["carol", "", false], ["bob", "6.00", true],
  ]);
  expect(historicalParticipantsActive(expense, new Set(["payer", "alice", "carol"]))).toBe(false);
  expect(historicalParticipantsActive(expense, new Set(["payer", "alice", "bob"]))).toBe(true);
  expect(hydrateExpense(expense).occurredOn).toBeNull();
});

it("supports manual itemized entry without an extraction or AI values", () => {
  const totals = { ...defaultTotals([{ priceCents: 1200 }, { priceCents: 600 }]), taxCents: 90, confirmedTotalCents: 1890 };
  expect(totals.source).toBe("manual");
  expect(reconcile(totalsToSummary(totals), [{ line_total: "12.00" }, { line_total: "6.00" }])).toEqual([1260, 630]);
  const item = { id: "i", name: "Two drinks", priceCents: 1260, sharedWith: ["alice", "bob"], mode: "shares" as const, weights: { alice: 2, bob: 1 } };
  expect(allocationFor(item)).toEqual([{ user_id: "alice", amount_cents: 840 }, { user_id: "bob", amount_cents: 420 }]);
  expect(isValidReviewItem({ ...item, allocations: allocationFor(item) })).toBe(true);
});
