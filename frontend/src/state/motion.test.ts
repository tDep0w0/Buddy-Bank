import { describe, expect, it } from "vitest";
import { durationFor, motionFor } from "./motion";

describe("motion preferences", () => {
  it("removes all duration for reduced motion", () => {
    expect(durationFor(true, 180)).toBe(0);
    expect(durationFor(true, 1000)).toBe(0);
    expect(motionFor(true)).toEqual({
      animate: false,
      duration: 0,
      easing: "linear",
      refreshAnimation: false,
    });
  });

  it("bounds normal durations and never animates background refresh", () => {
    expect(durationFor(false, 180)).toBe(180);
    expect(durationFor(false, 5000)).toBe(240);
    expect(durationFor(false, -20)).toBe(0);
    expect(durationFor(false, 12.6)).toBe(13);
    expect(durationFor(false, Number.NaN)).toBe(0);
    expect(motionFor(false)).toMatchObject({ animate: true, duration: 180, easing: "easeOut" });
    expect(motionFor(false).refreshAnimation).toBe(false);
    expect(motionFor(true).refreshAnimation).toBe(false);
  });
});
