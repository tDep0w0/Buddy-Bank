/** Calendar strings are not instants. UTC is used only for calendar arithmetic. */
export function calendarDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}

export function localCalendarDate(date = new Date()): string {
  return `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

type DatedExpense = { id: string; created_at: string; occurred_on?: string | null };
export function expenseDay(expense: DatedExpense): string {
  return expense.occurred_on ?? new Date(expense.created_at).toISOString().slice(0, 10);
}

export function compareExpenseDates(a: DatedExpense, b: DatedExpense) {
  return expenseDay(b).localeCompare(expenseDay(a)) || Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id);
}

export function expenseDateLabel(expense: DatedExpense) {
  return expense.occurred_on ? `Occurred on ${expense.occurred_on}` : `Recorded on ${expenseDay(expense)} (purchase date unknown)`;
}
