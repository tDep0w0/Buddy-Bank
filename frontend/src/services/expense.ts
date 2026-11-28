import { API_URL, getAuthHeaders } from "./api";
import type { ExpenseCreateDto, ExpenseReadDto } from "@/types/expenseApi";
import type { GroupExpense } from "@/components/appTab/ExpensesContent";

export type ExpenseFilters = {
  q?: string; category?: string; start?: string; end?: string; payer?: string; participant?: string;
  sort?: "newest" | "oldest" | "highest" | "lowest";
};

export function searchExpenses(groupId: string, actorId: string, filters: ExpenseFilters, offset = 0, signal?: AbortSignal) {
  const params = new URLSearchParams({ group_id: groupId, offset: String(offset) });
  for (const [key, value] of Object.entries(filters)) if (value?.trim()) params.set(key, value.trim());
  return request<{ items: GroupExpense[]; next_offset: number | null }>(`/expenses/search?${params}`, { signal }, actorId);
}

export class ExpenseApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly detail: unknown,
    message: string,
  ) {
    super(message);
    this.name = "ExpenseApiError";
  }
}

function messageFor(status: number, detail: unknown): string {
  if (status === 401) return "Your session expired. Sign in again to continue.";
  if (status === 403) return typeof detail === "string" ? detail : "You are not allowed to do this.";
  if (status === 404) return "Expense not found.";
  if (status === 409) return typeof detail === "string" ? detail : "The ledger changed. Review it before retrying.";
  if (status === 412) return typeof detail === "string" ? detail : "This expense changed. Reload before editing again.";
  if (status === 422) {
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) return detail.map((entry) => entry?.msg ?? "Invalid expense.").join(" ");
    return "Check the expense details and allocations.";
  }
  return status === 503 ? "Authentication service is temporarily unavailable." : "Expense request failed. Try again.";
}

async function request<T>(path: string, init: RequestInit = {}, expectedActor?: string): Promise<T> {
  const headers = await getAuthHeaders(init.body !== undefined, expectedActor);
  if (!headers.Authorization) {
    throw new ExpenseApiError(401, null, messageFor(401, null));
  }
  const response = await fetch(`${API_URL}${path}`, { ...init, headers: { ...headers, ...init.headers } });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { detail?: unknown } | null;
    const detail = body?.detail;
    throw new ExpenseApiError(response.status, detail, messageFor(response.status, detail));
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function getExpense(expenseId: string, actorId?: string): Promise<ExpenseReadDto> {
  return request<ExpenseReadDto>(`/expenses/${encodeURIComponent(expenseId)}`, {}, actorId);
}

export async function postExpense(expense: ExpenseCreateDto, requestId?: string, actorId?: string): Promise<ExpenseReadDto> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    return await request<ExpenseReadDto>("/expenses/", {
      method: "POST", body: JSON.stringify(expense), signal: controller.signal,
      headers: requestId ? { "Idempotency-Key": requestId } : undefined,
    }, actorId);
  } finally { clearTimeout(timeout); }
}

export function updateExpense(expenseId: string, expense: ExpenseCreateDto, revision: string, actorId: string): Promise<ExpenseReadDto> {
  return request<ExpenseReadDto>(`/expenses/${encodeURIComponent(expenseId)}`, {
    method: "PUT", body: JSON.stringify(expense), headers: { "If-Match": `"${revision}"` },
  }, actorId);
}

export function deleteExpense(expenseId: string, actorId?: string, revision?: string | null): Promise<void> {
  return request<void>(`/expenses/${encodeURIComponent(expenseId)}`, { method: "DELETE", headers: revision ? { "If-Match": `"${revision}"` } : undefined }, actorId);
}

export type RefundCreate = { occurred_on: string; note?: string; recipients: { user_id: string; amount: string }[] };
export type Refund = RefundCreate & { id: string; expense_id: string; actor_id: string; amount: string; created_at: string; reductions: RefundCreate['recipients'] };
export function getRefunds(id: string, actorId: string) {
  return request<Refund[]>(`/expenses/${encodeURIComponent(id)}/refunds`, {}, actorId);
}
export async function postRefund(id: string, actorId: string, data: RefundCreate, revision: string, key: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    return await request<Refund>(`/expenses/${encodeURIComponent(id)}/refunds`, {
      method: "POST", body: JSON.stringify(data), signal: controller.signal,
      headers: { "If-Match": `"${revision}"`, "Idempotency-Key": key },
    }, actorId);
  } finally { clearTimeout(timeout); }
}
