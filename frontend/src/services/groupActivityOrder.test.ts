import { describe, expect, it } from "vitest";
import {
  mergeActivityPages,
  sortActivity,
  type SortableActivity,
} from "./groupActivityOrder";

const item = (id: string, createdAt: string, groupId = "group-1") => ({
  id,
  created_at: createdAt,
  group_id: groupId,
});

describe("sortActivity", () => {
  it("orders by created_at descending then id descending", () => {
    const items = [
      item("a", "2026-11-27T10:00:00Z"),
      item("c", "2026-11-28T10:00:00Z"),
      item("b", "2026-11-28T10:00:00Z"),
    ];

    expect(sortActivity(items).map((row) => row.id)).toEqual(["c", "b", "a"]);
  });

  it("keeps stable input order when both keys tie", () => {
    const first = { ...item("z", "2026-11-28T10:00:00Z"), label: "first" };
    const second = { ...item("z", "2026-11-28T10:00:00Z"), label: "second" };
    const third = { ...item("a", "2026-11-28T10:00:00Z"), label: "third" };

    expect(sortActivity([first, second, third]).map((row) => row.label)).toEqual([
      "first",
      "second",
      "third",
    ]);
  });

  it("does not mutate the supplied array", () => {
    const items = [item("a", "2026-11-27T10:00:00Z"), item("b", "2026-11-28T10:00:00Z")];
    const snapshot = [...items];

    sortActivity(items);
    expect(items).toEqual(snapshot);
  });

  it("retains archived events instead of filtering them", () => {
    const items = [
      { ...item("archived", "2026-11-28T10:00:00Z"), metadata: { archived: true } },
      item("live", "2026-11-27T10:00:00Z"),
    ];

    expect(sortActivity(items).map((row) => row.id)).toEqual(["archived", "live"]);
  });

  it("returns an empty list for malformed input", () => {
    expect(sortActivity(undefined as unknown as SortableActivity[])).toEqual([]);
  });
});

describe("mergeActivityPages", () => {
  it("dedupes by id and replaces a stale row with a newer revision", () => {
    const stale = { ...item("a", "2026-11-27T10:00:00Z"), label: "stale" };
    const fresh = { ...item("a", "2026-11-28T10:00:00Z"), label: "fresh" };
    const other = item("b", "2026-11-26T10:00:00Z");

    const merged = mergeActivityPages([[stale, other], [fresh]]);

    expect(merged.map((row) => row.id)).toEqual(["a", "b"]);
    expect(merged[0]).toBe(fresh);
  });

  it("keeps the first row when revisions tie exactly", () => {
    const first = { ...item("a", "2026-11-27T10:00:00Z"), label: "first" };
    const duplicate = { ...item("a", "2026-11-27T10:00:00Z"), label: "duplicate" };

    expect(mergeActivityPages([[first], [duplicate]])[0]).toBe(first);
  });

  it("sorts the flattened result with the same comparator", () => {
    const merged = mergeActivityPages([
      [item("a", "2026-11-27T10:00:00Z")],
      [item("c", "2026-11-29T10:00:00Z"), item("b", "2026-11-28T10:00:00Z")],
    ]);

    expect(merged.map((row) => row.id)).toEqual(["c", "b", "a"]);
  });

  it("does not invent group filtering for mixed input pages", () => {
    const merged = mergeActivityPages([
      [item("a", "2026-11-28T10:00:00Z", "group-1")],
      [item("b", "2026-11-27T10:00:00Z", "group-2")],
    ]);

    expect(merged).toHaveLength(2);
    expect(new Set(merged.map((row) => row.group_id))).toEqual(new Set(["group-1", "group-2"]));
  });

  it("keeps scoped pages scoped", () => {
    const merged = mergeActivityPages([
      [item("a", "2026-11-28T10:00:00Z", "group-1")],
      [item("b", "2026-11-27T10:00:00Z", "group-1")],
    ]);

    expect(merged.every((row) => row.group_id === "group-1")).toBe(true);
  });

  it("ignores malformed pages and rows", () => {
    const merged = mergeActivityPages([
      undefined as unknown as SortableActivity[],
      [{ id: "", created_at: "2026-11-28T10:00:00Z" }, item("ok", "2026-11-27T10:00:00Z")],
    ]);

    expect(merged.map((row) => row.id)).toEqual(["ok"]);
    expect(mergeActivityPages(undefined as unknown as SortableActivity[][])).toEqual([]);
  });
});
