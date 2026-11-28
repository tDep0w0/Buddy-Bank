import { describe, expect, it } from "vitest";
import { createReceiptDraftStore, type DraftScope } from "./receiptDrafts";
import { refreshParticipants } from "./expenseFormState";

const scope = { actorId: "a", groupId: "g", formId: "f", mode: "create" } as const;
const item = { id: "i", name: "Lunch", priceCents: 1500, sharedWith: ["a"] };
const draft = { scope, items: [item], members: [{ id: "a", name: "Alice" }], receiptPath: "" };

describe("receipt review working copies", () => {
  it("only transfers a confirmed draft to its originating form exactly once", () => {
    const store = createReceiptDraftStore();
    store.setActor("a");
    expect(store.open("review", draft)).toBe(true);
    store.confirm("review");
    for (const wrong of [{ ...scope, groupId: "other" }, { ...scope, formId: "other" }, { ...scope, actorId: "b" }, { ...scope, mode: "edit", expenseId: "x" }] satisfies DraftScope[]) {
      expect(store.take("review", wrong)).toBeUndefined();
    }
    expect(store.take("review", scope)?.items).toEqual([item]);
    expect(store.take("review", scope)).toBeUndefined();
  });

  it("separates expenses in edit mode and rejects stale callbacks after logout", () => {
    const store = createReceiptDraftStore();
    const editScope = { ...scope, mode: "edit", expenseId: "one" } as const;
    store.setActor("a");
    store.open("old", { ...draft, scope: editScope });
    store.confirm("old");
    expect(store.take("old", { ...editScope, expenseId: "two" })).toBeUndefined();
    store.setActor(null);
    store.setActor("b");
    expect(store.get("old")).toBeUndefined();
    expect(store.open("late", draft)).toBe(false);
  });

  it("discards cancelled working copies without replacing accepted items", () => {
    const store = createReceiptDraftStore();
    store.setActor("a");
    store.open("review", draft);
    store.changeItems("review", (items) => items.map((old) => ({ ...old, name: "Updated" })));
    expect(store.take("review", scope)).toBeUndefined();
    expect(draft.items[0].name).toBe("Lunch");
    store.open("abandoned", draft);
    store.dropForm(scope.formId);
    expect(store.get("abandoned")).toBeUndefined();
  });
});

it("preserves custom values, retains departed selections, and does not opt in a new member", () => {
  const initial = refreshParticipants([], [{ id: "a", name: "Alice" }, { id: "b", name: "Bob" }], true);
  const changed = [{ ...initial[0], amountText: "6.13" }, { ...initial[1], included: false, amountText: "1.23" }];
  expect(refreshParticipants(changed, [{ id: "a", name: "New display name" }, { id: "c", name: "Carol" }], false)).toEqual([
    { id: "a", name: "New display name", included: true, amountText: "6.13" },
    { id: "c", name: "Carol", included: false, amountText: "" },
    { id: "b", name: "Bob", included: false, amountText: "1.23" },
  ]);
});
