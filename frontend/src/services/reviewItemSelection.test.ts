import { describe, expect, it } from "vitest";
import { assignBatch, needsAllocationWarning, toggleId } from "./reviewItemSelection";
import type { ReviewItem } from "./receiptDrafts";

const item = (id: string, sharedWith: string[], allocations?: ReviewItem["allocations"]): ReviewItem => ({
  id, name: id, priceCents: 1000, sharedWith, mode: "exact", allocations,
});

describe("review item selection", () => {
  it("selects and deselects without mutating the previous set", () => {
    const empty = new Set<string>();
    const one = toggleId(empty, "tea");
    expect([...empty]).toEqual([]);
    expect([...one]).toEqual(["tea"]);
    expect([...toggleId(one, "tea")]).toEqual([]);
    expect([...toggleId(one, "coffee")].sort()).toEqual(["coffee", "tea"]);
  });

  it("batch assigns only selected items and clears stale exact allocations", () => {
    const rows = [item("tea", ["alice"], [{ user_id: "alice", amount_cents: 1000 }]), item("cake", ["bob"])];
    const selected = new Set(["tea"]);
    const targets = new Set(["alice", "bob"]);
    expect(needsAllocationWarning(rows, selected)).toBe(true);
    expect(needsAllocationWarning(rows, new Set(["cake"]))).toBe(false);
    const next = assignBatch(rows, selected, targets);
    expect(next[0]).toMatchObject({ sharedWith: ["alice", "bob"], mode: "equal" });
    expect(next[0].allocations).toBeUndefined();
    expect(next[0].weights).toBeUndefined();
    expect(next[1]).toBe(rows[1]);
    expect(rows[0].allocations).toHaveLength(1);
    expect(assignBatch(rows, new Set(), targets)).toBe(rows);
  });
});
