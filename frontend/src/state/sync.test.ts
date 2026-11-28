import { beforeEach, describe, expect, it } from "vitest";
import {
  ALL_SYNC_AREAS,
  clear,
  createSyncScope,
  invalidationFor,
  isStale,
  type SyncArea,
} from "./sync";

describe("sync invalidation", () => {
  beforeEach(() => clear());

  it("maps mutations to every affected view and refreshes everything on focus", () => {
    expect(invalidationFor("expense-created")).toEqual([
      "home",
      "activity",
      "groups",
      "balances",
      "spending",
    ]);
    expect(invalidationFor("settlement-reported")).toContain("reports");
    expect(invalidationFor("friend-added")).toContain("friends");
    expect(invalidationFor("focus")).toEqual([...ALL_SYNC_AREAS]);
    expect(invalidationFor("account-switch")).toEqual([...ALL_SYNC_AREAS]);
    expect(invalidationFor("future-reason")).toEqual([...ALL_SYNC_AREAS]);
  });

  it("stales only affected areas and only for the acting actor", () => {
    const alice = createSyncScope("alice");
    const bob = createSyncScope("bob");
    const aliceHome = alice.snapshot(["home"]);
    const aliceFriends = alice.snapshot(["friends"]);
    const bobHome = bob.snapshot(["home"]);

    alice.invalidate("expense-created");

    expect(alice.isStale(aliceHome)).toBe(true);
    expect(alice.isStale(aliceHome, "home")).toBe(true);
    expect(alice.isStale(aliceFriends)).toBe(false);
    expect(bob.isStale(bobHome)).toBe(false);
    expect(alice.isStale(bobHome)).toBe(true);
    expect(isStale(aliceHome)).toBe(true);
    expect(isStale(bobHome)).toBe(false);
  });

  it("increments per-area versions so a fresh snapshot is current again", () => {
    const scope = createSyncScope("alice");
    const before = scope.snapshot(["balances"]);
    scope.invalidate("settlement-confirmed");
    expect(scope.isStale(before, "balances")).toBe(true);
    const after = scope.snapshot(["balances"]);
    expect(scope.isStale(after, "balances")).toBe(false);
    scope.invalidate("friend-added");
    expect(scope.isStale(after, "balances")).toBe(false);
    expect(scope.isStale(after)).toBe(false);
  });

  it("only scope clear is actor-scoped; global clear invalidates all actors", () => {
    const alice = createSyncScope("alice");
    const bob = createSyncScope("bob");
    const aliceSnapshot = alice.snapshot(["home"]);
    const bobSnapshot = bob.snapshot(["home"]);

    alice.clear();
    expect(alice.isStale(aliceSnapshot)).toBe(true);
    expect(bob.isStale(bobSnapshot)).toBe(false);

    const bobAfterAliceClear = bob.snapshot(["home"]);
    clear();
    expect(isStale(bobSnapshot)).toBe(true);
    expect(bob.isStale(bobAfterAliceClear)).toBe(true);
    expect(bob.isStale(bob.snapshot(["home"]))).toBe(false);
  });

  it("treats missing snapshots as stale and checks an explicit area", () => {
    const scope = createSyncScope("alice");
    expect(isStale(null)).toBe(true);
    expect(isStale(undefined)).toBe(true);
    expect(scope.isStale(undefined)).toBe(true);
    const snapshot = scope.snapshot(["home" as SyncArea]);
    expect(isStale(snapshot, "home")).toBe(false);
    scope.invalidate("receipt-attached");
    expect(isStale(snapshot, "receipts")).toBe(true);
    expect(isStale(snapshot, "home")).toBe(false);
  });
});
