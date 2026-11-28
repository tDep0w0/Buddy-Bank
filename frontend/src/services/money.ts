export const MAX_MONEY_CENTS = 999_999_999_999;

export function parseMoneyToCents(input: string): number {
  const value = input.trim().replace(/,/g, ".");
  const match = /^(\d+)(?:\.(\d{0,2}))?$/.exec(value);
  if (!match) throw new Error("Enter a valid amount with at most 2 decimals.");
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(2, "0"));
  const cents = whole * 100 + fraction;
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > MAX_MONEY_CENTS) {
    throw new Error("Amount must be between 0.01 and 9999999999.99.");
  }
  return cents;
}

/** Parse a persisted decimal value, including zero or negative ledger values. */
export function parseStoredMoneyToCents(input: string): number {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!match) throw new Error("Stored monetary value is not cent-precise.");
  const cents = Number(match[2]) * 100 + Number((match[3] ?? "").padEnd(2, "0"));
  const signed = match[1] ? -cents : cents;
  if (!Number.isSafeInteger(signed) || Math.abs(signed) > MAX_MONEY_CENTS) throw new Error("Stored monetary value is outside the supported range.");
  return signed;
}

export function formatCents(cents: number): string {
  if (!Number.isSafeInteger(cents)) throw new Error("Invalid cent amount.");
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function allocateEvenly(totalCents: number, userIds: string[]) {
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0) {
    throw new Error("Total must be a positive whole number of cents.");
  }
  if (!userIds.length || new Set(userIds).size !== userIds.length) {
    throw new Error("Choose one or more unique participants.");
  }
  const ordered = [...userIds].sort();
  const base = Math.floor(totalCents / ordered.length);
  const remainder = totalCents % ordered.length;
  return ordered.map((user_id, index) => ({
    user_id,
    amount_cents: base + (index < remainder ? 1 : 0),
  }));
}

export function validateAllocations(totalCents: number, allocations: { user_id: string; amount_cents: number }[]) {
  if (!allocations.length) throw new Error("Choose at least one participant.");
  if (new Set(allocations.map((row) => row.user_id)).size !== allocations.length) {
    throw new Error("A participant can only appear once.");
  }
  if (allocations.some((row) => !Number.isSafeInteger(row.amount_cents) || row.amount_cents <= 0)) {
    throw new Error("Every participant allocation must be greater than zero.");
  }
  if (allocations.reduce((sum, row) => sum + row.amount_cents, 0) !== totalCents) {
    throw new Error("Participant allocations must equal the total exactly.");
  }
}

export function aggregateItemAllocations(items: { allocations: { user_id: string; amount_cents: number }[] }[]) {
  const result = new Map<string, number>();
  for (const item of items) {
    for (const allocation of item.allocations) {
      result.set(allocation.user_id, (result.get(allocation.user_id) ?? 0) + allocation.amount_cents);
    }
  }
  return result;
}

export function createSubmissionGate() {
  let active = false;
  return {
    async run<T>(task: () => Promise<T>): Promise<T | undefined> {
      if (active) return undefined;
      active = true;
      try { return await task(); }
      finally { active = false; }
    },
  };
}
