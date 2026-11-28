import { describe, expect, it } from "vitest";
import { aggregateItemAllocations, allocateEvenly, createSubmissionGate, formatCents, parseMoneyToCents, parseStoredMoneyToCents, validateAllocations } from "./money";

describe("integer-cent helpers", () => {
  it("parses and formats decimal strings without float arithmetic", () => {
    expect(parseMoneyToCents("12.34")).toBe(1234);
    expect(parseMoneyToCents("12")).toBe(1200);
    expect(formatCents(1234)).toBe("12.34");
    expect(parseStoredMoneyToCents("0.00")).toBe(0);
  });

  it("allocates remainders deterministically by member id", () => {
    expect(allocateEvenly(100, ["b", "a", "c"])).toEqual([
      { user_id: "a", amount_cents: 34 },
      { user_id: "b", amount_cents: 33 },
      { user_id: "c", amount_cents: 33 },
    ]);
  });

  it("validates custom allocations and aggregates item shares", () => {
    const custom = [{ user_id: "a", amount_cents: 60 }, { user_id: "b", amount_cents: 40 }];
    validateAllocations(100, custom);
    expect([...aggregateItemAllocations([
      { allocations: [{ user_id: "a", amount_cents: 70 }, { user_id: "b", amount_cents: 30 }] },
      { allocations: [{ user_id: "a", amount_cents: 20 }, { user_id: "b", amount_cents: 80 }] },
    ])]).toEqual([["a", 90], ["b", 110]]);
  });

  it.each(["", "0", "-1.00", "1.001", "1e3", "NaN", "10000000000.00"]) (
    "rejects invalid allocation amount %s", (value) => {
      expect(() => parseMoneyToCents(value)).toThrow();
    },
  );

  it("rejects missing, duplicate, zero and unbalanced allocations", () => {
    expect(() => validateAllocations(100, [])).toThrow();
    expect(() => validateAllocations(100, [{ user_id: "a", amount_cents: 50 }, { user_id: "a", amount_cents: 50 }])).toThrow();
    expect(() => validateAllocations(100, [{ user_id: "a", amount_cents: 0 }])).toThrow();
    expect(() => validateAllocations(100, [{ user_id: "a", amount_cents: 99 }])).toThrow();
  });

  it("prevents concurrent duplicate submissions and reopens after completion", async () => {
    const gate = createSubmissionGate();
    let finish!: () => void;
    let calls = 0;
    const task = () => gate.run(async () => {
      calls += 1;
      await new Promise<void>((resolve) => { finish = resolve; });
      return "done";
    });
    const first = task();
    expect(await task()).toBeUndefined();
    expect(calls).toBe(1);
    finish();
    await expect(first).resolves.toBe("done");
    await expect(gate.run(async () => "again")).resolves.toBe("again");
  });
});
