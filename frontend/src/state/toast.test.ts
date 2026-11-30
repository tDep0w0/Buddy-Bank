import { describe, expect, it } from "vitest";
import { createToastQueue, shouldToast, toastMessage } from "./toast";

describe("toast queue", () => {
  it("uses contextual copy and filters non-toast kinds", () => {
    expect(toastMessage("success", "expense-created")).toBe("Expense added.");
    expect(toastMessage("success", "saved")).toBe("Saved.");
    expect(toastMessage("info", "unknown-action")).toBe("Updated.");
    expect(shouldToast("success")).toBe(true);
    expect(shouldToast("info")).toBe(true);
    expect(shouldToast("warning")).toBe(true);
    expect(shouldToast("error")).toBe(false);
    expect(shouldToast("silent")).toBe(false);
  });

  it("deduplicates equivalent visible toasts and assigns stable ids", () => {
    let now = 1000;
    const queue = createToastQueue(() => now);
    const first = queue.push("success", "expense-created");
    const duplicate = queue.push("success", "expense-created");
    const other = queue.push("success", "group-created");

    expect(first?.id).toBe("toast-1");
    expect(duplicate?.id).toBe("toast-1");
    expect(other?.id).toBe("toast-2");
    expect(queue.list()).toHaveLength(2);
    expect(queue.list().map((toast) => toast.message)).toEqual(["Expense added.", "Group created."]);
    expect(queue.push("error", "expense-created")).toBeUndefined();
  });

  it("expires toasts by injected time and allows a fresh one afterwards", () => {
    let now = 0;
    const queue = createToastQueue(() => now, { ttlMs: 100 });
    const toast = queue.push("success", "saved");
    expect(toast).toMatchObject({ createdAt: 0, expiresAt: 100 });

    now = 99;
    expect(queue.expire()).toHaveLength(1);
    now = 100;
    expect(queue.expire()).toHaveLength(0);
    expect(queue.push("success", "saved")?.id).toBe("toast-2");
  });

  it("dedupe keeps the oldest equivalent toast and clear empties the queue", () => {
    const queue = createToastQueue(0);
    queue.push("info", "profile-updated", "first");
    queue.push("info", "profile-updated", "second");
    expect(queue.list()).toHaveLength(1);
    expect(queue.dedupe()[0].message).toBe("first");
    queue.clear();
    expect(queue.list()).toEqual([]);
  });
});
