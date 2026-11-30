import { t, type StringKey } from "./strings";

export type ToastKind = "success" | "info" | "warning" | "error" | "silent";

export interface Toast {
  readonly id: string;
  readonly kind: ToastKind;
  readonly action: string;
  readonly message: string;
  readonly createdAt: number;
  readonly expiresAt: number;
}

export const TOAST_DURATION_MS = 4000;

const ACTION_KEYS: Record<string, StringKey> = {
  saved: "toast.action.saved",
  "expense-created": "toast.action.expenseCreated",
  "expense-updated": "toast.action.expenseUpdated",
  "expense-deleted": "toast.action.expenseDeleted",
  "group-created": "toast.action.groupCreated",
  "friend-added": "toast.action.friendAdded",
  "payment-reported": "toast.action.paymentReported",
  "payment-confirmed": "toast.action.paymentConfirmed",
  "receipt-attached": "toast.action.receiptAttached",
  "profile-updated": "toast.action.profileUpdated",
  copied: "toast.action.copied",
};

const GENERIC_KEYS: Record<ToastKind, StringKey> = {
  success: "toast.generic.success",
  info: "toast.generic.info",
  warning: "toast.generic.warning",
  error: "toast.generic.error",
  silent: "toast.generic.success",
};

/** Errors stay actionable inline; success/info/warning may use a transient toast. */
export function shouldToast(kind: ToastKind | string): boolean {
  return kind === "success" || kind === "info" || kind === "warning";
}

export function toastMessage(kind: ToastKind, action: string): string {
  const key = typeof action === "string" ? ACTION_KEYS[action] : undefined;
  if (key) return t(key);
  return t(GENERIC_KEYS[kind] ?? "toast.generic.success");
}

export interface ToastQueueOptions {
  readonly ttlMs?: number;
}

export interface ToastQueue {
  /** Returns the existing toast when an equivalent one is still visible. */
  push(kind: ToastKind, action: string, message?: string): Toast | undefined;
  /** Drops expired toasts and returns the remaining visible ones. */
  expire(): readonly Toast[];
  /** Keeps the oldest of any duplicate kind/action pair. */
  dedupe(): readonly Toast[];
  list(): readonly Toast[];
  clear(): void;
}

/**
 * In-memory, clock-injectable queue. `now` accepts a clock function or a fixed
 * timestamp; tests can therefore advance time without waiting or mocking Date.
 */
export function createToastQueue(
  now?: number | (() => number),
  options: ToastQueueOptions = {},
): ToastQueue {
  const clock = typeof now === "function" ? now : typeof now === "number" ? () => now : () => Date.now();
  const currentTime = (): number => {
    const value = clock();
    return Number.isFinite(value) ? value : 0;
  };
  const ttl = Number.isFinite(options.ttlMs) && (options.ttlMs ?? 0) > 0 ? options.ttlMs ?? TOAST_DURATION_MS : TOAST_DURATION_MS;

  let toasts: Toast[] = [];
  let sequence = 0;

  const pruneExpired = (): void => {
    const nowMs = currentTime();
    toasts = toasts.filter((toast) => toast.expiresAt > nowMs);
  };
  const snapshot = (): readonly Toast[] => toasts.map((toast) => ({ ...toast }));

  return {
    push(kind, action, message) {
      if (!shouldToast(kind)) return undefined;
      pruneExpired();
      const existing = toasts.find((toast) => toast.kind === kind && toast.action === action);
      if (existing) return { ...existing };
      const createdAt = currentTime();
      const toast: Toast = {
        id: `toast-${++sequence}`,
        kind,
        action,
        message: message ?? toastMessage(kind, action),
        createdAt,
        expiresAt: createdAt + ttl,
      };
      toasts = [...toasts, toast];
      return { ...toast };
    },
    expire() {
      pruneExpired();
      return snapshot();
    },
    dedupe() {
      pruneExpired();
      const seen = new Set<string>();
      toasts = toasts.filter((toast) => {
        const key = `${toast.kind}:${toast.action}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return snapshot();
    },
    list() {
      pruneExpired();
      return snapshot();
    },
    clear() {
      toasts = [];
    },
  };
}
