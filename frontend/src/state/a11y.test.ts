import { describe, expect, it } from "vitest";
import { pressableA11y, statusLabel } from "./a11y";

describe("accessibility props", () => {
  it("provides a button role, label and explicit default states", () => {
    expect(pressableA11y(" Add expense ")).toEqual({
      accessible: true,
      accessibilityRole: "button",
      accessibilityLabel: "Add expense",
      accessibilityState: { disabled: false, selected: false, busy: false },
    });
    expect(pressableA11y("   ").accessibilityLabel).toBe("Action");
  });

  it("exposes hint, selection, busy and checked states without RN values", () => {
    const props = pressableA11y("Confirm payment", {
      hint: "  Marks the payment confirmed ",
      role: "checkbox",
      disabled: true,
      selected: true,
      busy: true,
      checked: false,
      expanded: true,
      value: { min: 0, max: 100, now: 40, text: "40 percent" },
    });
    expect(props.accessibilityRole).toBe("checkbox");
    expect(props.accessibilityHint).toBe("Marks the payment confirmed");
    expect(props.accessibilityState).toEqual({
      disabled: true,
      selected: true,
      busy: true,
      checked: false,
      expanded: true,
    });
    expect(props.accessibilityValue).toEqual({ min: 0, max: 100, now: 40, text: "40 percent" });
    expect(JSON.parse(JSON.stringify(props))).toEqual(props);
  });

  it("labels financial and lifecycle statuses in text", () => {
    expect(statusLabel("confirmed")).toBe("Confirmed");
    expect(statusLabel("reported")).toBe("Reported, not confirmed");
    expect(statusLabel("applied_legacy")).toBe("Paid in an older version; not confirmed here");
    expect(statusLabel("settled")).toBe("Settled up");
    expect(statusLabel("disputed")).toBe("Disputed");
    expect(statusLabel("archived")).toBe("Archived");
    expect(statusLabel("transfer")).toBe("Transfer, not spending");
    expect(statusLabel("something-else")).toBe("Not available");
    expect(statusLabel(null)).toBe("Not available");
  });
});
