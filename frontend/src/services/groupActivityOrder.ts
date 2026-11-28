/** Minimal structural shape required to order an activity row. */
export type SortableActivity = {
  id: string;
  created_at: string;
};

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function descending(first: string, second: string): number {
  if (first === second) return 0;
  return first > second ? -1 : 1;
}

/**
 * `created_at DESC, id DESC`. Rows that tie on both keys keep their original
 * relative order, so a merge is deterministic even for duplicate timestamps.
 */
export function sortActivity<T extends SortableActivity>(items: readonly T[]): T[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((item, index) => ({ item, index }))
    .sort((left, right) => {
      const created = descending(text(left.item.created_at), text(right.item.created_at));
      if (created !== 0) return created;
      const id = descending(text(left.item.id), text(right.item.id));
      return id !== 0 ? id : left.index - right.index;
    })
    .map(({ item }) => item);
}

/**
 * Flattens paged activity into one ordered list, keyed by durable event id.
 * A newer revision of the same id replaces a stale one. No group filtering is
 * performed: callers must pass an already authorized, group-scoped page set.
 */
export function mergeActivityPages<T extends SortableActivity>(
  pages: readonly (readonly T[])[],
): T[] {
  if (!Array.isArray(pages)) return [];
  const byId = new Map<string, T>();
  for (const page of pages) {
    if (!Array.isArray(page)) continue;
    for (const item of page) {
      const id = text(item?.id);
      if (!id) continue;
      const current = byId.get(id);
      if (!current || text(item.created_at) > text(current.created_at)) {
        byId.set(id, item);
      }
    }
  }
  return sortActivity([...byId.values()]);
}
