import type { ReviewItem } from "./receiptDrafts";

/** Pure selection state used by the batch assignment screen. */
export function toggleId(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** Batch assignment resets derived allocations so stale exact amounts never survive. */
export function assignBatch(
  items: ReviewItem[],
  selected: ReadonlySet<string>,
  targets: ReadonlySet<string>,
): ReviewItem[] {
  if (!selected.size || !targets.size) return items;
  return items.map((row) => selected.has(row.id)
    ? { ...row, sharedWith: [...targets], mode: "equal" as const, weights: undefined, allocations: undefined }
    : row);
}

export function needsAllocationWarning(items: ReviewItem[], selected: ReadonlySet<string>) {
  return items.some((row) => selected.has(row.id) && Boolean(row.allocations?.length));
}
