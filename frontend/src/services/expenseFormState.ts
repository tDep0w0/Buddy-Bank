import type { ExpenseReadDto } from "../types/expenseApi";
import type { ReviewItem } from "./receiptDrafts";
import { allocationFor } from "./itemAllocation";
import { formatCents, parseStoredMoneyToCents, validateAllocations } from "./money";

type Member = { id: string; name: string; avatar?: string };
type Participant = Member & { included: boolean; amountText: string };

/** Keep editable values on refocus. New members aren't silently charged. */
export function refreshParticipants(
  current: Participant[], members: Member[], firstLoad: boolean,
): Participant[] {
  const old = new Map(current.map((member) => [member.id, member]));
  const activeIds = new Set(members.map((member) => member.id));
  const active = members.map((member) => ({
    ...member,
    included: old.get(member.id)?.included ?? firstLoad,
    amountText: old.get(member.id)?.amountText ?? "",
  }));
  // Preserve an allocation to a departed member so it cannot be silently
  // reallocated. The form requires an explicit selection change before save.
  return [...active, ...current.filter((member) => !activeIds.has(member.id))];
}

export function canManageExpense(creator: string | null | undefined, actor: string | null | undefined) {
  return Boolean(creator && actor && creator === actor);
}

export function historicalParticipantsActive(expense: Pick<ExpenseReadDto, "payer_id" | "payers" | "splits" | "items">, active: ReadonlySet<string>) {
  return active.has(expense.payer_id) && (!expense.payers || expense.payers.every((p) => active.has(p.user_id))) && expense.splits.every((split) => active.has(split.user_id)) &&
    expense.items.every((item) => item.splits.every((split) => active.has(split.user_id)));
}

export function hydrateExpense(expense: ExpenseReadDto) {
  return {
    merchant: expense.merchant ?? null,
    structured: expense.receipt_summary ? {
      merchant: expense.merchant ?? null,
      location: null,
      occurredOn: expense.occurred_on ?? null,
      dateStatus: expense.occurred_on ? "known" as const : "unknown" as const,
      warnings: [],
    } : null,
    totals: expense.receipt_summary ? {
      subtotalCents: parseStoredMoneyToCents(expense.receipt_summary.subtotal), taxCents: parseStoredMoneyToCents(expense.receipt_summary.tax),
      tipCents: parseStoredMoneyToCents(expense.receipt_summary.tip), feesCents: parseStoredMoneyToCents(expense.receipt_summary.fees),
      discountCents: parseStoredMoneyToCents(expense.receipt_summary.discount),
      extractedTotalCents: expense.receipt_summary.extracted_total ? parseStoredMoneyToCents(expense.receipt_summary.extracted_total) : null,
      confirmedTotalCents: parseStoredMoneyToCents(expense.receipt_summary.confirmed_total), currency: "USD" as const, source: expense.receipt_summary.source,
    } : null,
    amount: formatCents(parseStoredMoneyToCents(expense.amount)),
    description: expense.description,
    occurredOn: expense.occurred_on ?? null,
    payer: expense.payer_id,
    payers: expense.payers ?? [{ user_id: expense.payer_id, amount: expense.amount }],
    allocationRule: expense.allocation_rule,
    category: expense.category === "fd" ? "food" : expense.category,
    receiptPath: expense.receipt_image_url ?? undefined,
    participants: expense.splits.map((split) => ({
      id: split.user_id, name: "Group member", included: true,
      amountText: formatCents(parseStoredMoneyToCents(split.amount)),
    })),
    items: expense.items.map((item): ReviewItem => ({
      id: item.id, name: item.name, priceCents: parseStoredMoneyToCents(item.price),
      mode: item.allocation_rule?.mode ?? "exact", weights: item.allocation_rule?.weights,
      quantity: item.line_detail?.quantity ?? null,
      unitPriceCents: item.line_detail?.unit_price ? parseStoredMoneyToCents(item.line_detail.unit_price) : null,
      lineTotalCents: item.line_detail?.line_total ? parseStoredMoneyToCents(item.line_detail.line_total) : null,
      discountCents: item.line_detail?.discount ? parseStoredMoneyToCents(item.line_detail.discount) : null,
      sharedWith: item.splits.map((split) => split.user_id),
      allocations: item.splits.map((split) => ({ user_id: split.user_id, amount_cents: parseStoredMoneyToCents(split.amount) })),
    })),
  };
}

export function itemAllocations(item: ReviewItem) {
  return allocationFor(item);
}

export function isValidReviewItem(item: ReviewItem) {
  try {
    const rows = itemAllocations(item);
    validateAllocations(item.priceCents, rows);
    return Boolean(item.name.trim()) && rows.length === item.sharedWith.length && rows.every((r) => item.sharedWith.includes(r.user_id));
  } catch {
    return false;
  }
}
