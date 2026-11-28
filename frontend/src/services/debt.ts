import { apiRequest } from "./apiClient";
import type { DebtEdge } from "./finance";

export type OutstandingDebt = DebtEdge;
export type LegacyPaidDebt = {
  group_id: string;
  borrower_id: string;
  lender_id: string;
  amount: string;
  borrower_name: string;
  lender_name: string;
  created_at: string;
};

/** Authorized, per-group unpaid debts. Never read from mutable client tables. */
export function getDebts(groupId: string, actor: string) {
  return apiRequest<OutstandingDebt[]>(`/groups/${encodeURIComponent(groupId)}/debts`, { actor });
}

/** Legacy applied settlements are the only paid debt history the API exposes. */
export async function getLegacyPaidDebts(groupId: string, actor: string): Promise<LegacyPaidDebt[]> {
  const settlements = await apiRequest<LegacyPaidDebt[]>(
    `/groups/${encodeURIComponent(groupId)}/settlements`,
    { actor },
  );
  return settlements.filter((row) => typeof row.amount === "string");
}
