import { useSyncExternalStore } from "react";
import { apiRequest } from "./apiClient";
import type {
  FriendDetail,
  FriendSummary,
  Person,
  SharedGroup,
} from "./finance";

export type FriendFinancialSummary = FriendSummary;
export type { FriendDetail, FriendSummary, Person, SharedGroup } from "./finance";

export type FriendRequestRead = {
  id: string;
  sender_id: string;
  receiver_id: string;
  status: string;
  sender: Person;
  receiver: Person;
  created_at: string;
  resolved_at: string | null;
};

export type FriendBadge = { count: number };
export type FriendshipStatus = "friend" | "not_friend" | "pending_outgoing" | "pending_incoming";
export type FriendshipRead = { friend: Person; status: FriendshipStatus };
export type DirectContext = {
  id: string;
  name: string;
  image_url: string | null;
  created: boolean;
  owner_id: string;
};

export function getFriendFinancialSummary(actor: string, signal?: AbortSignal) {
  return apiRequest<FriendFinancialSummary[]>("/friends/financial-summary", { actor, signal });
}

/** Friend picker data comes from the same authorized summary as the friends list. */
export async function getFriends(userId: string, query: string = "") {
  const summaries = await getFriendFinancialSummary(userId);
  const friends = summaries.map(({ id, username, realname, image_url }) => ({
    id, username, realname, image_url,
  }));
  const normalized = query.trim().toLowerCase();
  if (!normalized) return friends;
  return friends.filter((friend) =>
    friend.username.toLowerCase().includes(normalized) ||
    friend.realname.toLowerCase().includes(normalized));
}

export function getFriendRequests(actor: string, direction: "incoming" | "outgoing" = "incoming") {
  return apiRequest<FriendRequestRead[]>(`/friends/requests/${direction}`, { actor });
}

export function getFriendBadge(actor: string) {
  return apiRequest<FriendBadge>("/friends/badge", { actor });
}

type BadgeSnapshot = { actor: string | null; count: number };
let badgeSnapshot: BadgeSnapshot = { actor: null, count: 0 };
const badgeListeners = new Set<() => void>();

/** Account-scoped pending badge. Switching accounts never reuses a stale count. */
export const friendBadgeStore = {
  subscribe(listener: () => void) {
    badgeListeners.add(listener);
    return () => { badgeListeners.delete(listener); };
  },
  getSnapshot: () => badgeSnapshot,
  set(actor: string, count: number) {
    const next = { actor, count };
    if (badgeSnapshot.actor === next.actor && badgeSnapshot.count === next.count) return;
    badgeSnapshot = next;
    badgeListeners.forEach((listener) => listener());
  },
  clear() {
    friendBadgeStore.set("", 0);
  },
};

export function useFriendBadge(actor: string | null) {
  const snapshot = useSyncExternalStore(
    friendBadgeStore.subscribe,
    friendBadgeStore.getSnapshot,
    friendBadgeStore.getSnapshot,
  );
  return snapshot.actor === actor ? snapshot.count : 0;
}

export async function refreshFriendBadge(actor: string, expectedActor: string = actor) {
  if (!actor || actor !== expectedActor) return;
  try {
    const result = await getFriendBadge(actor);
    if (expectedActor === actor) friendBadgeStore.set(actor, result.count);
  } catch {
    // Keep the last known badge; a transient failure must not hide requests.
  }
}

export function getFriendshipStatus(userId: string, actor: string) {
  return apiRequest<FriendshipRead>(`/friends/status/${encodeURIComponent(userId)}`, { actor });
}

export function getFriendDetail(friendId: string, actor: string) {
  return apiRequest<FriendDetail>(`/friends/${encodeURIComponent(friendId)}/detail`, { actor });
}

export function createDirectContext(friendId: string, actor: string) {
  return apiRequest<DirectContext>(`/friends/${encodeURIComponent(friendId)}/direct-context`, {
    actor,
    method: "POST",
  });
}

export function sendFriendRequest(receiverId: string, actor: string, idempotencyKey: string) {
  if (receiverId === actor) throw new Error("You cannot send a friend request to yourself.");
  return apiRequest<FriendRequestRead>("/friends/requests", {
    actor,
    method: "POST",
    body: JSON.stringify({ receiver_id: receiverId, idempotency_key: idempotencyKey }),
  });
}

export function acceptFriendRequest(requestId: string, actor: string) {
  return apiRequest<FriendRequestRead>(
    `/friends/requests/${encodeURIComponent(requestId)}/accept`,
    { actor, method: "POST" },
  );
}

export function declineFriendRequest(requestId: string, actor: string) {
  return apiRequest<FriendRequestRead>(
    `/friends/requests/${encodeURIComponent(requestId)}/decline`,
    { actor, method: "POST" },
  );
}

export function cancelFriendRequest(requestId: string, actor: string) {
  return apiRequest<FriendRequestRead>(
    `/friends/requests/${encodeURIComponent(requestId)}/cancel`,
    { actor, method: "POST" },
  );
}

export function removeFriend(friendId: string, actor: string) {
  return apiRequest<void>(`/friends/${encodeURIComponent(friendId)}`, {
    actor,
    method: "DELETE",
  });
}

/** Backward-compatible names used by older screens. */
export const postFriend = acceptFriendRequest;
export const postFriendRequest = sendFriendRequest;

/** A direct group is shared by an unordered pair, so both directions match. */
export function directPairKey(first: string, second: string): string {
  return [first, second].sort().join(":");
}

export function findDirectGroup(groups: SharedGroup[]) {
  return groups.find((group) => group.direct) ?? null;
}
