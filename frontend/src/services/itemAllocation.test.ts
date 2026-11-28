import { describe, expect, it } from "vitest";
import { allocationFor } from "./itemAllocation";

const item = (mode: "equal" | "exact" | "shares" | "quantity", priceCents: number, sharedWith: string[], weights: Record<string, number> = {}) => ({ id: "i", name: "Drink", priceCents, sharedWith, mode, weights, quantity: 3, unitPriceCents: 600, discountCents: null });

describe("advanced item allocations", () => {
  it("splits quantity and weights exactly and preserves exact values", () => {
    expect(allocationFor(item("quantity", 1800, ["alice", "bob"], { alice: 2, bob: 1 }))).toEqual([
      { user_id: "alice", amount_cents: 1200 }, { user_id: "bob", amount_cents: 600 }]);
    expect(allocationFor(item("shares", 100, ["alice", "bob"], { alice: 2, bob: 1 }))).toEqual([
      { user_id: "alice", amount_cents: 67 }, { user_id: "bob", amount_cents: 33 }]);
    expect(allocationFor({ ...item("exact", 1800, ["alice", "bob"]), allocations: [{ user_id: "alice", amount_cents: 1700 }, { user_id: "bob", amount_cents: 100 }] })).toEqual([
      { user_id: "alice", amount_cents: 1700 }, { user_id: "bob", amount_cents: 100 }]);
  });
});
