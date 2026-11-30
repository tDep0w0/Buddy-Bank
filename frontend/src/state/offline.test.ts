import { describe, expect, it } from "vitest";
import { offlineStateFor } from "./offline";

describe("offline and uncertain outcomes", () => {
  it("keeps the draft and idempotency key on network failure without claiming success", () => {
    const state = offlineStateFor("network-error", true, "idem-123");
    expect(state).toEqual({
      confirmed: false,
      uncertain: true,
      keepDraft: true,
      replay: false,
      idempotencyKey: "idem-123",
      action: "verify",
      status: "not-confirmed",
      message: "Not confirmed. We'll check before you try again.",
    });
  });

  it("treats timeouts and server errors as uncertain, never as failures or successes", () => {
    for (const outcome of ["timeout", "server-error", "unknown"] as const) {
      const state = offlineStateFor(outcome, true, "idem-9");
      expect(state.confirmed).toBe(false);
      expect(state.uncertain).toBe(true);
      expect(state.status).toBe("not-confirmed");
      expect(state.keepDraft).toBe(true);
      expect(state.replay).toBe(false);
      expect(state.idempotencyKey).toBe("idem-9");
    }
  });

  it("refreshes on 409 instead of replaying the request", () => {
    const conflict = offlineStateFor("conflict", true, "idem-409");
    expect(conflict.action).toBe("refresh");
    expect(conflict.replay).toBe(false);
    expect(conflict.confirmed).toBe(false);
    expect(conflict.idempotencyKey).toBe("idem-409");
    expect(conflict.message).toBe("This changed elsewhere. Refresh before trying again.");
  });

  it("keeps an unsent draft on offline without faking a submission", () => {
    const offline = offlineStateFor("offline", true, "idem-local");
    expect(offline.confirmed).toBe(false);
    expect(offline.uncertain).toBe(false);
    expect(offline.keepDraft).toBe(true);
    expect(offline.action).toBe("keep-draft");
    expect(offline.message).toBe("Saved on this device. Not sent yet.");
  });

  it("clears draft and key only after a confirmed success", () => {
    const success = offlineStateFor("success", true, "idem-123");
    expect(success.confirmed).toBe(true);
    expect(success.uncertain).toBe(false);
    expect(success.keepDraft).toBe(false);
    expect(success.idempotencyKey).toBeNull();
    expect(success.action).toBe("none");
    expect(success.status).toBe("confirmed");
  });

  it("does not invent a draft when there was none to keep", () => {
    expect(offlineStateFor("network-error", false, undefined).keepDraft).toBe(false);
    expect(offlineStateFor("network-error", false, undefined).idempotencyKey).toBeNull();
  });
});
