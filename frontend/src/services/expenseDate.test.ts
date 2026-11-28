import { expect, it } from "vitest";
import { calendarDate, compareExpenseDates, expenseDateLabel } from "./expenseDate";

it("keeps date-only values across timezone boundaries and rejects invalid days", () => {
  expect(calendarDate("2024-02-29")?.toISOString()).toBe("2024-02-29T00:00:00.000Z");
  expect(calendarDate("2025-02-29")).toBeNull();
  expect(calendarDate("2024-02-29T00:00:00Z")).toBeNull();
  expect(expenseDateLabel({ id: "x", occurred_on: "2024-02-29", created_at: "2024-03-02T23:59:00-08:00" })).toBe("Occurred on 2024-02-29");
});

it("orders by occurrence with a deterministic recorded-day fallback", () => {
  const legacy = { id: "x", created_at: "2024-03-02T23:59:00-08:00", occurred_on: null };
  const dated = { id: "y", created_at: "2024-03-15T00:00:00Z", occurred_on: "2024-02-29" };
  expect([dated, legacy].sort(compareExpenseDates)).toEqual([legacy, dated]);
  expect(expenseDateLabel(legacy)).toBe("Recorded on 2024-03-03 (purchase date unknown)");
});
