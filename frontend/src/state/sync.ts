export type SyncArea =
  | "home"
  | "groups"
  | "activity"
  | "balances"
  | "spending"
  | "friends"
  | "reports"
  | "profile"
  | "receipts";

export type SyncReason =
  | "focus"
  | "account-switch"
  | "login"
  | "logout"
  | "expense-created"
  | "expense-updated"
  | "expense-deleted"
  | "settlement-reported"
  | "settlement-confirmed"
  | "settlement-disputed"
  | "settlement-reversed"
  | "group-created"
  | "group-updated"
  | "group-archived"
  | "group-deleted"
  | "friend-added"
  | "friend-removed"
  | "profile-updated"
  | "receipt-attached"
  | "review-submitted";

export const ALL_SYNC_AREAS: readonly SyncArea[] = Object.freeze([
  "home",
  "groups",
  "activity",
  "balances",
  "spending",
  "friends",
  "reports",
  "profile",
  "receipts",
]);

const INVALIDATIONS: Record<SyncReason, readonly SyncArea[]> = {
  focus: ALL_SYNC_AREAS,
  "account-switch": ALL_SYNC_AREAS,
  login: ALL_SYNC_AREAS,
  logout: ALL_SYNC_AREAS,
  "expense-created": ["home", "activity", "groups", "balances", "spending"],
  "expense-updated": ["home", "activity", "groups", "balances", "spending"],
  "expense-deleted": ["home", "activity", "groups", "balances", "spending"],
  "settlement-reported": ["home", "activity", "balances", "spending", "reports"],
  "settlement-confirmed": ["home", "activity", "balances", "spending", "reports"],
  "settlement-disputed": ["home", "activity", "balances", "spending", "reports"],
  "settlement-reversed": ["home", "activity", "balances", "spending", "reports"],
  "group-created": ["home", "groups", "activity", "friends"],
  "group-updated": ["home", "groups", "activity", "balances"],
  "group-archived": ["home", "groups", "activity", "balances"],
  "group-deleted": ["home", "groups", "activity", "balances", "spending"],
  "friend-added": ["friends", "home", "groups"],
  "friend-removed": ["friends", "home", "groups"],
  "profile-updated": ["profile", "home"],
  "receipt-attached": ["receipts", "spending"],
  "review-submitted": ["receipts", "spending", "activity"],
};

/** Areas that must refresh after a mutation; unknown reasons invalidate everything. */
export function invalidationFor(reason: SyncReason | string): readonly SyncArea[] {
  const areas = typeof reason === "string" ? INVALIDATIONS[reason as SyncReason] : undefined;
  return areas ? [...areas] : [...ALL_SYNC_AREAS];
}

export interface SyncSnapshot {
  readonly actor: string;
  readonly epoch: number;
  readonly versions: Readonly<Record<SyncArea, number>>;
  readonly areas: readonly SyncArea[];
}

interface ActorEntry {
  epoch: number;
  versions: Record<SyncArea, number>;
}

function zeroVersions(): Record<SyncArea, number> {
  const versions = {} as Record<SyncArea, number>;
  for (const area of ALL_SYNC_AREAS) versions[area] = 0;
  return versions;
}

const store = new Map<string, ActorEntry>();
let globalEpoch = 0;

function actorKey(actor: string): string {
  return actor && actor.length > 0 ? actor : "anonymous";
}

function entryFor(actor: string): ActorEntry {
  const key = actorKey(actor);
  let entry = store.get(key);
  if (!entry) {
    entry = { epoch: globalEpoch, versions: zeroVersions() };
    store.set(key, entry);
  }
  return entry;
}

function evaluate(
  snapshot: SyncSnapshot | null | undefined,
  entry: ActorEntry | undefined,
  area?: SyncArea,
): boolean {
  if (!snapshot) return true;
  if (!entry || entry.epoch !== globalEpoch || entry.epoch !== snapshot.epoch) return true;
  const watched = area ? [area] : snapshot.areas.length > 0 ? snapshot.areas : ALL_SYNC_AREAS;
  return watched.some((name) => (entry.versions[name] ?? 0) !== (snapshot.versions[name] ?? 0));
}

/** Actor-scoped invalidation state for one mounted screen tree. */
export interface SyncScope {
  readonly actor: string;
  invalidate(reason: SyncReason | string): readonly SyncArea[];
  snapshot(areas?: readonly SyncArea[]): SyncSnapshot;
  isStale(snapshot: SyncSnapshot | null | undefined, area?: SyncArea): boolean;
  clear(): void;
}

export function createSyncScope(actor: string): SyncScope {
  const actorName = actorKey(actor);
  return {
    actor: actorName,
    invalidate(reason) {
      const areas = invalidationFor(reason);
      const entry = entryFor(actorName);
      for (const area of areas) entry.versions[area] = (entry.versions[area] ?? 0) + 1;
      return areas;
    },
    snapshot(areas = ALL_SYNC_AREAS) {
      const entry = entryFor(actorName);
      return {
        actor: actorName,
        epoch: entry.epoch,
        versions: { ...entry.versions },
        areas: [...areas],
      };
    },
    isStale(snapshot, area) {
      if (snapshot && snapshot.actor !== actorName) return true;
      return evaluate(snapshot, store.get(actorName), area);
    },
    clear() {
      const entry = entryFor(actorName);
      entry.epoch += 1;
      entry.versions = zeroVersions();
    },
  };
}

/** Global staleness check for a snapshot captured by any actor scope. */
export function isStale(snapshot: SyncSnapshot | null | undefined, area?: SyncArea): boolean {
  if (!snapshot) return true;
  return evaluate(snapshot, store.get(actorKey(snapshot.actor)), area);
}

/** Account switch / logout: invalidate every actor's snapshots. */
export function clear(): void {
  store.clear();
  globalEpoch += 1;
}
