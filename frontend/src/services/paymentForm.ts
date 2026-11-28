import { formatCents, parseMoneyToCents, parseStoredMoneyToCents } from "./money";

export const PAYMENT_METHODS = [
  { value: "cash", label: "Cash" },
  { value: "venmo", label: "Venmo" },
  { value: "zelle", label: "Zelle" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "other", label: "Other" },
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number]["value"];

export type PaymentIntent = {
  groupId: string;
  lenderId: string;
  amount: string;
  idempotencyKey: string;
  paymentMethod?: PaymentMethod;
  note?: string;
  occurredOn?: string | null;
};

export type PaymentFormInput = {
  amountText: string;
  outstandingAmount: string;
  pendingAmount?: string;
  paymentMethod: PaymentMethod | "";
  note?: string;
  occurredOn?: string | null;
};

export type PaymentFormResult =
  | { ok: true; cents: number; amount: string }
  | { ok: false; error: string };

export function isPaymentMethod(value: string): value is PaymentMethod {
  return PAYMENT_METHODS.some((method) => method.value === value);
}

/** Decimal strings sent to FastAPI must be exact, positive, cent-precise values. */
export function parseExactAmount(input: string): string {
  const cents = parseMoneyToCents(input);
  return formatCents(cents);
}

export function isValidIsoDate(value: string | null | undefined): boolean {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validatePaymentForm(input: PaymentFormInput): PaymentFormResult {
  if (!isPaymentMethod(input.paymentMethod)) {
    return { ok: false, error: "Choose how the payment was made." };
  }
  if (!isValidIsoDate(input.occurredOn)) {
    return { ok: false, error: "Enter a real payment date." };
  }
  if ((input.note ?? "").length > 500) {
    return { ok: false, error: "Keep the note under 500 characters." };
  }

  let cents: number;
  try {
    cents = parseMoneyToCents(input.amountText);
  } catch (cause) {
    return { ok: false, error: cause instanceof Error ? cause.message : "Enter a valid amount." };
  }

  let outstanding: number;
  let pending = 0;
  try {
    outstanding = parseStoredMoneyToCents(input.outstandingAmount);
    if (input.pendingAmount) pending = parseStoredMoneyToCents(input.pendingAmount);
  } catch {
    return { ok: false, error: "The current debt could not be read. Refresh and try again." };
  }
  const available = Math.max(0, outstanding - pending);
  if (available <= 0) {
    return { ok: false, error: "There is no remaining outstanding debt to report." };
  }
  if (cents > available) {
    return {
      ok: false,
      error: `The amount cannot exceed the outstanding $${formatCents(available)} for this pair.`,
    };
  }
  return { ok: true, cents, amount: formatCents(cents) };
}

export function createOrReusePaymentIntent(
  current: PaymentIntent | null,
  groupId: string,
  lenderId: string,
  amount: string,
  paymentMethod: PaymentMethod | undefined,
  note: string | undefined,
  occurredOn: string | null | undefined,
  createUuid: () => string,
): PaymentIntent {
  const trimmedNote = note?.trim() || undefined;
  if (
    current &&
    current.groupId === groupId &&
    current.lenderId === lenderId &&
    current.amount === amount &&
    current.paymentMethod === paymentMethod &&
    current.note === trimmedNote &&
    (current.occurredOn ?? null) === (occurredOn ?? null)
  ) {
    return current;
  }
  return {
    groupId,
    lenderId,
    amount,
    idempotencyKey: createUuid(),
    ...(paymentMethod ? { paymentMethod } : {}),
    ...(trimmedNote ? { note: trimmedNote } : {}),
    ...(occurredOn ? { occurredOn } : {}),
  };
}

export function paymentRequestBody(intent: PaymentIntent) {
  return {
    lender_id: intent.lenderId,
    amount: intent.amount,
    idempotency_key: intent.idempotencyKey,
    ...(intent.paymentMethod ? { payment_method: intent.paymentMethod } : {}),
    ...(intent.note ? { note: intent.note } : {}),
    ...(intent.occurredOn ? { occurred_on: intent.occurredOn } : {}),
  };
}

export function paymentProgressCents(availableCents: number, reportedCents: number) {
  const available = Math.max(0, availableCents);
  const reported = Math.max(0, reportedCents);
  return {
    remainingCents: Math.max(0, available - reported),
    percent: available === 0 ? 100 : Math.min(100, Math.round((reported / available) * 100)),
  };
}
