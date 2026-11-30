/** Structural group row accepted from authorized group/financial summaries. */
export type EligibleGroup = {
  id: string;
  name: string;
  image_url?: string | null;
  archived?: boolean;
  archived_at?: string | null;
  membership?: string;
  direct?: boolean;
  active?: boolean;
};

/**
 * Accepts both the friend-summary shape (`status` at the top) and the friendship
 * shape (`friend` nested with `status`). Existing direct-group ids are reused.
 */
export type EligibleFriend = {
  id?: string;
  realname?: string;
  username?: string;
  name?: string;
  status?: string;
  friendship_status?: string;
  directContextId?: string | null;
  direct_context_id?: string | null;
  groups?: readonly EligibleGroup[];
  friend?: { id: string; realname?: string; username?: string };
};

export type EligibleRoute =
  | {
      pathname: "/otherTab/addExpense";
      params: { groupId: string };
    }
  | {
      pathname: "/otherTab/addExpense";
      params: { groupId: string; directContext: "1" };
    };

export type EligibleContext = {
  id: string;
  label: string;
  kind: "group" | "direct";
  friendId?: string;
  route: EligibleRoute;
};

const ACCEPTED_STATUSES = new Set(["friend", "accepted", "accepted_friend"]);

function isActive(group: EligibleGroup): boolean {
  const archivedAt = group.archived_at;
  return (
    group.active !== false &&
    group.archived !== true &&
    group.membership !== "historical" &&
    !(typeof archivedAt === "string" && archivedAt.trim().length > 0)
  );
}

function friendId(friend: EligibleFriend): string {
  const id = friend.friend?.id ?? friend.id;
  return typeof id === "string" ? id.trim() : "";
}

function friendLabel(friend: EligibleFriend): string {
  const name =
    friend.realname?.trim() ||
    friend.friend?.realname?.trim() ||
    friend.name?.trim() ||
    friend.username?.trim() ||
    friend.friend?.username?.trim();
  return name || "Friend";
}

function directGroupId(friend: EligibleFriend, groups: readonly EligibleGroup[]): string {
  const explicit = friend.directContextId ?? friend.direct_context_id;
  if (typeof explicit === "string" && explicit.trim()) return explicit.trim();
  const own = (friend.groups ?? []).find((group) => group.direct === true && isActive(group));
  if (own && own.id.trim()) return own.id.trim();
  const shared = groups.filter((group) => group.direct === true && isActive(group));
  // Never guess which friend owns an ambiguous set of direct groups.
  return shared.length === 1 && shared[0].id.trim() ? shared[0].id.trim() : "";
}

/**
 * Builds the Add Expense context picker. Only active, non-archived groups are
 * eligible; a direct context requires an accepted friendship and an already
 * existing direct group id so no duplicate direct group is ever created.
 */
export function eligibleContexts(
  groups: readonly EligibleGroup[],
  friends: readonly EligibleFriend[],
): EligibleContext[] {
  const groupRows = Array.isArray(groups) ? groups : [];
  const friendRows = Array.isArray(friends) ? friends : [];
  const contexts = new Map<string, EligibleContext>();

  for (const group of groupRows) {
    if (!group || typeof group.id !== "string" || !group.id.trim() || !isActive(group)) continue;
    contexts.set(group.id, {
      id: group.id,
      label: typeof group.name === "string" && group.name.trim() ? group.name.trim() : "Group",
      kind: "group",
      route: { pathname: "/otherTab/addExpense", params: { groupId: group.id } },
    });
  }

  for (const friend of friendRows) {
    if (!friend) continue;
    const status = friend.status ?? friend.friendship_status ?? "";
    if (!ACCEPTED_STATUSES.has(status)) continue;
    const id = friendId(friend);
    const groupId = directGroupId(friend, groupRows);
    if (!id || !groupId) continue;
    // Overwriting by id keeps a direct group from appearing twice.
    contexts.set(groupId, {
      id: groupId,
      label: `${friendLabel(friend)} (Direct)`,
      kind: "direct",
      friendId: id,
      route: {
        pathname: "/otherTab/addExpense",
        params: { groupId, directContext: "1" },
      },
    });
  }

  return [...contexts.values()];
}
