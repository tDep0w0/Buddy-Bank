import { API_URL, getAuthHeaders } from "./api";

/**
 * Shared authenticated fetch wrapper for Phase 10 endpoints.
 *
 * Every call binds the request to the actor that was active when the screen
 * started. A missing or mismatched session never reaches the network.
 */
export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly detail: unknown,
    message: string,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export function errorMessage(status: number, detail: unknown, fallback: string): string {
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((entry) => (entry && typeof entry === "object" && "msg" in entry ? String(entry.msg) : ""))
      .filter(Boolean);
    if (messages.length) return messages.join(" ");
  }
  if (status === 401) return "Your session expired. Sign in again to continue.";
  if (status === 403) return "You are not allowed to do this.";
  if (status === 404) return "This record is no longer available.";
  if (status === 409) return "This record changed. Refresh and review it before retrying.";
  if (status === 422) return "Check the details and try again.";
  if (status >= 500) return "The server is unavailable. Retry using the same request key.";
  return fallback;
}

export type AuthorizedRequest = RequestInit & {
  actor?: string;
  timeoutMs?: number;
};

export async function apiRequest<T>(path: string, options: AuthorizedRequest = {}): Promise<T> {
  const { actor, timeoutMs, signal, headers: callerHeaders, ...init } = options;
  const headers = await getAuthHeaders(init.body !== undefined, actor);
  if (!headers.Authorization) {
    throw new ApiClientError(401, null, "Sign in to continue.");
  }

  const controller = new AbortController();
  const onAbort = () => controller.abort(signal?.reason);
  if (signal?.aborted) onAbort();
  else signal?.addEventListener("abort", onAbort, { once: true });
  const timeout = timeoutMs
    ? setTimeout(() => controller.abort(new Error("Request timed out.")), timeoutMs)
    : undefined;

  try {
    const response = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { ...headers, ...callerHeaders },
      signal: controller.signal,
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { detail?: unknown } | null;
      const detail = body?.detail;
      throw new ApiClientError(
        response.status,
        detail,
        errorMessage(response.status, detail, "Unable to complete this request. Try again."),
      );
    }
    if (response.status === 204) return undefined as T;
    return await response.json() as T;
  } finally {
    if (timeout) clearTimeout(timeout);
    signal?.removeEventListener("abort", onAbort);
  }
}

export function isApiError(error: unknown, status?: number): error is ApiClientError {
  return error instanceof ApiClientError && (status === undefined || error.status === status);
}

/** Retry only outcomes that may have reached the server but returned no answer. */
export async function retryUncertain<T>(
  task: (attempt: number) => Promise<T>,
  isUncertain: (error: unknown) => boolean,
  retries = 1,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await task(attempt);
    } catch (error) {
      lastError = error;
      if (attempt === retries || !isUncertain(error)) throw error;
    }
  }
  throw lastError;
}
