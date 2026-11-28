import type { ExpenseReadDto } from "../types/expenseApi";
import type { ReviewItem } from "./receiptDrafts";
import { allocateEvenly, formatCents, parseStoredMoneyToCents, validateAllocations } from "./money";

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
      sharedWith: item.splits.map((split) => split.user_id),
      allocations: item.splits.map((split) => ({ user_id: split.user_id, amount_cents: parseStoredMoneyToCents(split.amount) })),
    })),
  };
}

export function itemAllocations(item: ReviewItem) {
  return item.allocations ?? allocateEvenly(item.priceCents, item.sharedWith);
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
