import { describe, expect, it } from "vitest";
import { hapticType, shouldHaptic } from "./haptics";

describe("optional haptics", () => {
  it("fires only for meaningful events when enabled", () => {
    expect(shouldHaptic("success", true)).toBe(true);
    expect(shouldHaptic("confirm", true)).toBe(true);
    expect(shouldHaptic("error", true)).toBe(true);
    expect(shouldHaptic("tap", true)).toBe(false);
    expect(shouldHaptic("focus", true)).toBe(false);
    expect(shouldHaptic("refresh", true)).toBe(false);
    expect(shouldHaptic("navigation", true)).toBe(false);
  });

  it("disables entirely when the user turns haptics off", () => {
    for (const event of ["success", "confirm", "error", "tap"] as const) {
      expect(shouldHaptic(event, false)).toBe(false);
    }
  });

  it("maps events to a single haptic feedback each", () => {
    expect(hapticType("success")).toBe("success");
    expect(hapticType("confirm")).toBe("warning");
    expect(hapticType("error")).toBe("error");
    expect(hapticType("tap")).toBe("none");
    expect(hapticType("refresh")).toBe("none");
    expect(hapticType("unknown")).toBe("none");
  });
});
