import { allocateEvenly, allocateWeighted } from "./money";
import type { ReviewItem } from "./receiptDrafts";

/** Canonical exact-cent allocation for every supported per-item method. */
export function allocationFor(item: ReviewItem) {
  if (item.mode === "exact" && item.allocations) return item.allocations;
  if (item.mode && item.mode !== "exact") {
    const weights = Object.fromEntries(item.sharedWith.map((id) => [id, item.weights?.[id] ?? 1]));
    return allocateWeighted(item.priceCents, weights);
  }
  return item.allocations ?? allocateEvenly(item.priceCents, item.sharedWith);
}
