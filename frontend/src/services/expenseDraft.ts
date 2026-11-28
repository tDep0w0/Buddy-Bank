import type { DraftScope } from "./receiptDrafts";

export type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Namespace = Omit<DraftScope, "formId"> & { expenseId?: string };
type Entry<T> = { version: 1; id: string; savedAt: string; data: T };

/** One recoverable slot per project/account/group/mode/expense. The ID is a
 * compare-and-swap guard against a second mounted form taking over that slot. */
export function expenseDraftSlot<T>(storage: DraftStorage, project: string, scope: Namespace) {
  const key = "buddy-expense:" + JSON.stringify([project, scope.actorId, scope.groupId, scope.mode, scope.expenseId ?? null]);
  const read = (): Entry<T> | null => {
    const wire = storage.getItem(key);
    if (!wire) return null;
    const entry = JSON.parse(wire) as Entry<T>;
    if (entry.version !== 1 || typeof entry.id !== "string" || !entry.data || typeof entry.savedAt !== "string") {
      throw new Error("The local expense draft could not be read.");
    }
    return entry;
  };
  const write = (id: string, data: T) => {
    const previous = read();
    if (previous && previous.id !== id) throw new Error("A different local draft already exists. Reopen this form to restore it.");
    storage.setItem(key, JSON.stringify({ version: 1, id, savedAt: new Date().toISOString(), data } satisfies Entry<T>));
  };
  const discard = (id: string) => {
    if (read()?.id === id) storage.removeItem(key);
  };
  return { read, write, discard };
}
