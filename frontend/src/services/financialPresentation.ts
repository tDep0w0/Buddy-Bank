import { calendarDate } from "./expenseDate";
import { formatCents, parseStoredMoneyToCents } from "./money";

export function moneyDisplay(cents: number, signed = false) {
  const sign = cents < 0 ? "−" : signed && cents > 0 ? "+" : "";
  return `${sign}$${formatCents(Math.abs(cents)).replace(/\B(?=(\d{3})+\.)/g, ",")}`;
}

export function memberBalance(balance: number | string, self: boolean) {
  const cents = parseStoredMoneyToCents(String(balance));
  if (cents === 0) return { label: "Settled up", tone: "muted" as const };
  const label = cents > 0 ? (self ? "You are owed" : "Is owed") : (self ? "You owe" : "Owes");
  return { label: `${label} ${moneyDisplay(Math.abs(cents))}`, tone: cents > 0 ? "positive" as const : "danger" as const };
}

export function stackFinancialRow(width: number, scale: number, amount = "") {
  return width <= 375 || scale >= 1.25 || amount.length > 11;
}

export function compactExpenseDate(day: string, occurred: boolean, locale?: string) {
  const date = calendarDate(day);
  const text = date?.toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  if (occurred) return text ? `Purchased ${text}` : "Purchase date unavailable";
  return text ? `Recorded ${text} · Purchase date unknown` : "Purchase date unknown";
}
