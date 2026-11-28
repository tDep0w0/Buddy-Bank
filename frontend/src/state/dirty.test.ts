import { describe, expect, it } from "vitest";
import { dirtyKey, isDirty, navigationDecision } from "./dirty";

describe("draft scope and dirty detection", () => {
  it("keys baselines by actor, form and draft id", () => {
    expect(dirtyKey("alice", "expense", "draft-1")).toBe('["alice","expense","draft-1"]');
    expect(dirtyKey("alice", "expense", "draft-1")).not.toBe(dirtyKey("bob", "expense", "draft-1"));
    expect(dirtyKey("alice", "expense", "draft-1")).not.toBe(dirtyKey("alice", "profile", "draft-1"));
    expect(dirtyKey("alice", "receipt")).not.toBe(dirtyKey("alice", "expense"));
  });

  it("compares nested forms structurally with stable key order", () => {
    const baseline = {
      amount: "12.34",
      allocations: [{ user_id: "a", amount_cents: 1234 }],
      receipt: { path: null, note: undefined },
    };
    expect(isDirty(baseline, {
      amount: "12.34",
      allocations: [{ user_id: "a", amount_cents: 1234 }],
      receipt: { path: null },
    })).toBe(false);
    expect(isDirty(baseline, {
      allocations: [{ user_id: "a", amount_cents: 1234 }],
      receipt: { path: null },
      amount: "12.35",
    })).toBe(true);
    expect(isDirty(baseline, {
      ...baseline,
      allocations: [{ user_id: "b", amount_cents: 1234 }],
    })).toBe(true);
  });

  it("distinguishes working copy edits, types and missing keys", () => {
    expect(isDirty({ savedPath: "file:///a.jpg" }, { savedPath: "file:///a.jpg", workingPath: "file:///b.jpg" })).toBe(true);
    expect(isDirty({ value: 1 }, { value: "1" })).toBe(true);
    expect(isDirty({ value: null }, { value: undefined })).toBe(true);
    expect(isDirty({ value: [1, 2] }, { value: [2, 1] })).toBe(true);
    expect(isDirty({ when: new Date(10) }, { when: new Date(10) })).toBe(false);
    expect(isDirty({ when: new Date(10) }, { when: new Date(11) })).toBe(true);
    expect(isDirty(Number.NaN, Number.NaN)).toBe(false);
  });

  it("blocks navigation until the user explicitly discards", () => {
    expect(navigationDecision(false, false)).toBe("allow");
    expect(navigationDecision(false, true)).toBe("allow");
    expect(navigationDecision(true, false)).toBe("confirm");
    expect(navigationDecision(true, true)).toBe("discard");
  });
});
