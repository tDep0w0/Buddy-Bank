import { describe, expect, it } from "vitest";
import {
  defaultTotals, parseStructuredReceipt, reconcile, summaryToTotals, toLedgerLines,
  toReceiptSummary, totalsToSummary, itemLineDetail,
} from "./receiptV1";

const summary = { version: 1 as const, source: "scan" as const, currency: "USD" as const, subtotal: "45.00", tax: "3.15", tip: "9.00", fees: "0.00", discount: "0.00", extracted_total: "57.15", confirmed_total: "57.15" };
const lines = [{ line_total: "15.00" }, { line_total: "20.00" }, { line_total: "10.00" }];

function extraction(grandTotal = "57.15") {
  return {
    version: 1,
    merchant: "Cafe",
    location: null,
    occurred_on: "2025-02-03",
    date_status: "known",
    currency: "USD",
    items: [
      { name: "Burger", quantity: 1, unit_price: "15.00", line_total: "15.00", discount: null },
      { name: "Pasta", quantity: 1, unit_price: "20.00", line_total: "20.00", discount: null },
      { name: "Fries", quantity: 1, unit_price: "10.00", line_total: "10.00", discount: null },
    ],
    subtotal: "45.00", tax: "3.15", tip: "9.00", fees: null, discount: null,
    grand_total: grandTotal, warnings: [],
  };
}

describe("structured receipt reconciliation", () => {
  it("reports the exact three dollar mismatch without inventing a charge", () => {
    expect(reconcile(summary, lines)).toEqual([1905, 2540, 1270]);
    expect(() => reconcile({ ...summary, confirmed_total: "60.00" }, lines)).toThrow("$2.85");
    expect(() => reconcile({ ...summary, confirmed_total: "60.00" }, lines)).not.toThrow(/balancing/);
  });

  it("applies the receipt discount before adjustments", () => {
    expect(reconcile({ ...summary, subtotal: "100.00", discount: "10.00", tax: "6.30", tip: "0.00", fees: "4.00", confirmed_total: "100.30", extracted_total: "100.30" },
      [{ line_total: "50.00" }, { line_total: "50.00" }])).toEqual([5015, 5015]);
  });

  it("converts suggestions into visible warnings", () => {
    const result = parseStructuredReceipt({ version: 1, date_status: "ambiguous", currency: "EUR", items: [{ name: "Tea", quantity: 2, unit_price: "3.00", line_total: "8.00", discount: null }], warnings: [] });
    expect(result.warnings.join(" ")).toMatch(/Merchant|Final total|ambiguous|unsupported|Line total/);
    expect(() => parseStructuredReceipt({ version: 2 })).toThrow("Unsupported");
    expect(() => parseStructuredReceipt({ version: 1, date_status: "known", items: [], warnings: [], occurred_on: "02/03/2025" })).not.toThrow();
  });

  it("keeps extracted totals distinct from user-confirmed ledger values", () => {
    const result = parseStructuredReceipt(extraction());
    expect(toReceiptSummary(result)).toEqual(summary);
    expect(summaryToTotals(summary).confirmedTotalCents).toBe(5715);
    expect(totalsToSummary(summaryToTotals(summary))).toEqual(summary);
    expect(toLedgerLines(result).map((line) => line.detail.line_total)).toEqual(["15.00", "20.00", "10.00"]);
    expect(() => toReceiptSummary(parseStructuredReceipt({ ...extraction(), currency: "EUR" }))).toThrow("USD");
  });

  it("matches the server when a zero-value line cannot share an adjustment", () => {
    // Regression: a synthetic weight of one made the preview accept payables
    // [1, 1] while the save-time API computed [0, 2] and returned 422.
    expect(reconcile({ ...summary, subtotal: "0.01", tax: "0.01", tip: "0.00", fees: "0.00", confirmed_total: "0.02" },
      [{ line_total: "0.00" }, { line_total: "0.01" }])).toEqual([0, 2]);
    expect(reconcile({ ...summary, subtotal: "1.00", discount: "0.01", tax: "0.00", tip: "0.00", fees: "0.00", confirmed_total: "0.99" },
      [{ line_total: "0.00" }, { line_total: "1.00" }])).toEqual([0, 99]);
  });

  it("preserves the raw line total when a reconciled payable is stored", () => {
    expect(itemLineDetail({
      id: "i", name: "Fries", priceCents: 1270, lineTotalCents: 1000,
      sharedWith: ["a"], quantity: 1, unitPriceCents: 1000, discountCents: null,
    })).toEqual({ quantity: 1, unit_price: "10.00", line_total: "10.00", discount: null });
  });

  it("keeps an attached receipt usable with manual itemized totals and no AI", () => {
    const totals = { ...defaultTotals([{ priceCents: 500 }, { priceCents: 300 }]), taxCents: 40, confirmedTotalCents: 840 };
    const saved = totalsToSummary(totals);
    expect(saved.source).toBe("manual");
    expect(saved.confirmed_total).toBe("8.40");
    expect(reconcile(saved, [{ line_total: "5.00" }, { line_total: "3.00" }])).toEqual([525, 315]);
  });
});
