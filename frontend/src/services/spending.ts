import { formatCents, parseStoredMoneyToCents } from "./money";

export type SpendingPayer = {
  userId?: string;
  user_id?: string;
  amount: string;
  isActor?: boolean;
};

export type SpendingExpenseRefund = { amount: string };

export type SpendingExpense = {
  id: string;
  group_id?: string;
  groupId?: string;
  createdAt?: string;
  /** Gross expense amount from a complete, authorized expense projection. */
  amount?: string | null;
  /** Actor's allocated share; falls back to `amount` when not provided. */
  allocated?: string | null;
  payer_id?: string | null;
  payers?: readonly SpendingPayer[];
  refunds?: readonly SpendingExpenseRefund[];
  refunded_amount?: string | null;
  paid_by_actor?: boolean;
  kind?: string;
  type?: string;
  event_type?: string;
  is_transfer?: boolean;
};

export type SpendingMembership = {
  group_id: string;
  expense: string;
};

export type SpendingRefund = {
  id: string;
  amount: string;
  group_id?: string;
  expense_id?: string;
  kind?: string;
  type?: string;
};

export type SpendingInput = {
  /** A truncated fetch must never produce a displayed total. */
  complete: boolean;
  actorId?: string;
  memberships?: readonly SpendingMembership[];
  expenses?: readonly SpendingExpense[];
  refunds?: readonly SpendingRefund[];
};

export type SpendingGroupBreakdown = {
  groupId: string;
  allocatedCents: number;
  paidCents: number;
  refundedCents: number;
  groupCents: number;
};

export type SpendingSummary = {
  allocatedCents: number;
  paidCents: number;
  refundedCents: number;
  groupCents: number;
  /** Alias used by the Spending screen for gross group spend. */
  groupSpendCents: number;
  byGroup: SpendingGroupBreakdown[];
  allocatedLabel: string;
  paidLabel: string;
  refundedLabel: string;
  groupLabel: string;
  groupSpendLabel: string;
};

function hasTransferMarker(row: {
  kind?: string;
  type?: string;
  event_type?: string;
  is_transfer?: boolean;
}): boolean {
  const marker = [row.kind, row.type, row.event_type]
    .filter((value): value is string => typeof value === "string")
    .join(" ")
    .toLowerCase();
  return row.is_transfer === true || /transfer|settlement|applied_legacy|payment_/.test(marker);
}

function cents(value: unknown, required: boolean): number {
  if (value === undefined || value === null) {
    if (required) throw new Error("A complete spending projection requires an exact amount.");
    return 0;
  }
  if (typeof value !== "string") throw new Error("Stored monetary value is not cent-precise.");
  return parseStoredMoneyToCents(value);
}

function expenseGroupId(expense: SpendingExpense): string {
  if (typeof expense.group_id === "string" && expense.group_id.trim()) return expense.group_id;
  if (typeof expense.groupId === "string" && expense.groupId.trim()) return expense.groupId;
  return "unassigned";
}

function groupBucket(
  buckets: Map<string, SpendingGroupBreakdown>,
  groupId: string,
): SpendingGroupBreakdown {
  const existing = buckets.get(groupId);
  if (existing) return existing;
  const created: SpendingGroupBreakdown = {
    groupId,
    allocatedCents: 0,
    paidCents: 0,
    refundedCents: 0,
    groupCents: 0,
  };
  buckets.set(groupId, created);
  return created;
}

/**
 * Sums only complete projections. Transfers and settlement rows are excluded
 * from every total; refunds come from the full refund page set, never from a
 * partial expense page.
 */
export function spendingSummary(input: SpendingInput): SpendingSummary | null {
  if (!input || input.complete !== true) return null;

  const memberships = Array.isArray(input.memberships) ? input.memberships : [];
  const expenses = Array.isArray(input.expenses) ? input.expenses : [];
  const refunds = input.refunds === undefined ? null : Array.isArray(input.refunds) ? input.refunds : [];
  const actorId = typeof input.actorId === "string" ? input.actorId : null;
  const buckets = new Map<string, SpendingGroupBreakdown>();

  const excludedExpenseIds = new Set<string>();
  let groupCents = 0;
  let paidCents = 0;
  for (const expense of expenses) {
    if (!expense || hasTransferMarker(expense)) {
      if (expense && typeof expense.id === "string") excludedExpenseIds.add(expense.id);
      continue;
    }
    const groupId = expenseGroupId(expense);
    const gross = cents(expense.amount, false);
    const bucket = groupBucket(buckets, groupId);
    bucket.groupCents += gross;
    groupCents += gross;
    if (expense.payers?.length) {
      for (const payer of expense.payers) {
        if (!payer) continue;
        const payerId = payer.userId ?? payer.user_id;
        const isActorPayer = actorId !== null
          ? payerId === actorId
          : payer.isActor === true || expense.payers.length === 1;
        if (!isActorPayer) continue;
        const paid = cents(payer.amount, true);
        bucket.paidCents += paid;
        paidCents += paid;
      }
    } else {
      const isPayer =
        expense.paid_by_actor === true ||
        (actorId !== null && expense.payer_id === actorId);
      if (isPayer) {
        bucket.paidCents += gross;
        paidCents += gross;
      }
    }
  }

  let allocatedCents = 0;
  if (memberships.length > 0 || Array.isArray(input.memberships)) {
    for (const membership of memberships) {
      if (!membership) continue;
      const groupId = typeof membership.group_id === "string" ? membership.group_id : "unassigned";
      const share = cents(membership.expense, true);
      groupBucket(buckets, groupId).allocatedCents += share;
      allocatedCents += share;
    }
  } else {
    for (const expense of expenses) {
      if (!expense || hasTransferMarker(expense)) continue;
      const groupId = expenseGroupId(expense);
      const share = cents(expense.allocated ?? expense.amount, false);
      groupBucket(buckets, groupId).allocatedCents += share;
      allocatedCents += share;
    }
  }

  let refundedCents = 0;
  if (refunds !== null) {
    for (const refund of refunds) {
      if (!refund || hasTransferMarker(refund)) continue;
      if (typeof refund.expense_id === "string" && excludedExpenseIds.has(refund.expense_id)) continue;
      const groupId = typeof refund.group_id === "string" ? refund.group_id : "unassigned";
      const amount = cents(refund.amount, true);
      groupBucket(buckets, groupId).refundedCents += amount;
      refundedCents += amount;
    }
  } else {
    for (const expense of expenses) {
      if (!expense || hasTransferMarker(expense)) continue;
      const groupId = expenseGroupId(expense);
      if (expense.refunds?.length) {
        for (const refund of expense.refunds) {
          if (!refund) continue;
          const amount = cents(refund.amount, true);
          groupBucket(buckets, groupId).refundedCents += amount;
          refundedCents += amount;
        }
        continue;
      }
      if (expense.refunded_amount === undefined || expense.refunded_amount === null) continue;
      const amount = cents(expense.refunded_amount, true);
      groupBucket(buckets, groupId).refundedCents += amount;
      refundedCents += amount;
    }
  }

  const byGroup = [...buckets.values()].map((bucket) => ({ ...bucket }));
  return {
    allocatedCents,
    paidCents,
    refundedCents,
    groupCents,
    groupSpendCents: groupCents,
    byGroup,
    allocatedLabel: `$${formatCents(allocatedCents)}`,
    paidLabel: `$${formatCents(paidCents)}`,
    refundedLabel: `$${formatCents(refundedCents)}`,
    groupLabel: `$${formatCents(groupCents)}`,
    groupSpendLabel: `$${formatCents(groupCents)}`,
  };
}
