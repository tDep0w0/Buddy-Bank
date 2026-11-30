import {
  ApiClientError,
  apiRequest,
  errorMessage,
  isApiError,
  retryUncertain,
} from "./apiClient";
import type { DebtEdge, PaymentReportItem } from "./finance";
import { formatCents, parseStoredMoneyToCents } from "./money";
import {
  createOrReusePaymentIntent,
  isPaymentMethod,
  paymentRequestBody,
  type PaymentIntent,
  type PaymentMethod,
} from "./paymentForm";

/* ------------------------------------------------------------------ *
 * Legacy applied settlement types (kept for historical record reads).
 * ------------------------------------------------------------------ */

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

function legacyMessageFor(status: number, detail: unknown): string {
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

async function legacyRequest<T>(path: string, init: RequestInit = {}, actor?: string): Promise<T> {
  const { getAuthHeaders, API_URL } = await import("./api");
  const headers = await getAuthHeaders(init.body !== undefined, actor);
  if (!headers.Authorization) {
    throw new SettlementApiError(401, null, legacyMessageFor(401, null));
  }
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { ...headers, ...init.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { detail?: unknown } | null;
    const detail = body?.detail;
    throw new SettlementApiError(response.status, detail, legacyMessageFor(response.status, detail));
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

export function getSettlementHistory(groupId: string, actor?: string): Promise<SettlementDto[]> {
  return legacyRequest<SettlementDto[]>(`/groups/${encodeURIComponent(groupId)}/settlements`, {}, actor)
    .then(parseSettlementHistory);
}

/**
 * Retired write path. Kept only so old tooling receives the API's 410 message;
 * screens must call `reportPayment`, which leaves balances untouched until the
 * recipient confirms.
 */
export async function postSettlement(intent: SettlementIntent, actor?: string): Promise<SettlementDto> {
  const cents = parseStoredMoneyToCents(intent.amount);
  if (cents <= 0) throw new Error("Settlement amount must be positive.");
  const response = await legacyRequest<unknown>(`/groups/${encodeURIComponent(intent.groupId)}/settlements`, {
    method: "POST",
    body: JSON.stringify({
      lender_id: intent.lenderId,
      amount: intent.amount,
      idempotency_key: intent.idempotencyKey,
    }),
  }, actor);
  return parseSettlement(response);
}

/* ------------------------------------------------------------------ *
 * Payment reports: reported payments are pending, never applied.
 * ------------------------------------------------------------------ */

export type SettlementRecord = SettlementDto & {
  status: string;
  financial_effect_applied: boolean;
  group_name?: string | null;
  payment_method: string | null;
  note: string | null;
  occurred_on: string | null;
  confirmed_at: string | null;
  confirmed_by: string | null;
  disputed_at: string | null;
  disputed_by: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  reversal_correction_id: string | null;
};

export type CorrectionRead = {
  id: string;
  group_id: string;
  settlement_id: string;
  requester_id: string;
  approver_id: string | null;
  amount: string;
  reason: string;
  status: string;
  idempotency_key: string;
  created_at: string;
  resolved_at: string | null;
};

const OPTIONAL_TEXT_FIELDS = [
  "group_name", "payment_method", "note", "occurred_on", "confirmed_at", "confirmed_by",
  "disputed_at", "disputed_by", "cancelled_at", "cancelled_by", "reversal_correction_id",
] as const;

function parseSettlementRecord(value: unknown): SettlementRecord {
  const base = parseSettlement(value);
  if (!isRecord(value)) return base as SettlementRecord;
  const record = value as Record<string, unknown>;
  const status = typeof record.status === "string" ? record.status : "applied_legacy";
  const optional = {} as Record<string, string | null>;
  for (const field of OPTIONAL_TEXT_FIELDS) {
    const fieldValue = record[field];
    optional[field] = typeof fieldValue === "string" ? fieldValue : null;
  }
  return {
    ...base,
    status,
    financial_effect_applied: record.financial_effect_applied !== false,
    ...optional,
  } as SettlementRecord;
}

function parseSettlementRecords(value: unknown): SettlementRecord[] {
  if (!Array.isArray(value)) throw new Error("Payment history response must be a list.");
  return value.map(parseSettlementRecord);
}

function parseCorrections(value: unknown): CorrectionRead[] {
  if (!Array.isArray(value)) throw new Error("Correction response must be a list.");
  return value.map((entry) => {
    if (!isRecord(entry)) throw new Error("Correction response is malformed.");
    const fields = [
      "id", "group_id", "settlement_id", "requester_id", "amount", "reason",
      "status", "idempotency_key", "created_at",
    ] as const;
    if (fields.some((field) => typeof entry[field] !== "string")) {
      throw new Error("Correction response is missing required fields.");
    }
    if (!/^\d+\.\d{2}$/.test(entry.amount as string)) {
      throw new Error("Correction amount is not an exact decimal string.");
    }
    return {
      ...entry,
      approver_id: typeof entry.approver_id === "string" ? entry.approver_id : null,
      resolved_at: typeof entry.resolved_at === "string" ? entry.resolved_at : null,
    } as CorrectionRead;
  });
}

export function isPaymentConflict(error: unknown): error is ApiClientError {
  return isApiError(error) && [409, 403, 422].includes(error.status);
}

export function isPaymentOutcomeUncertain(error: unknown): boolean {
  if (error instanceof ApiClientError) {
    return error.status === 0 || error.status === 408 || error.status >= 500;
  }
  return true;
}

export const PAYMENT_TIMEOUT_MS = 20_000;

export function reportPayment(
  intent: PaymentIntent,
  actor: string,
  timeoutMs = PAYMENT_TIMEOUT_MS,
): Promise<SettlementRecord> {
  const cents = parseStoredMoneyToCents(intent.amount);
  if (cents <= 0) throw new Error("The payment amount must be positive.");
  if (!isPaymentMethod(intent.paymentMethod ?? "cash")) {
    throw new Error("Choose how the payment was made.");
  }
  const body = paymentRequestBody({ ...intent, amount: formatCents(cents) });
  return apiRequest<unknown>(
    `/groups/${encodeURIComponent(intent.groupId)}/payment-reports`,
    { actor, method: "POST", body: JSON.stringify(body), timeoutMs },
  ).then(parseSettlementRecord);
}

/** Reuses the exact same idempotency key after an uncertain network outcome. */
export function reportPaymentWithRetry(
  intent: PaymentIntent,
  actor: string,
  options: { retries?: number; timeoutMs?: number } = {},
) {
  return retryUncertain(
    () => reportPayment(intent, actor, options.timeoutMs ?? PAYMENT_TIMEOUT_MS),
    isPaymentOutcomeUncertain,
    options.retries ?? 1,
  );
}

export function confirmPaymentReport(groupId: string, reportId: string, actor: string) {
  return apiRequest<unknown>(
    `/groups/${encodeURIComponent(groupId)}/payment-reports/${encodeURIComponent(reportId)}/confirm`,
    { actor, method: "POST", timeoutMs: PAYMENT_TIMEOUT_MS },
  ).then(parseSettlementRecord);
}

export function disputePaymentReport(groupId: string, reportId: string, actor: string) {
  return apiRequest<unknown>(
    `/groups/${encodeURIComponent(groupId)}/payment-reports/${encodeURIComponent(reportId)}/dispute`,
    { actor, method: "POST", timeoutMs: PAYMENT_TIMEOUT_MS },
  ).then(parseSettlementRecord);
}

export function cancelPaymentReport(groupId: string, reportId: string, actor: string) {
  return apiRequest<unknown>(
    `/groups/${encodeURIComponent(groupId)}/payment-reports/${encodeURIComponent(reportId)}/cancel`,
    { actor, method: "POST", timeoutMs: PAYMENT_TIMEOUT_MS },
  ).then(parseSettlementRecord);
}

export function getPaymentReportHistory(
  groupId: string,
  actor: string,
  status?: string,
) {
  const suffix = status ? `?status=${encodeURIComponent(status)}` : "";
  return apiRequest<unknown>(
    `/groups/${encodeURIComponent(groupId)}/payment-reports${suffix}`,
    { actor },
  ).then(parseSettlementRecords);
}

export function requestCorrection(
  groupId: string,
  settlementId: string,
  reason: string,
  idempotencyKey: string,
  actor: string,
) {
  if (!reason.trim()) throw new Error("Describe what needs to be corrected.");
  return apiRequest<unknown>(
    `/groups/${encodeURIComponent(groupId)}/settlements/${encodeURIComponent(settlementId)}/corrections`,
    {
      actor,
      method: "POST",
      body: JSON.stringify({ reason: reason.trim(), idempotency_key: idempotencyKey }),
      timeoutMs: PAYMENT_TIMEOUT_MS,
    },
  ).then((value) => parseCorrections([value])[0]);
}

export function getCorrections(groupId: string, settlementId: string, actor: string) {
  return apiRequest<unknown>(
    `/groups/${encodeURIComponent(groupId)}/settlements/${encodeURIComponent(settlementId)}/corrections`,
    { actor },
  ).then(parseCorrections);
}

export function approveCorrection(
  groupId: string,
  settlementId: string,
  correctionId: string,
  actor: string,
) {
  return apiRequest<unknown>(
    `/groups/${encodeURIComponent(groupId)}/settlements/${encodeURIComponent(settlementId)}/corrections/${encodeURIComponent(correctionId)}/approve`,
    { actor, method: "POST", timeoutMs: PAYMENT_TIMEOUT_MS },
  ).then((value) => parseCorrections([value])[0]);
}

export function rejectCorrection(
  groupId: string,
  settlementId: string,
  correctionId: string,
  actor: string,
) {
  return apiRequest<unknown>(
    `/groups/${encodeURIComponent(groupId)}/settlements/${encodeURIComponent(settlementId)}/corrections/${encodeURIComponent(correctionId)}/reject`,
    { actor, method: "POST", timeoutMs: PAYMENT_TIMEOUT_MS },
  ).then((value) => parseCorrections([value])[0]);
}

/* ------------------------------------------------------------------ *
 * Permission and status helpers.
 * ------------------------------------------------------------------ */

export function canReportPayment(debt: DebtEdge, actor: string): boolean {
  return debt.can_record && debt.borrower_id === actor && debt.borrower_id !== debt.lender_id;
}

export function canConfirmReport(report: PaymentReportItem, actor: string): boolean {
  return report.status === "reported" && report.can_confirm && report.lender_id === actor;
}

export function canCancelReport(report: PaymentReportItem, actor: string): boolean {
  return report.status === "reported" && report.can_cancel && report.borrower_id === actor;
}

export function isPendingReport(record: SettlementRecord): boolean {
  return record.status === "reported" && !record.financial_effect_applied;
}

export function isConfirmedSettlement(record: SettlementRecord): boolean {
  return record.status === "confirmed" && record.financial_effect_applied;
}

export function canRequestCorrection(
  record: SettlementRecord,
  actor: string,
  corrections: CorrectionRead[] = [],
): boolean {
  if (actor !== record.borrower_id && actor !== record.lender_id) return false;
  if (!record.financial_effect_applied || record.status === "reversed") return false;
  if (["reported", "disputed", "cancelled"].includes(record.status)) return false;
  return !corrections.some((item) =>
    item.settlement_id === record.id && ["pending", "approved"].includes(item.status));
}

export function canResolveCorrection(
  correction: CorrectionRead,
  record: SettlementRecord,
  actor: string,
): boolean {
  return correction.status === "pending" &&
    correction.requester_id !== actor &&
    (actor === record.borrower_id || actor === record.lender_id);
}

export function correctionReversalLabel(record: SettlementRecord): string {
  return record.reversal_correction_id ? "Reversed by an approved correction" : "Applied payment";
}

export function paymentStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    reported: "Pending confirmation",
    confirmed: "Confirmed",
    disputed: "Disputed",
    cancelled: "Cancelled",
    reversed: "Reversed",
    applied_legacy: "Legacy record",
  };
  return labels[status] ?? status.replace(/_/g, " ");
}

export function describeApiError(error: unknown): string {
  if (error instanceof ApiClientError || error instanceof SettlementApiError) return error.message;
  return errorMessage(0, null, error instanceof Error ? error.message : "Unable to complete the request.");
}

export { createOrReusePaymentIntent };
export type { PaymentIntent, PaymentMethod };
