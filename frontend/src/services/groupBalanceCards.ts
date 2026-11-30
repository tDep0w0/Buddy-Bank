import type { SharedGroup } from "./finance";
import { formatCents, parseStoredMoneyToCents } from "./money";

/** Structural group summary; money fields must be exact stored decimals. */
export type BalanceSummary = Pick<SharedGroup, "id" | "name" | "you_owe" | "owed_to_you"> &
  Partial<Pick<SharedGroup, "image_url" | "archived" | "membership" | "direct">> & {
    archived_at?: string | null;
    active?: boolean;
  };

export type BalanceDebt = {
  group_id: string;
  legacy?: boolean;
  status?: string;
  amount?: string;
  can_record?: boolean;
};

export type BalanceStatus = "settled" | "you_owe" | "owed_to_you" | "both";

export type BalanceCard = {
  id: string;
  groupId: string;
  name: string;
  label: string;
  archived: boolean;
  direct: boolean;
  youOweCents: number;
  owedToYouCents: number;
  amountCents: number;
  amountLabel: string;
  status: BalanceStatus;
  /** Text label for accessible status; never color-only. */
  statusLabel: string;
  /** Alias for callers that render one accessible status string. */
  text: string;
  youOweLabel: string;
  owedToYouLabel: string;
  legacyHistory: boolean;
  historyLabel: string | null;
};

function archived(row: BalanceSummary): boolean {
  const archivedAt = row.archived_at;
  return (
    row.archived === true ||
    row.membership === "historical" ||
    row.active === false ||
    (typeof archivedAt === "string" && archivedAt.trim().length > 0)
  );
}

function labelFor(row: BalanceSummary, isArchived: boolean, isDirect: boolean): string {
  const name = typeof row.name === "string" && row.name.trim() ? row.name.trim() : "Group";
  const tags = [isArchived ? "Archived" : "", isDirect ? "Direct" : ""].filter(Boolean);
  return tags.length ? `${name} (${tags.join(", ")})` : name;
}

function statusFor(youOweCents: number, owedToYouCents: number) {
  if (youOweCents === 0 && owedToYouCents === 0) {
    return {
      status: "settled" as const,
      amountCents: 0,
      statusLabel: "Settled up",
    };
  }
  if (youOweCents > 0 && owedToYouCents === 0) {
    return {
      status: "you_owe" as const,
      amountCents: youOweCents,
      statusLabel: `You owe $${formatCents(youOweCents)}`,
    };
  }
  if (owedToYouCents > 0 && youOweCents === 0) {
    return {
      status: "owed_to_you" as const,
      amountCents: owedToYouCents,
      statusLabel: `Owed to you $${formatCents(owedToYouCents)}`,
    };
  }
  return {
    status: "both" as const,
    amountCents: youOweCents + owedToYouCents,
    statusLabel: `You owe $${formatCents(youOweCents)}; owed to you $${formatCents(owedToYouCents)}`,
  };
}

/**
 * Gross, per-group balance cards. Amounts are never netted across groups;
 * legacy/paid debt history is labelled but never added to a balance.
 */
export function balanceCards(
  summaries: readonly BalanceSummary[],
  debts: readonly BalanceDebt[] = [],
): BalanceCard[] {
  const debtHistory = new Map<string, boolean>();
  for (const debt of Array.isArray(debts) ? debts : []) {
    if (!debt || typeof debt.group_id !== "string") continue;
    // The amount is validated so malformed stored money is never coerced, but
    // it is deliberately not applied: transfers are not spending balances.
    if (debt.amount !== undefined && debt.amount !== null) {
      parseStoredMoneyToCents(debt.amount);
    }
    const legacy =
      debt.legacy === true ||
      debt.status === "applied_legacy" ||
      debt.status === "paid_legacy";
    debtHistory.set(debt.group_id, (debtHistory.get(debt.group_id) ?? false) || legacy);
  }

  const cards = new Map<string, BalanceCard>();
  for (const summary of Array.isArray(summaries) ? summaries : []) {
    if (!summary || typeof summary.id !== "string" || !summary.id.trim()) continue;
    const youOweCents = parseStoredMoneyToCents(summary.you_owe);
    const owedToYouCents = parseStoredMoneyToCents(summary.owed_to_you);
    const isArchived = archived(summary);
    const isDirect = summary.direct === true;
    const existing = cards.get(summary.id);
    if (existing) {
      existing.archived = existing.archived || isArchived;
      existing.direct = existing.direct || isDirect;
      existing.label = labelFor(summary, existing.archived, existing.direct);
      continue;
    }
    const derived = statusFor(youOweCents, owedToYouCents);
    const legacyHistory = debtHistory.get(summary.id) === true;
    cards.set(summary.id, {
      id: summary.id,
      groupId: summary.id,
      name: typeof summary.name === "string" ? summary.name : "Group",
      label: labelFor(summary, isArchived, isDirect),
      archived: isArchived,
      direct: isDirect,
      youOweCents,
      owedToYouCents,
      ...derived,
      text: derived.statusLabel,
      amountLabel:
        derived.status === "settled" ? "Settled up" : `$${formatCents(derived.amountCents)}`,
      youOweLabel: `$${formatCents(youOweCents)}`,
      owedToYouLabel: `$${formatCents(owedToYouCents)}`,
      legacyHistory,
      historyLabel: legacyHistory ? "Legacy payment history (not confirmed)" : null,
    });
  }
  return [...cards.values()];
}
