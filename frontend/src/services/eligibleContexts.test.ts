import { describe, expect, it } from "vitest";
import { eligibleContexts, type EligibleFriend, type EligibleGroup } from "./eligibleContexts";

const group = (overrides: Partial<EligibleGroup> = {}): EligibleGroup => ({
  id: "group-1",
  name: "Weekend trip",
  archived: false,
  membership: "active",
  direct: false,
  ...overrides,
});

const friend = (overrides: Partial<EligibleFriend> = {}): EligibleFriend => ({
  id: "friend-1",
  realname: "Alex",
  username: "alex",
  status: "friend",
  ...overrides,
});

describe("eligibleContexts", () => {
  it("offers active non-archived groups with exact Expo Router params", () => {
    expect(
      eligibleContexts(
        [
          group(),
          group({ id: "group-2", name: "Roommates", archived_at: null }),
        ],
        [],
      ),
    ).toEqual([
      {
        id: "group-1",
        label: "Weekend trip",
        kind: "group",
        route: { pathname: "/otherTab/addExpense", params: { groupId: "group-1" } },
      },
      {
        id: "group-2",
        label: "Roommates",
        kind: "group",
        route: { pathname: "/otherTab/addExpense", params: { groupId: "group-2" } },
      },
    ]);
  });

  it("excludes archived and historical groups", () => {
    const result = eligibleContexts(
      [
        group({ id: "archived-flag", name: "Old", archived: true }),
        group({ id: "archived-at", name: "Older", archived_at: "2026-01-01T00:00:00Z" }),
        group({ id: "historical", name: "Past", membership: "historical" }),
        group({ id: "inactive", name: "Left", active: false }),
        group({ id: "live", name: "Live" }),
      ],
      [],
    );

    expect(result.map((context) => context.id)).toEqual(["live"]);
  });

  it("adds a direct context only for an accepted friendship", () => {
    const direct = group({ id: "direct-1", name: "Alex and Casey", direct: true });
    const result = eligibleContexts(
      [group(), direct],
      [friend({ groups: [direct] }), friend({ id: "friend-2", status: "pending_outgoing" })],
    );

    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ id: "group-1", kind: "group" });
    expect(result[1]).toEqual({
      id: "direct-1",
      label: "Alex (Direct)",
      kind: "direct",
      friendId: "friend-1",
      route: {
        pathname: "/otherTab/addExpense",
        params: { groupId: "direct-1", directContext: "1" },
      },
    });
  });

  it("never offers a direct context for pending or removed friendships", () => {
    const direct = group({ id: "direct-1", name: "Alex", direct: true });
    const result = eligibleContexts(
      [direct],
      [
        friend({ status: "pending_incoming", groups: [direct] }),
        friend({ id: "friend-2", status: "not_friend", groups: [direct] }),
      ],
    );

    expect(result[0]).toMatchObject({
      id: "direct-1",
      kind: "group",
      route: { pathname: "/otherTab/addExpense", params: { groupId: "direct-1" } },
    });
  });

  it("reuses the existing direct group id instead of inventing a new context", () => {
    const result = eligibleContexts(
      [group(), group({ id: "direct-9", name: "Existing direct", direct: true })],
      [friend({ directContextId: "direct-9" })],
    );

    expect(result.map((context) => [context.id, context.kind])).toEqual([
      ["group-1", "group"],
      ["direct-9", "direct"],
    ]);
    expect(result[1]?.route).toEqual({
      pathname: "/otherTab/addExpense",
      params: { groupId: "direct-9", directContext: "1" },
    });
  });

  it("skips an archived direct group even for an accepted friend", () => {
    const archivedDirect = group({ id: "direct-1", name: "Alex", direct: true, archived: true });
    expect(
      eligibleContexts(
        [archivedDirect],
        [friend({ groups: [archivedDirect] })],
      ),
    ).toEqual([]);
  });

  it("supports the nested friendship status shape and snake_case direct id", () => {
    const result = eligibleContexts(
      [group()],
      [
        {
          friend: { id: "friend-3", realname: "Sam" },
          status: "accepted",
          direct_context_id: "direct-3",
        },
      ],
    );

    expect(result[1]).toMatchObject({
      id: "direct-3",
      label: "Sam (Direct)",
      friendId: "friend-3",
      kind: "direct",
    });
  });

  it("tolerates malformed input without producing unusable routes", () => {
    expect(eligibleContexts([] as unknown as EligibleGroup[], [] as unknown as EligibleFriend[])).toEqual([]);
    expect(
      eligibleContexts(
        [group()],
        [{ id: "friend-1", status: "friend" }],
      ).map((context) => context.kind),
    ).toEqual(["group"]);
  });
});
