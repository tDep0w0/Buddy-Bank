import { describe, expect, it } from "vitest";
import { STRINGS, moneyLabel, t } from "./strings";

describe("shared English strings", () => {
  it("resolves dictionary keys and returns unknown keys unchanged", () => {
    expect(t("state.loading")).toBe("Loading…");
    expect(t("state.notAvailable")).toBe("Not available");
    expect(t("status.reported")).toBe("Reported, not confirmed");
    expect(Object.keys(STRINGS).length).toBeGreaterThan(50);
    expect(t("missing.key")).toBe("missing.key");
  });

  it("formats cents as dollars with a stable $0.00 snapshot", () => {
    expect(moneyLabel(0)).toBe("$0.00");
    expect(moneyLabel(-0)).toBe("$0.00");
    expect(moneyLabel(1)).toBe("$0.01");
    expect(moneyLabel(123456)).toBe("$1234.56");
    expect(moneyLabel(-250)).toBe("-$2.50");
    expect(moneyLabel(199.9)).toBe("$1.99");
  });

  it("never renders a misleading amount for invalid input", () => {
    expect(moneyLabel(Number.NaN)).toBe("$0.00");
    expect(moneyLabel(Number.POSITIVE_INFINITY)).toBe("$0.00");
  });
});
