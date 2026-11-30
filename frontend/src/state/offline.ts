import { t } from "./strings";

export type Outcome =
  | "success"
  | "network-error"
  | "timeout"
  | "offline"
  | "conflict"
  | "server-error"
  | "unknown";

export interface OfflineState {
  readonly confirmed: boolean;
  readonly uncertain: boolean;
  readonly keepDraft: boolean;
  /** Requests are never replayed automatically after an ambiguous result. */
  readonly replay: boolean;
  readonly idempotencyKey: string | null;
  readonly action: "none" | "verify" | "refresh" | "keep-draft";
  readonly status: "confirmed" | "not-confirmed" | "unknown";
  readonly message: string;
}

/**
 * Network and timeout results may have committed remotely, so they are
 * "not confirmed" rather than failures or successes: keep the draft and key,
 * ask for verification, and never invent a replay or a fake success.
 */
export function offlineStateFor(
  outcome: Outcome | string,
  hasDraft: boolean,
  idempotencyKey: string | null | undefined,
): OfflineState {
  const key = typeof idempotencyKey === "string" && idempotencyKey.length > 0 ? idempotencyKey : null;

  if (outcome === "success") {
    return {
      confirmed: true,
      uncertain: false,
      keepDraft: false,
      replay: false,
      idempotencyKey: null,
      action: "none",
      status: "confirmed",
      message: t("offline.confirmed"),
    };
  }

  if (outcome === "conflict") {
    return {
      confirmed: false,
      uncertain: false,
      keepDraft: hasDraft,
      replay: false,
      idempotencyKey: key,
      action: "refresh",
      status: "not-confirmed",
      message: t("offline.conflict"),
    };
  }

  if (outcome === "offline") {
    return {
      confirmed: false,
      uncertain: false,
      keepDraft: hasDraft,
      replay: false,
      idempotencyKey: key,
      action: "keep-draft",
      status: "not-confirmed",
      message: t("offline.savedOnDevice"),
    };
  }

  const uncertain = outcome === "network-error" || outcome === "timeout" || outcome === "server-error" || outcome === "unknown";
  return {
    confirmed: false,
    uncertain,
    keepDraft: hasDraft,
    replay: false,
    idempotencyKey: key,
    action: "verify",
    status: uncertain ? "not-confirmed" : "unknown",
    message: t("offline.notConfirmed"),
  };
}
