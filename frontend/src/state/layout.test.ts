import { describe, expect, it } from "vitest";
import { layoutFor } from "./layout";

describe("responsive layout", () => {
  it("uses one truncated column on narrow screens", () => {
    const layout = layoutFor(320, { top: 44, bottom: 34, left: 16, right: 16 }, 1);
    expect(layout.columns).toBe(1);
    expect(layout.compact).toBe(true);
    expect(layout.lines).toBe(1);
    expect(layout.contentWidth).toBe(288);
    expect(layout.horizontalInset).toBe(32);
    expect(layout.padding).toBeGreaterThanOrEqual(12);
  });

  it("uses more columns and two lines on wide screens", () => {
    const tablet = layoutFor(768, {}, 1);
    expect(tablet.columns).toBe(2);
    expect(tablet.compact).toBe(false);
    expect(tablet.lines).toBe(2);
    expect(tablet.horizontalInset).toBe(0);
    expect(layoutFor(1024, {}, 1).columns).toBe(3);
  });

  it("scales padding and hit targets with font scale but keeps 44-point minimums", () => {
    const small = layoutFor(375, {}, 1);
    const large = layoutFor(375, {}, 1.5);
    expect(small.minHit).toBe(44);
    expect(large.minHit).toBe(66);
    expect(large.padding).toBeGreaterThan(small.padding);
    expect(large.compact).toBe(true);
    expect(layoutFor(1024, {}, 3).minHit).toBe(88);
    expect(layoutFor(1024, {}, 0).minHit).toBe(44);
  });

  it("never emits NaN for invalid synthetic inputs", () => {
    const layout = layoutFor(Number.NaN, { left: -10, right: Number.NaN }, Number.NaN);
    expect(Number.isFinite(layout.padding)).toBe(true);
    expect(Number.isFinite(layout.minHit)).toBe(true);
    expect(layout.horizontalInset).toBe(0);
    expect(layout.minHit).toBeGreaterThanOrEqual(44);
  });
});
