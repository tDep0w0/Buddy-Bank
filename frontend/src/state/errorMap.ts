import { t, type StringKey } from "./strings";

export type AppErrorKind =
  | "unauthorized"
  | "forbidden"
  | "not-found"
  | "conflict"
  | "gone"
  | "precondition-failed"
  | "validation"
  | "rate-limited"
  | "timeout"
  | "network"
  | "unavailable"
  | "server"
  | "unknown";

const TIMEOUT_PATTERN = /\b(?:timed?\s*out|timeout|ETIMEDOUT|aborted)\b/i;

/** Classify HTTP/status detail pairs into actionable, non-sensitive error kinds. */
export function classifyError(status: number | null | undefined, detail?: string | null): AppErrorKind {
  if (typeof detail === "string" && TIMEOUT_PATTERN.test(detail)) return "timeout";
  if (status === null || status === undefined || status === 0) return "network";

  switch (status) {
    case 400:
    case 422:
      return "validation";
    case 401:
      return "unauthorized";
    case 403:
      return "forbidden";
    case 404:
      return "not-found";
    case 408:
      return "timeout";
    case 409:
      return "conflict";
    case 410:
      return "gone";
    case 412:
      return "precondition-failed";
    case 429:
      return "rate-limited";
    case 503:
      return "unavailable";
    default:
      if (status >= 500 && status < 600) return "server";
      return "unknown";
  }
}

const FRIENDLY_KEYS: Record<AppErrorKind, StringKey> = {
  unauthorized: "error.unauthorized",
  forbidden: "error.forbidden",
  "not-found": "error.notFound",
  conflict: "error.conflict",
  gone: "error.gone",
  "precondition-failed": "error.precondition",
  validation: "error.validation",
  "rate-limited": "error.rateLimited",
  timeout: "error.timeout",
  network: "error.network",
  unavailable: "error.unavailable",
  server: "error.server",
  unknown: "error.generic",
};

export function friendlyError(kind: AppErrorKind | string, fallback?: string): string {
  const fallbackText = fallback && fallback.trim() ? fallback.trim() : t("error.generic");
  if (typeof kind !== "string" || !Object.prototype.hasOwnProperty.call(FRIENDLY_KEYS, kind)) {
    return fallbackText;
  }
  return t(FRIENDLY_KEYS[kind as AppErrorKind]);
}

const SENSITIVE_ASSIGNMENT =
  /\b(access[_-]?token|refresh[_-]?token|id[_-]?token|token|api[_-]?key|apikey|authorization|password|secret|signature)\s*[=:]\s*(?:"[^"]*"|'[^']*'|\S+)/gi;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const URL = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;
const UUID = /\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/gi;
const JWT = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;
const LONG_HEX = /\b[0-9a-f]{16,}\b/gi;
const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const CONTROL = /[\u0000-\u001f\u007f]/g;

/**
 * Remove anything that could identify a user, a resource, or a credential
 * before showing server-supplied detail. Safe text is kept and truncated.
 */
export function sanitizeDetail(detail: string | null | undefined): string {
  if (typeof detail !== "string" || detail.length === 0) return "";
  const safe = detail
    .replace(SENSITIVE_ASSIGNMENT, "$1=[redacted]")
    .replace(BEARER, "Bearer [redacted]")
    .replace(URL, "[url]")
    .replace(UUID, "[id]")
    .replace(JWT, "[token]")
    .replace(LONG_HEX, "[token]")
    .replace(EMAIL, "[email]")
    .replace(CONTROL, " ")
    .replace(/\s+/g, " ")
    .trim();
  return safe.length > 180 ? `${safe.slice(0, 177)}...` : safe;
}
