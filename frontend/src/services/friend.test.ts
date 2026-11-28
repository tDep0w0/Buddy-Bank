import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  acceptFriendRequest,
  cancelFriendRequest,
  createDirectContext,
  declineFriendRequest,
  directPairKey,
  findDirectGroup,
  friendBadgeStore,
  getFriendBadge,
  getFriendDetail,
  getFriendFinancialSummary,
  getFriendRequests,
  getFriendshipStatus,
  getFriends,
  refreshFriendBadge,
  removeFriend,
  sendFriendRequest,
} from "./friend";

const mockedApi = vi.hoisted(() => ({ getAuthHeaders: vi.fn() }));

vi.mock("./api", () => ({
  API_URL: "http://test.local/api",
  getAuthHeaders: mockedApi.getAuthHeaders,
}));

const friend = {
  id: "friend-1",
  sender_id: "friend-1",
  receiver_id: "actor-1",
  status: "pending",
  sender: { id: "friend-1", realname: "Alex", username: "alex", image_url: null },
  receiver: { id: "actor-1", realname: "Casey", username: "casey", image_url: null },
  created_at: "2026-11-27T12:00:00Z",
  resolved_at: null,
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

beforeEach(() => {
  friendBadgeStore.clear();
  mockedApi.getAuthHeaders.mockImplementation(async (json = false, actor?: string) => ({
    Authorization: actor === "actor-1" ? "Bearer friend-token" : "",
    ...(json ? { "Content-Type": "application/json" } : {}),
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  mockedApi.getAuthHeaders.mockReset();
});

describe("friendship API client", () => {
  it("loads incoming and outgoing requests through authorized paths only", async () => {
    const fetchMock = vi.fn(async () => jsonResponse([friend]));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getFriendRequests("actor-1", "incoming")).resolves.toEqual([friend]);
    await expect(getFriendRequests("actor-1", "outgoing")).resolves.toEqual([friend]);
    expect(fetchMock.mock.calls.map((call) => (call as unknown as [string])[0])).toEqual([
      "http://test.local/api/friends/requests/incoming",
      "http://test.local/api/friends/requests/outgoing",
    ]);
  });

  it("accepts, declines, and cancels requests with the correct actor-only routes", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(friend));
    vi.stubGlobal("fetch", fetchMock);

    await acceptFriendRequest("request/one", "actor-1");
    await declineFriendRequest("request/two", "actor-1");
    await cancelFriendRequest("request/three", "actor-1");

    expect(fetchMock.mock.calls.map((call) => {
      const [url, init] = call as unknown as [string, RequestInit];
      return [url, init.method];
    })).toEqual([
      ["http://test.local/api/friends/requests/request%2Fone/accept", "POST"],
      ["http://test.local/api/friends/requests/request%2Ftwo/decline", "POST"],
      ["http://test.local/api/friends/requests/request%2Fthree/cancel", "POST"],
    ]);
  });

  it("removes a friend through DELETE without touching request history", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(removeFriend("friend/1", "actor-1")).resolves.toBeUndefined();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://test.local/api/friends/friend%2F1");
    expect(init.method).toBe("DELETE");
  });

  it("sends a request with a stable idempotency key and refuses self-requests", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(friend));
    vi.stubGlobal("fetch", fetchMock);

    await sendFriendRequest("friend-1", "actor-1", "key-1");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://test.local/api/friends/requests");
    expect(JSON.parse(String(init.body))).toEqual({ receiver_id: "friend-1", idempotency_key: "key-1" });
    expect(() => sendFriendRequest("actor-1", "actor-1", "key-2")).toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refuses request mutations when the session belongs to another account", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(getFriendBadge("actor-2")).rejects.toMatchObject({ status: 401 });
    await expect(cancelFriendRequest("request-1", "actor-2")).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("derives the picker from the authorized financial summary and filters locally", async () => {
    const fetchMock = vi.fn(async () => jsonResponse([
      { id: "friend-1", realname: "Alex Rivera", username: "alex", image_url: null, status: "friend", you_owe: "0.00", owed_to_you: "5.00", groups: [] },
      { id: "friend-2", realname: "Sam Lee", username: "sam", image_url: null, status: "friend", you_owe: "0.00", owed_to_you: "0.00", groups: [] },
    ]));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getFriends("actor-1", "sam")).resolves.toEqual([
      { id: "friend-2", username: "sam", realname: "Sam Lee", image_url: null },
    ]);
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe("http://test.local/api/friends/financial-summary");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reads friendship status, detail, and direct context via the account-scoped API", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ id: "group-1" }));
    vi.stubGlobal("fetch", fetchMock);

    await getFriendshipStatus("friend/1", "actor-1");
    await getFriendDetail("friend/1", "actor-1");
    await createDirectContext("friend/1", "actor-1");
    expect(fetchMock.mock.calls.map((call) => {
      const [url, init] = call as unknown as [string, RequestInit];
      return [url, init.method];
    })).toEqual([
      ["http://test.local/api/friends/status/friend%2F1", undefined],
      ["http://test.local/api/friends/friend%2F1/detail", undefined],
      ["http://test.local/api/friends/friend%2F1/direct-context", "POST"],
    ]);
    const contextCall = fetchMock.mock.calls[2] as unknown as [string, RequestInit];
    expect(contextCall[1].body).toBeUndefined();
  });

  it("treats a direct pair as unordered and finds the direct context", async () => {
    const groups = [
      { id: "ordinary", name: "Trip", image_url: null, archived: false, membership: "active" as const, direct: false, you_owe: "0.00", owed_to_you: "0.00" },
      { id: "direct", name: "Alex and Casey", image_url: null, archived: false, membership: "active" as const, direct: true, you_owe: "0.00", owed_to_you: "0.00" },
    ];

    expect(directPairKey("user-a", "user-b")).toBe(directPairKey("user-b", "user-a"));
    expect(findDirectGroup(groups)?.id).toBe("direct");
  });

  it("keeps the badge account-scoped and refreshes it after a mutation", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ count: 3 }));
    vi.stubGlobal("fetch", fetchMock);

    await refreshFriendBadge("actor-1");
    expect(friendBadgeStore.getSnapshot()).toEqual({ actor: "actor-1", count: 3 });
    await refreshFriendBadge("actor-2", "actor-1");
    expect(friendBadgeStore.getSnapshot()).toEqual({ actor: "actor-1", count: 3 });
    friendBadgeStore.clear();
    expect(friendBadgeStore.getSnapshot().count).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("loads the friend financial summary for one actor only", async () => {
    const fetchMock = vi.fn(async () => jsonResponse([]));
    vi.stubGlobal("fetch", fetchMock);

    await getFriendFinancialSummary("actor-1");
    expect(mockedApi.getAuthHeaders).toHaveBeenCalledWith(false, "actor-1");
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe("http://test.local/api/friends/financial-summary");
  });
});
