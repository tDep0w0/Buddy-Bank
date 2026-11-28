import { API_URL, getAuthHeaders } from "./api";
import { parseStoredMoneyToCents } from "./money";

export type SettlementDto = {
  id: string;
  group_id: string;
  borrower_id: string;
  lender_id: string;
  amount: string;
  recorded_by: string;
  idempotency_key: string;
  created_at: string;
};

export type SettlementIntent = {
  groupId: string;
  lenderId: string;
  amount: string;
  idempotencyKey: string;
};

export class SettlementApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly detail: unknown,
    message: string,
  ) {
    super(message);
    this.name = "SettlementApiError";
  }
}

function messageFor(status: number, detail: unknown): string {
  if (status === 401) return "Your session expired. Sign in again to continue.";
  if (status === 403) return typeof detail === "string" ? detail : "Only the borrower can record this settlement.";
  if (status === 404) return "This group's settlement history is unavailable.";
  if (status === 409) return typeof detail === "string" ? detail : "This debt changed. Current debts have been refreshed.";
  if (status === 422) return typeof detail === "string" ? detail : "The settlement request is invalid.";
  if (status === 503) return "Authentication is temporarily unavailable. Retry this request.";
  return "Settlement request failed. Retry using the same request key.";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseSettlement(value: unknown): SettlementDto {
  if (!isRecord(value)) throw new Error("Settlement response is malformed.");
  const stringFields = [
    "id", "group_id", "borrower_id", "lender_id", "amount",
    "recorded_by", "idempotency_key", "created_at",
  ] as const;
  if (stringFields.some((field) => typeof value[field] !== "string")) {
    throw new Error("Settlement response is missing required fields.");
  }
  const amount = value.amount as string;
  if (!/^\d+\.\d{2}$/.test(amount) || parseStoredMoneyToCents(amount) <= 0) {
    throw new Error("Settlement response amount is not an exact positive decimal string.");
  }
  if (Number.isNaN(Date.parse(value.created_at as string))) {
    throw new Error("Settlement response timestamp is invalid.");
  }
  return value as SettlementDto;
}

export function parseSettlementHistory(value: unknown): SettlementDto[] {
  if (!Array.isArray(value)) throw new Error("Settlement history response must be a list.");
  return value.map(parseSettlement);
}

async function request<T>(path: string, init: RequestInit = {}, actor?: string): Promise<T> {
  const headers = await getAuthHeaders(init.body !== undefined, actor);
  if (!headers.Authorization) {
    throw new SettlementApiError(401, null, messageFor(401, null));
  }
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { ...headers, ...init.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { detail?: unknown } | null;
    const detail = body?.detail;
    throw new SettlementApiError(response.status, detail, messageFor(response.status, detail));
  }
  return response.json() as Promise<T>;
}

export function canRecordSettlement(
  debt: { borrower_id: string; lender_id: string },
  currentUserId: string,
): boolean {
  return debt.borrower_id === currentUserId && debt.borrower_id !== debt.lender_id;
}

export function createOrReuseSettlementIntent(
  current: SettlementIntent | null,
  groupId: string,
  lenderId: string,
  amount: string,
  createUuid: () => string,
): SettlementIntent {
  if (
    current?.groupId === groupId &&
    current.lenderId === lenderId &&
    current.amount === amount
  ) {
    return current;
  }
  return { groupId, lenderId, amount, idempotencyKey: createUuid() };
}

export function isSettlementConflict(error: unknown): error is SettlementApiError {
  return error instanceof SettlementApiError && error.status === 409;
}

export function isSettlementOutcomeUncertain(error: unknown): boolean {
  return !(error instanceof SettlementApiError) || error.status >= 500;
}

export async function getSettlementHistory(groupId: string, actor?: string): Promise<SettlementDto[]> {
  const response = await request<unknown>(`/groups/${encodeURIComponent(groupId)}/settlements`, {}, actor);
  return parseSettlementHistory(response);
}

export async function postSettlement(intent: SettlementIntent, actor?: string): Promise<SettlementDto> {
  const cents = parseStoredMoneyToCents(intent.amount);
  if (cents <= 0) throw new Error("Settlement amount must be positive.");
  const response = await request<unknown>(`/groups/${encodeURIComponent(intent.groupId)}/settlements`, {
    method: "POST",
    body: JSON.stringify({
      lender_id: intent.lenderId,
      amount: intent.amount,
      idempotency_key: intent.idempotencyKey,
    }),
  }, actor);
  return parseSettlement(response);
}
