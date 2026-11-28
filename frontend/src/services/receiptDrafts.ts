export type ReviewItem = {
  id: string;
  name: string;
  priceCents: number;
  sharedWith: string[];
  mode?: "equal" | "percentage" | "shares" | "quantity" | "exact";
  weights?: Record<string, number>;
  quantity?: number | null;
  unitPriceCents?: number | null;
  lineTotalCents?: number | null;
  discountCents?: number | null;
  allocations?: { user_id: string; amount_cents: number }[];
};
export type ReviewMember = { id: string; name: string };
export type DraftScope = { actorId: string; groupId: string; formId: string } & (
  | { mode: "create" }
  | { mode: "edit"; expenseId: string }
);

export type ReceiptTotals = {
  subtotalCents: number;
  taxCents: number;
  tipCents: number;
  feesCents: number;
  discountCents: number;
  extractedTotalCents: number | null;
  confirmedTotalCents: number;
  currency: "USD";
  source: "manual" | "scan";
};

export type StructuredReceipt = {
  merchant: string | null;
  location: string | null;
  occurredOn: string | null;
  dateStatus: "known" | "unknown" | "ambiguous";
  warnings: string[];
};

export type ReviewDraft = {
  scope: DraftScope;
  items: ReviewItem[];
  members: ReviewMember[];
  receiptPath: string;
  confirmed: boolean;
  totals?: ReceiptTotals | null;
  structured?: StructuredReceipt | null;
};

export function createReceiptDraftStore() {
  const drafts = new Map<string, ReviewDraft>();
  const listeners = new Set<() => void>();
  let actor: string | null = null;
  const emit = () => listeners.forEach((listener) => listener());
  const get = (id: string) => drafts.get(id);
  const drop = (id: string) => { if (drafts.delete(id)) emit(); };

  return {
    get,
    getActor: () => actor,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    setActor(next: string | null) {
      if (next === actor) return;
      actor = next;
      drafts.clear();
      emit();
    },
    open(id: string, draft: Omit<ReviewDraft, "confirmed">) {
      if (actor !== draft.scope.actorId || drafts.has(id)) return false;
      drafts.set(id, {
        ...draft,
        items: draft.items.map((item) => ({
          ...item,
          sharedWith: [...item.sharedWith],
          weights: item.weights ? { ...item.weights } : undefined,
          allocations: item.allocations?.map((row) => ({ ...row })),
        })),
        totals: draft.totals ? { ...draft.totals } : null,
        structured: draft.structured
          ? { ...draft.structured, warnings: [...draft.structured.warnings] }
          : null,
        confirmed: false,
      });
      emit();
      return true;
    },
    changeItems(id: string, update: (items: ReviewItem[]) => ReviewItem[]) {
      const draft = get(id);
      if (!draft || draft.confirmed) return;
      drafts.set(id, { ...draft, items: update(draft.items) });
      emit();
    },
    changeTotals(id: string, update: (totals: ReceiptTotals) => ReceiptTotals) {
      const draft = get(id);
      if (!draft || draft.confirmed || !draft.totals) return;
      drafts.set(id, { ...draft, totals: update(draft.totals) });
      emit();
    },
    changeStructured(id: string, update: (structured: StructuredReceipt) => StructuredReceipt) {
      const draft = get(id);
      if (!draft || draft.confirmed || !draft.structured) return;
      drafts.set(id, { ...draft, structured: update(draft.structured) });
      emit();
    },
    confirm(id: string) {
      const draft = get(id);
      if (!draft || draft.confirmed) return false;
      drafts.set(id, { ...draft, confirmed: true });
      emit();
      return true;
    },
    take(id: string, scope: DraftScope) {
      const draft = get(id);
      if (!draft) return undefined;
      const s = draft.scope;
      if (s.actorId !== scope.actorId || s.formId !== scope.formId ||
          s.groupId !== scope.groupId || s.mode !== scope.mode ||
          (s.mode === "edit" && (scope.mode !== "edit" || s.expenseId !== scope.expenseId))) return undefined;
      // A back gesture discards the working copy, not the previously confirmed items.
      drop(id);
      return draft.confirmed ? draft : undefined;
    },
    dropForm(formId: string) {
      let changed = false;
      for (const [id, { scope }] of drafts) {
        if (scope.formId === formId) changed = drafts.delete(id) || changed;
      }
      if (changed) emit();
    },
  };
}
