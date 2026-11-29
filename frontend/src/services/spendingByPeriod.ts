import type { ExpenseReadDto } from "../types/expenseApi";
import { expenseDay } from "./expenseDate";
import { formatCents, parseStoredMoneyToCents } from "./money";
import { spendingSummary } from "./spending";

type SpendingRow = Pick<ExpenseReadDto, "id" | "group_id" | "amount" | "category" | "occurred_on" | "created_at" | "splits" | "payers" | "payer_id" | "refunded_amount">;

export function spendingByPeriod(rows: readonly SpendingRow[], actorId: string, complete: boolean, month?: string) {
  if (!complete) return null;
  const categories = new Map<string, number>();
  const visible = month ? rows.filter((row) => expenseDay(row).slice(0, 7) === month) : rows;
  const expenses = visible.map((row) => {
    const net = parseStoredMoneyToCents(row.amount) - parseStoredMoneyToCents(row.refunded_amount ?? "0");
    categories.set(row.category, (categories.get(row.category) ?? 0) + net);
    return {
      id: row.id, group_id: row.group_id, amount: row.amount,
      allocated: formatCents(row.splits.filter((part) => part.user_id === actorId).reduce((sum, part) => sum + parseStoredMoneyToCents(part.amount), 0)),
      payers: (row.payers?.length ? row.payers : [{ user_id: row.payer_id, amount: row.amount }]).map((payer) => ({ userId: payer.user_id, amount: payer.amount })),
      refunded_amount: row.refunded_amount,
    };
  });
  const totals = spendingSummary({ complete, actorId, expenses });
  return totals && {
    ...totals,
    categories: [...categories].map(([category, cents]) => ({ category, cents })).sort((a, b) => b.cents - a.cents || a.category.localeCompare(b.category)),
  };
}
