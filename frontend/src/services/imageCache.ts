export type CacheVersion = string | number;

export type ImageCacheEntry = {
  actor?: string | null;
  durablePath?: string | null;
  path?: string | null;
  version?: CacheVersion | null;
  url?: string | null;
  uri?: string | null;
  isSigned?: boolean;
  temporary?: boolean;
};

export type CachePolicyReason =
  | "ok"
  | "signed-url"
  | "remote-url"
  | "temporary-uri"
  | "missing-actor"
  | "missing-path"
  | "missing-entry";

export type CachePolicy = {
  allowed: boolean;
  /** Alias used by callers that retain an image only when the policy allows it. */
  retain: boolean;
  reason: CachePolicyReason;
  key?: string;
};

const REMOTE_URL = /^https?:\/\//i;
const SIGNED_URL = /(\/object\/(sign|signed)\/|[?&](token|signature|sig|x-amz-signature)=)/i;
const TEMPORARY_URI =
  /^([a-z][a-z0-9+.-]*:\/\/|data:|blob:|ph:|assets-library:)|(\/(tmp|temp|temporary|cache)\/)/i;

function denied(reason: CachePolicyReason): CachePolicy {
  return { allowed: false, retain: false, reason };
}

/** Actor, durable object path and version fully identify a cached receipt. */
export function cacheKey(actor: string, durablePath: string, version: CacheVersion): string {
  const who = typeof actor === "string" ? actor.trim() : "";
  const path = typeof durablePath === "string" ? durablePath.trim() : "";
  const revision = typeof version === "number" ? String(version) : typeof version === "string" ? version.trim() : "";
  if (!who) throw new Error("An actor is required for the receipt cache key.");
  if (!path) throw new Error("A durable path is required for the receipt cache key.");
  if (!revision) throw new Error("A cache version is required for the receipt cache key.");
  return `receipt:${encodeURIComponent(who)}:${encodeURIComponent(revision)}:${encodeURIComponent(path)}`;
}

/**
 * Rejects signed/remote URLs and temporary device URIs before they can be
 * persisted. Only a durable object path plus an actor and version is retained.
 */
export function cachePolicy(entry: ImageCacheEntry): CachePolicy {
  if (!entry || typeof entry !== "object") return denied("missing-entry");

  for (const candidate of [entry.url, entry.uri]) {
    if (typeof candidate !== "string" || !candidate.trim()) continue;
    const value = candidate.trim();
    if (entry.isSigned === true || SIGNED_URL.test(value)) return denied("signed-url");
    if (REMOTE_URL.test(value)) return denied("remote-url");
    if (TEMPORARY_URI.test(value)) return denied("temporary-uri");
  }

  const actor = typeof entry.actor === "string" ? entry.actor.trim() : "";
  if (!actor) return denied("missing-actor");

  const pathValue = entry.durablePath ?? entry.path;
  const path = typeof pathValue === "string" ? pathValue.trim() : "";
  if (!path) return denied("missing-path");
  if (entry.temporary === true || TEMPORARY_URI.test(path)) return denied("temporary-uri");

  const version = entry.version === undefined || entry.version === null ? 1 : entry.version;
  return {
    allowed: true,
    retain: true,
    reason: "ok",
    key: cacheKey(actor, path, version),
  };
}

/** Switching or ending an account session invalidates every cached image. */
export function clearOnActorChange(current: string | null, next: string | null): boolean {
  const before = typeof current === "string" && current.trim() ? current.trim() : null;
  const after = typeof next === "string" && next.trim() ? next.trim() : null;
  return before !== after;
}
