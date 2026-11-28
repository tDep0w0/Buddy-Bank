import { allocateWeighted, formatCents, parseNonNegativeMoneyToCents } from "./money";
import type { LineDetail, ReceiptSummaryDto } from "../types/expenseApi";
import type { ReceiptTotals, ReviewItem } from "./receiptDrafts";

export type ReceiptLine = {
  name: string;
  quantity?: number | null;
  unit_price?: string | null;
  line_total?: string | null;
  discount?: string | null;
};
export type ReceiptExtraction = {
  version: 1;
  merchant?: string | null;
  location?: string | null;
  occurred_on?: string | null;
  date_status: "known" | "unknown" | "ambiguous";
  currency?: string | null;
  items: ReceiptLine[];
  subtotal?: string | null;
  tax?: string | null;
  tip?: string | null;
  fees?: string | null;
  discount?: string | null;
  grand_total?: string | null;
  warnings: string[];
};
export type ReceiptSummary = ReceiptSummaryDto;

const amount = (value?: string | null) => value == null ? 0 : parseNonNegativeMoneyToCents(value);
const money = (value: number) => formatCents(value);

function requireMoney(value: unknown, field: string): string {
  if (typeof value !== "string") throw new Error(`${field} was not recognized. Correct it before saving.`);
  parseNonNegativeMoneyToCents(value);
  return value;
}

/** Mirrors the server's cent rounding for immediate warnings; the server recomputes. */
export function reconcile(summary: ReceiptSummary, lines: Pick<LineDetail, "line_total">[]) {
  const base = lines.map((line) => amount(line.line_total));
  const subtotal = base.reduce((sum, value) => sum + value, 0);
  const discount = amount(summary.discount);
  const extras = amount(summary.tax) + amount(summary.tip) + amount(summary.fees);
  if (!base.length || subtotal !== amount(summary.subtotal) || discount > subtotal) {
    throw new Error("Receipt items, subtotal or discount do not reconcile.");
  }
  // Match the server's largest-remainder allocator exactly: a zero-value line
  // cannot receive a share of an adjustment. Giving it a synthetic weight of
  // one made this preview accept receipts that the save-time API rejected.
  const positiveWeights = () => Object.fromEntries(
    base.map((value, index) => [String(index), value] as const).filter(([, value]) => value > 0),
  );
  if (discount) {
    const cuts = Object.fromEntries(
      allocateWeighted(discount, positiveWeights()).map((row) => [row.user_id, row]),
    );
    for (let index = 0; index < base.length; index++) base[index] -= cuts[String(index)]?.amount_cents ?? 0;
  }
  if (extras) {
    if (!base.some(Boolean)) throw new Error("Adjustments cannot be distributed across a zero net subtotal.");
    const add = Object.fromEntries(
      allocateWeighted(extras, positiveWeights()).map((row) => [row.user_id, row]),
    );
    for (let index = 0; index < base.length; index++) base[index] += add[String(index)]?.amount_cents ?? 0;
  }
  const computed = base.reduce((sum, value) => sum + value, 0);
  const expected = amount(summary.confirmed_total);
  const difference = computed - expected;
  if (!computed || computed !== expected) {
    throw new Error(
      `Computed total $${money(computed)} differs from the final total $${money(expected)} by $${money(Math.abs(difference))}. Correct the receipt or switch to manual entry.`,
    );
  }
  return base;
}

/** Treat provider output as untrusted suggestions; never write these values directly. */
export function parseStructuredReceipt(body: unknown): ReceiptExtraction {
  if (!body || typeof body !== "object") throw new Error("Unsupported receipt response. Retry or enter expenses manually.");
  const result = body as Record<string, unknown>;
  if (result.version !== 1 || !Array.isArray(result.items) || result.items.length > 100) {
    throw new Error("Unsupported receipt response. Retry or enter expenses manually.");
  }
  if (result.date_status !== "known" && result.date_status !== "unknown" && result.date_status !== "ambiguous") {
    throw new Error("Receipt date status is unreadable. Retry or enter expenses manually.");
  }
  if (!Array.isArray(result.warnings) || result.warnings.some((warning) => typeof warning !== "string")) {
    throw new Error("Receipt warnings are unreadable. Retry or enter expenses manually.");
  }
  const items = result.items.map((raw, index) => {
    if (!raw || typeof raw !== "object") throw new Error(`Receipt item ${index + 1} is unreadable.`);
    const line = raw as Record<string, unknown>;
    if (typeof line.name !== "string" || !line.name.trim()) throw new Error(`Receipt item ${index + 1} has no name.`);
    for (const field of ["quantity", "unit_price", "line_total", "discount"] as const) {
      const value = line[field];
      if (value !== null && value !== undefined && field === "quantity"
          && (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 10000)) {
        throw new Error(`Quantity is invalid for ${line.name}.`);
      }
      if (value !== null && value !== undefined && field !== "quantity") requireMoney(value, `${field} for ${line.name}`);
    }
    return {
      name: line.name.trim(),
      quantity: typeof line.quantity === "number" ? line.quantity : null,
      unit_price: typeof line.unit_price === "string" ? line.unit_price : null,
      line_total: typeof line.line_total === "string" ? line.line_total : null,
      discount: typeof line.discount === "string" ? line.discount : null,
    };
  });
  for (const field of ["subtotal", "tax", "tip", "fees", "discount", "grand_total"] as const) {
    if (result[field] !== null && result[field] !== undefined) requireMoney(result[field], field);
  }
  if (result.merchant !== undefined && result.merchant !== null && typeof result.merchant !== "string") throw new Error("Receipt merchant is unreadable.");
  if (result.location !== undefined && result.location !== null && typeof result.location !== "string") throw new Error("Receipt location is unreadable.");
  if (result.currency !== null && result.currency !== undefined && typeof result.currency !== "string") {
    throw new Error("Receipt currency is unreadable.");
  }
  if (result.occurred_on !== undefined && result.occurred_on !== null && typeof result.occurred_on !== "string") throw new Error("Receipt date is unreadable.");

  const warnings = [...new Set(result.warnings as string[])];
  if (!result.merchant) warnings.push("Merchant was not recognized. Enter it before saving.");
  if (!result.grand_total) warnings.push("Final total was not recognized. Confirm the correct total before saving.");
  if (result.date_status !== "known") {
    warnings.push(result.date_status === "ambiguous" ? "Receipt date is ambiguous. Confirm the date." : "Receipt date was not recognized.");
  }
  if (result.currency && result.currency !== "USD") warnings.push(`Receipt currency ${result.currency} is unsupported. Confirm a USD amount.`);
  for (const line of items) {
    if (line.quantity == null || line.unit_price == null || line.line_total == null) {
      warnings.push(`Quantity or price is uncertain for ${line.name}.`);
    } else if (line.quantity * amount(line.unit_price) - amount(line.discount) !== amount(line.line_total)) {
      warnings.push(`Line total is uncertain for ${line.name}.`);
    }
  }
  return {
    version: 1,
    merchant: result.merchant as string | null,
    location: typeof result.location === "string" ? result.location : null,
    occurred_on: typeof result.occurred_on === "string" ? result.occurred_on : null,
    date_status: result.date_status,
    currency: typeof result.currency === "string" ? result.currency : null,
    items,
    subtotal: typeof result.subtotal === "string" ? result.subtotal : null,
    tax: typeof result.tax === "string" ? result.tax : null,
    tip: typeof result.tip === "string" ? result.tip : null,
    fees: typeof result.fees === "string" ? result.fees : null,
    discount: typeof result.discount === "string" ? result.discount : null,
    grand_total: typeof result.grand_total === "string" ? result.grand_total : null,
    warnings,
  };
}

export function extractionWarnings(result: ReceiptExtraction) {
  return [...new Set(result.warnings)];
}

/** Editable ledger values begin as suggestions and are always user-confirmed. */
export function toReceiptSummary(result: ReceiptExtraction): ReceiptSummary {
  if (result.currency && result.currency !== "USD") throw new Error("Only USD receipts can be saved. Enter the USD amounts manually.");
  const lines = result.items.map((line) => {
    if (line.line_total == null) throw new Error(`Line total is missing for ${line.name}. Correct the item before saving.`);
    return line.line_total;
  });
  const computedSubtotal = lines.reduce((sum, line) => sum + amount(line), 0);
  const confirmed = result.grand_total ?? money(computedSubtotal);
  return {
    version: 1,
    source: "scan",
    currency: "USD",
    subtotal: result.subtotal ?? money(computedSubtotal),
    tax: result.tax ?? "0.00",
    tip: result.tip ?? "0.00",
    fees: result.fees ?? "0.00",
    discount: result.discount ?? "0.00",
    extracted_total: result.grand_total ?? null,
    confirmed_total: confirmed,
  };
}

export function toLedgerLines(result: ReceiptExtraction): { name: string; detail: LineDetail }[] {
  return result.items.map((line) => {
    if (line.line_total == null) throw new Error(`Line total is missing for ${line.name}. Correct the item before saving.`);
    return {
      name: line.name,
      detail: {
        quantity: line.quantity,
        unit_price: line.unit_price,
        line_total: line.line_total,
        discount: line.discount,
      },
    };
  });
}

export function totalsToSummary(totals: ReceiptTotals): ReceiptSummary {
  return {
    version: 1,
    source: totals.source,
    currency: "USD",
    subtotal: money(totals.subtotalCents),
    tax: money(totals.taxCents),
    tip: money(totals.tipCents),
    fees: money(totals.feesCents),
    discount: money(totals.discountCents),
    extracted_total: totals.extractedTotalCents === null ? null : money(totals.extractedTotalCents),
    confirmed_total: money(totals.confirmedTotalCents),
  };
}

export function summaryToTotals(summary: ReceiptSummary): ReceiptTotals {
  return {
    subtotalCents: amount(summary.subtotal),
    taxCents: amount(summary.tax),
    tipCents: amount(summary.tip),
    feesCents: amount(summary.fees),
    discountCents: amount(summary.discount),
    extractedTotalCents: summary.extracted_total === null || summary.extracted_total === undefined ? null : amount(summary.extracted_total),
    confirmedTotalCents: amount(summary.confirmed_total),
    currency: "USD",
    source: summary.source,
  };
}

export function defaultTotals(items: { priceCents: number; lineTotalCents?: number | null }[]): ReceiptTotals {
  const subtotal = items.reduce((sum, item) => sum + (item.lineTotalCents ?? item.priceCents), 0);
  return {
    subtotalCents: subtotal,
    taxCents: 0,
    tipCents: 0,
    feesCents: 0,
    discountCents: 0,
    extractedTotalCents: null,
    confirmedTotalCents: subtotal,
    currency: "USD",
    source: "manual",
  };
}

export function itemLineDetail(item: ReviewItem): LineDetail {
  return {
    quantity: item.quantity ?? null,
    unit_price: item.unitPriceCents === null || item.unitPriceCents === undefined ? null : money(item.unitPriceCents),
    line_total: money(item.lineTotalCents ?? item.priceCents),
    discount: item.discountCents === null || item.discountCents === undefined ? null : money(item.discountCents),
  };
}
