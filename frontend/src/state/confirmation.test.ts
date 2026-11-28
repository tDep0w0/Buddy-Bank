import { describe, expect, it } from "vitest";
import { confirmationFor, requiresConfirmation } from "./confirmation";

describe("confirmation consequences", () => {
  it("explains irreversible deletion before acting", () => {
    const deletion = confirmationFor("delete");
    expect(deletion.title).toBe("Delete this item?");
    expect(deletion.consequence).toContain("permanently deletes");
    expect(deletion.consequence).toContain("cannot be undone");
    expect(deletion.message).toBe(deletion.consequence);
    expect(deletion.confirmLabel).toBe("Delete");
    expect(deletion.cancelLabel).toBe("Cancel");
    expect(deletion.destructive).toBe(true);
  });

  it("distinguishes reversal, confirmation and dispute consequences", () => {
    expect(confirmationFor("reversal").consequence).toContain("reversed for everyone");
    expect(confirmationFor("reversal").destructive).toBe(true);
    expect(confirmationFor("confirm").consequence).toContain("marked confirmed");
    expect(confirmationFor("confirm").destructive).toBe(true);
    expect(confirmationFor("dispute").consequence).toContain("marked disputed");
    expect(confirmationFor("dispute").destructive).toBe(false);
  });

  it("warns about losing work on cancel/discard and access loss on remove", () => {
    expect(confirmationFor("cancel").consequence).toBe("Your unsaved changes will be lost.");
    expect(confirmationFor("cancel").confirmLabel).toBe("Discard changes");
    expect(confirmationFor("discard").consequence).toContain("receipt will be lost");
    expect(confirmationFor("remove").consequence).toContain("lose access");
    expect(confirmationFor("remove").destructive).toBe(true);
    expect(confirmationFor("archive").destructive).toBe(false);
  });

  it("normalizes concrete call-site kinds and skips confirmation for no-op kinds", () => {
    expect(confirmationFor("delete-expense").consequence).toBe(confirmationFor("delete").consequence);
    expect(confirmationFor("settlement-reversed").consequence).toBe(
      confirmationFor("reversal").consequence,
    );
    expect(requiresConfirmation("delete-expense")).toBe(true);
    expect(requiresConfirmation("cancel-edit")).toBe(true);
    expect(requiresConfirmation("none")).toBe(false);
    expect(requiresConfirmation("simple-tap")).toBe(false);
    expect(confirmationFor("none").consequence).toBe("");
  });
});
