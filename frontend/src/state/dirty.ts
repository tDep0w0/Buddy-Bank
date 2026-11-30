export type NavigationDecision = "allow" | "confirm" | "discard";

/** Actor-keyed, form-scoped identity for a stored baseline/current pair. */
export function dirtyKey(actor: string, form: string, key?: string): string {
  return JSON.stringify([actor ?? "", form ?? "", key ?? ""]);
}

/** Structural equality for serializable form/draft values. */
export function isDirty(baseline: unknown, current: unknown): boolean {
  return !equalValues(baseline, current, new WeakMap<object, object>());
}

function equalValues(left: unknown, right: unknown, seen: WeakMap<object, object>): boolean {
  if (Object.is(left, right)) return true;
  if (typeof left !== "object" || typeof right !== "object" || left === null || right === null) {
    return false;
  }

  if (seen.get(left) === right) return true;
  seen.set(left, right);

  if (left instanceof Date || right instanceof Date) {
    return left instanceof Date && right instanceof Date && left.getTime() === right.getTime();
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    return left.every((item, index) => equalValues(item, right[index], seen));
  }
  if (Object.getPrototypeOf(left) !== Object.getPrototypeOf(right)) return false;

  const leftEntries = Object.entries(left).filter(([, value]) => value !== undefined);
  const rightEntries = Object.entries(right).filter(([, value]) => value !== undefined);
  if (leftEntries.length !== rightEntries.length) return false;

  const rightMap = new Map<string, unknown>(rightEntries);
  return leftEntries.every(([key, value]) =>
    rightMap.has(key) && equalValues(value, rightMap.get(key), seen),
  );
}

/** A dirty form requires confirmation before the guard allows removal/discard. */
export function navigationDecision(dirty: boolean, userConfirmed: boolean): NavigationDecision {
  if (!dirty) return "allow";
  return userConfirmed ? "discard" : "confirm";
}
