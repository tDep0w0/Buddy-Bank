import { describe, expect, it } from "vitest";
import { compactExpenseDate, memberBalance, moneyDisplay, stackFinancialRow } from "./financialPresentation";

describe("financial presentation", () => {
  it("formats signed exact cents without dropping digits", () => {
    expect(moneyDisplay(10400, true)).toBe("+$104.00");
    expect(moneyDisplay(-2000, true)).toBe("−$20.00");
    expect(moneyDisplay(999999999999)).toBe("$9,999,999,999.99");
  });
  it("distinguishes the current user from another member", () => {
    expect(memberBalance(-40, true).label).toBe("You owe $40.00");
    expect(memberBalance("-40.00", false).label).toBe("Owes $40.00");
    expect(memberBalance("40.00", false).label).toBe("Is owed $40.00");
    expect(memberBalance(0, false).label).toBe("Settled up");
  });
  it("keeps recorded date distinct from purchase date", () => {
    expect(compactExpenseDate("2026-11-29", false, "en-US")).toBe("Recorded Nov 29, 2026 · Purchase date unknown");
    expect(compactExpenseDate("2026-11-29", true, "en-US")).toBe("Purchased Nov 29, 2026");
    expect(compactExpenseDate("invalid", false)).toBe("Purchase date unknown");
  });
  it("stacks at 320–375pt, enlarged type, or for the largest allowed amount", () => {
    expect([320, 375, 390, 402, 428, 440].map((width) => stackFinancialRow(width, 1, "$120.00")))
      .toEqual([true, true, false, false, false, false]);
    expect(stackFinancialRow(440, 1.5, "$120.00")).toBe(true);
    expect(stackFinancialRow(440, 1, "$9,999,999,999.99")).toBe(true);
  });
});
