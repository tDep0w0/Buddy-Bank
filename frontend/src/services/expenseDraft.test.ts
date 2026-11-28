import { describe, expect, it } from "vitest";
import { expenseDraftSlot } from "./expenseDraft";

describe("expense draft slot", () => {
  it("recovers the exact submission across instances and isolates all scopes", () => {
    const rows = new Map<string, string>();
    const storage = { getItem: (k: string) => rows.get(k) ?? null, setItem: (k: string, v: string) => { rows.set(k, v); }, removeItem: (k: string) => { rows.delete(k); } };
    const scope = { actorId: "alice", groupId: "trip", mode: "create" as const };
    const payload = { pending: { requestId: "same-key", payload: { amount: "1.00", splits: [{ user_id: "alice", amount: "1.00" }] } } };
    expenseDraftSlot(storage, "project", scope).write("first", payload);
    const restored = expenseDraftSlot(storage, "project", scope);
    expect(restored.read()?.data).toEqual(payload);
    expect(expenseDraftSlot(storage, "project", { ...scope, actorId: "bob" }).read()).toBeNull();
    expect(expenseDraftSlot(storage, "project", { ...scope, groupId: "other" }).read()).toBeNull();
    expect(expenseDraftSlot(storage, "other", scope).read()).toBeNull();
    expect(expenseDraftSlot(storage, "project", { ...scope, mode: "edit", expenseId: "e1" }).read()).toBeNull();
    expect(() => restored.write("second", {})).toThrow("different local draft");
    restored.discard("wrong");
    expect(restored.read()?.id).toBe("first");
    restored.discard("first");
    expect(restored.read()).toBeNull();
  });
});
