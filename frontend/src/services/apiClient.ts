import { API_URL, getAuthHeaders } from "./api";
export class ApiClientError extends Error {
  constructor(public readonly status: number, public readonly detail: unknown, message: string) {
    super(message); this.name = "ApiClientError";
  }
}
const READ_TIMEOUT_MS = 8_000;
const WRITE_TIMEOUT_MS = 15_000;
type FailureKind = "network" | "timeout" | "cancelled" | "authentication" | "authorization" | "backend" | "http";
const reads = new Map<string, Promise<unknown>>();
const activeReads = new Set<AbortController>();

export function cancelApiReads() {
  for (const controller of activeReads) controller.abort();
  reads.clear();
}
export function errorMessage(status: number, detail: unknown, fallback: string): string {
  if (status >= 500) return "Buddy-Bank is temporarily unavailable. Try again shortly.";
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    const messages = detail.map((entry) => (entry && typeof entry === "object" && "msg" in entry ? String(entry.msg) : "")).filter(Boolean);
    if (messages.length) return messages.join(" ");
  }
  if (status === 401) return "Your session expired. Sign in again to continue.";
  if (status === 403) return "You are not allowed to do this.";
  if (status === 404) return "This record is no longer available.";
  if (status === 409) return "This record changed. Refresh and review it before retrying.";
  if (status === 422) return "Check the details and try again.";
  return fallback;
}
export type AuthorizedRequest = RequestInit & { actor?: string; timeoutMs?: number };
function safeRequestPath(path: string): string {
  const pathname = (path.split(/[?#]/, 1)[0] ?? "")
    .replace(/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, ":id");
  return pathname.length > 120 ? `${pathname.slice(0, 117)}...` : pathname;
}
function reportRequestFailure(method: string, path: string, durationMs: number, category: FailureKind, status?: number): void {
  if (typeof __DEV__ === "undefined" || !__DEV__) return;
  const suffix = status === undefined ? "" : ` status=${status}`;
  console.warn(`[api] ${method} ${safeRequestPath(path)} failed: ${category}${suffix} ${durationMs}ms`);
}
export function apiRequest<T>(path: string, options: AuthorizedRequest = {}): Promise<T> {
  const method = options.method?.toUpperCase() ?? "GET";
  // Caller-owned cancellation/headers or nonstandard request options are not shared.
  const key = method === "GET" && options.actor && Object.keys(options).every((k) => ["actor", "method", "timeoutMs", "signal"].includes(k)) && !options.signal
    ? JSON.stringify([options.actor, path, options.timeoutMs ?? READ_TIMEOUT_MS]) : undefined;
  if (!key) return performRequest<T>(path, options, method);
  const existing = reads.get(key);
  if (existing) return existing as Promise<T>;
  const pending = performRequest<T>(path, options, method).finally(() => {
    if (reads.get(key) === pending) reads.delete(key);
  });
  reads.set(key, pending);
  return pending;
}

async function performRequest<T>(path: string, options: AuthorizedRequest, method: string): Promise<T> {
  const { actor, timeoutMs, signal, headers: callerHeaders, ...init } = options;
  const controller = new AbortController();
  const isRead = method === "GET" || method === "HEAD";
  let stopped: "timeout" | "cancelled" = "cancelled";
  if (isRead) activeReads.add(controller);
  const onAbort = () => controller.abort();
  const timeout = setTimeout(() => { stopped = "timeout"; controller.abort(); }, timeoutMs ?? (isRead ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS));
  const startedAt = Date.now();
  const abortError = () => new ApiClientError(0, { category: stopped }, stopped === "timeout" ? "Request timed out." : "The request was cancelled.");
  const interrupted = new Promise<never>((_, reject) => {
    controller.signal.addEventListener("abort", () => reject(abortError()), { once: true });
  });
  if (signal?.aborted) onAbort(); else signal?.addEventListener("abort", onAbort, { once: true });
  try {
    return await Promise.race([interrupted, (async () => {
      if (controller.signal.aborted) throw abortError();
      const headers = await getAuthHeaders(init.body !== undefined, actor);
      if (controller.signal.aborted) throw abortError();
      if (!headers.Authorization) throw new ApiClientError(401, null, actor ? "Your session changed. Sign in again." : "Sign in to continue.");
      const response = await fetch(`${API_URL}${path}`, { ...init, headers: { ...headers, ...callerHeaders }, signal: controller.signal });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { detail?: unknown } | null;
        throw new ApiClientError(response.status, body?.detail, errorMessage(response.status, body?.detail, "Unable to complete this request. Try again."));
      }
      if (response.status === 204) return undefined as T;
      try { return await response.json() as T; }
      catch { throw new ApiClientError(502, null, "Buddy-Bank returned an unreadable response. Try again."); }
    })()]);
  } catch (cause) {
    const error = controller.signal.aborted ? abortError() : cause instanceof ApiClientError ? cause
      : new ApiClientError(0, { category: "network" }, "Cannot reach Buddy-Bank. Check your connection and try again.");
    const kind = controller.signal.aborted ? stopped : error.status === 401 ? "authentication" : error.status === 403 ? "authorization"
      : error.status >= 500 ? "backend" : error.status ? "http" : "network";
    if (kind !== "cancelled") reportRequestFailure(method, path, Date.now() - startedAt, kind, error.status || undefined);
    throw error;
  } finally {
    clearTimeout(timeout);
    activeReads.delete(controller);
    signal?.removeEventListener("abort", onAbort);
  }
}
export function isApiError(error: unknown, status?: number): error is ApiClientError {
  return error instanceof ApiClientError && (status === undefined || error.status === status);
}
export async function retryUncertain<T>(task: (attempt: number) => Promise<T>, isUncertain: (error: unknown) => boolean, retries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try { return await task(attempt); } catch (error) { lastError = error; if (attempt === retries || !isUncertain(error)) throw error; }
  }
  throw lastError;
}
