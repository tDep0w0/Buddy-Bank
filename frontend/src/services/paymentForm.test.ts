import { describe, expect, it, vi } from "vitest";
import {
  PAYMENT_METHODS,
  createOrReusePaymentIntent,
  isPaymentMethod,
  parseExactAmount,
  paymentProgressCents,
  paymentRequestBody,
  validatePaymentForm,
} from "./paymentForm";

const validInput = {
  amountText: "25.00",
  outstandingAmount: "100.00",
  pendingAmount: "40.00",
  paymentMethod: "cash" as const,
  note: "",
  occurredOn: null,
};

describe("payment form validation", () => {
  it("accepts a partial payment within outstanding minus pending debt", () => {
    expect(validatePaymentForm(validInput)).toEqual({ ok: true, cents: 2500, amount: "25.00" });
    expect(validatePaymentForm({ ...validInput, amountText: "60" })).toEqual({ ok: true, cents: 6000, amount: "60.00" });
  });

  it("rejects amounts that exceed the remaining pair debt", () => {
    const result = validatePaymentForm({ ...validInput, amountText: "60.01" });
    expect(result).toEqual({ ok: false, error: "The amount cannot exceed the outstanding $60.00 for this pair." });
  });

  it("rejects a report when pending reports already reserve the whole debt", () => {
    expect(validatePaymentForm({ ...validInput, pendingAmount: "100.00" })).toMatchObject({
      ok: false,
      error: "There is no remaining outstanding debt to report.",
    });
  });

  it("rejects sub-cent, malformed, zero, and rounded amounts", () => {
    for (const amountText of ["0.001", "12.345", "0", "abc", "-1.00"]) {
      expect(validatePaymentForm({ ...validInput, amountText }).ok).toBe(false);
    }
  });

  it("validates payment method, note length, and real calendar dates", () => {
    expect(validatePaymentForm({ ...validInput, paymentMethod: "" }).ok).toBe(false);
    expect(validatePaymentForm({ ...validInput, note: "x".repeat(501) }).ok).toBe(false);
    expect(validatePaymentForm({ ...validInput, occurredOn: "2026-02-30" }).ok).toBe(false);
    expect(validatePaymentForm({ ...validInput, occurredOn: "2026-01-02" }).ok).toBe(true);
    expect(PAYMENT_METHODS.map((method) => method.value)).toEqual(["cash", "venmo", "zelle", "bank_transfer", "other"]);
    expect(isPaymentMethod("bank_transfer")).toBe(true);
    expect(isPaymentMethod("card")).toBe(false);
  });

  it("serializes exact cent-prefixed decimal strings", () => {
    expect(parseExactAmount("12.3")).toBe("12.30");
    expect(parseExactAmount("12")).toBe("12.00");
    expect(() => parseExactAmount("12.345")).toThrow();
  });

  it("keeps one idempotency key for the same intent and creates a new one on change", () => {
    let count = 0;
    const createUuid = vi.fn(() => `key-${++count}`);
    const intent = createOrReusePaymentIntent(null, "group-1", "lender-1", "25.00", "cash", " first part ", "2026-01-02", createUuid);

    expect(createOrReusePaymentIntent(intent, "group-1", "lender-1", "25.00", "cash", "first part", "2026-01-02", createUuid)).toBe(intent);
    expect(createUuid).toHaveBeenCalledTimes(1);
    const changed = createOrReusePaymentIntent(intent, "group-1", "lender-1", "30.00", "cash", "first part", "2026-01-02", createUuid);
    expect(changed.idempotencyKey).not.toBe(intent.idempotencyKey);
    expect(createUuid).toHaveBeenCalledTimes(2);
  });

  it("sends only backend-approved body fields", () => {
    const body = paymentRequestBody({
      groupId: "group-1",
      lenderId: "lender-1",
      amount: "25.00",
      idempotencyKey: "key-1",
      paymentMethod: "zelle",
      note: "First part",
      occurredOn: "2026-01-02",
    });

    expect(body).toEqual({
      lender_id: "lender-1",
      amount: "25.00",
      idempotency_key: "key-1",
      payment_method: "zelle",
      note: "First part",
      occurred_on: "2026-01-02",
    });
    expect(typeof body.amount).toBe("string");
  });

  it("reports remaining debt and progress without inventing extra payment", () => {
    expect(paymentProgressCents(10000, 2500)).toEqual({ remainingCents: 7500, percent: 25 });
    expect(paymentProgressCents(10000, 15000)).toEqual({ remainingCents: 0, percent: 100 });
    expect(paymentProgressCents(0, 0)).toEqual({ remainingCents: 0, percent: 100 });
  });
});
