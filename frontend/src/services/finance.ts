import { apiRequest } from "./apiClient";
import type { ActivityRead } from "./activity";
import { formatCents, parseStoredMoneyToCents } from "./money";

export type { ActivityRead } from "./activity";

export type Person = {
  id: string;
  realname: string;
  username: string;
  image_url: string | null;
};

export type SharedGroup = {
  id: string;
  name: string;
  image_url: string | null;
  archived: boolean;
  membership: "active" | "historical";
  direct: boolean;
  you_owe: string;
  owed_to_you: string;
};

export type FinancialSummary = {
  you_owe: string;
  owed_to_you: string;
  net: string;
  groups: SharedGroup[];
};

export type FriendSummary = Person & {
  status: string;
  you_owe: string;
  owed_to_you: string;
  groups: SharedGroup[];
};

export type DebtEdge = {
  group_id: string;
  group_name: string;
  borrower_id: string;
  lender_id: string;
  borrower_name: string;
  lender_name: string;
  amount: string;
  can_record: boolean;
  legacy: boolean;
};

export type FriendDetail = {
  friend: Person;
  friendship_status: string;
  you_owe: string;
  owed_to_you: string;
  net: string;
  groups: SharedGroup[];
  debts: DebtEdge[];
};

export type PaymentReportItem = {
  id: string;
  group_id: string;
  group_name: string;
  borrower_id: string;
  borrower_name: string;
  lender_id: string;
  lender_name: string;
  amount: string;
  status: string;
  payment_method: string | null;
  note: string | null;
  occurred_on: string | null;
  created_at: string;
  can_confirm: boolean;
  can_cancel: boolean;
};

export function getFinancialSummary(actor: string, signal?: AbortSignal) {
  return apiRequest<FinancialSummary>("/friends/summary", { actor, signal });
}

export function getFriendFinancialSummary(actor: string, signal?: AbortSignal) {
  return apiRequest<FriendSummary[]>("/friends/financial-summary", { actor, signal });
}

export function getPaymentReports(
  direction: "incoming" | "outgoing",
  actor: string,
  signal?: AbortSignal,
) {
  return apiRequest<PaymentReportItem[]>(`/finance/payment-reports/${direction}`, { actor, signal });
}

export function getActivity(
  actor: string,
  options: { limit?: number; cursor?: string; signal?: AbortSignal } = {},
) {
  const params = new URLSearchParams();
  if (options.limit) params.set("limit", String(options.limit));
  if (options.cursor) params.set("cursor", options.cursor);
  const suffix = params.toString();
  return apiRequest<ActivityRead[]>(`/finance/activity${suffix ? `?${suffix}` : ""}`, {
    actor,
    signal: options.signal,
  });
}

export function getFriendActivity(
  friendId: string,
  actor: string,
  options: { limit?: number; signal?: AbortSignal } = {},
) {
  const params = new URLSearchParams();
  if (options.limit) params.set("limit", String(options.limit));
  const suffix = params.toString();
  return apiRequest<ActivityRead[]>(
    `/friends/${encodeURIComponent(friendId)}/activity${suffix ? `?${suffix}` : ""}`,
    { actor, signal: options.signal },
  );
}

export function getGroupActivity(
  groupId: string,
  actor: string,
  options: { limit?: number; cursor?: string; signal?: AbortSignal } = {},
) {
  const params = new URLSearchParams();
  if (options.limit) params.set("limit", String(options.limit));
  if (options.cursor) params.set("cursor", options.cursor);
  const suffix = params.toString();
  return apiRequest<ActivityRead[]>(
    `/groups/${encodeURIComponent(groupId)}/activity${suffix ? `?${suffix}` : ""}`,
    { actor, signal: options.signal },
  );
}

/** Reported payments are reservations, not applied balance changes. */
export function pendingReportCents(reports: PaymentReportItem[], groupId?: string, lenderId?: string, borrowerId?: string) {
  return reports.reduce((sum, report) => {
    if (report.status !== "reported") return sum;
    if (groupId && report.group_id !== groupId) return sum;
    if (lenderId && report.lender_id !== lenderId) return sum;
    if (borrowerId && report.borrower_id !== borrowerId) return sum;
    return sum + parseStoredMoneyToCents(report.amount);
  }, 0);
}

export function summarizeFinancialActivity(summary: FinancialSummary, reports: PaymentReportItem[]) {
  const pendingCents = pendingReportCents(reports);
  return {
    youOweCents: parseStoredMoneyToCents(summary.you_owe),
    owedToYouCents: parseStoredMoneyToCents(summary.owed_to_you),
    netCents: parseStoredMoneyToCents(summary.net),
    pendingCents,
    netLabel: `$${formatCents(parseStoredMoneyToCents(summary.net))}`,
  };
}
