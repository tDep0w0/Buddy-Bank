import { beforeEach, describe, expect, it, vi } from "vitest";
import { getGroups } from "./group";
import { createLatestRequest } from "./latestRequest";

const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("./supabase", () => ({ supabase: { from } }));

const group = { id: "trip", name: "Summer Trip", image_url: null };

function mockGroups(filteredRows: unknown[]) {
  const ilike = vi.fn(async () => ({ data: filteredRows, error: null }));
  const eq = vi.fn(() => Object.assign(Promise.resolve({ data: [{ group, balance: 5 }, { group: null, balance: 8 }], error: null }), { ilike, eq }));
  const select = vi.fn(() => ({ eq }));
  from.mockReturnValue({ select });
  return { select, eq, ilike };
}

describe("group search", () => {
  beforeEach(() => from.mockReset());

  it("uses an inner relation and case-insensitive partial match", async () => {
    const { select, eq, ilike } = mockGroups([{ group, balance: 5 }]);
    await expect(getGroups("actor", "  mMeR ")).resolves.toEqual([{ ...group, balance: 5 }]);
    expect(select).toHaveBeenCalledWith(expect.stringContaining("group:group!user_group_group_id_fkey!inner"));
    expect(eq).toHaveBeenCalledWith("user_id", "actor");
    expect(eq).toHaveBeenCalledWith("active", true);
    expect(ilike).toHaveBeenCalledWith("group.name", "%mMeR%");
  });

  it("does not filter an empty search and never returns null relationships", async () => {
    const { ilike } = mockGroups([]);
    await expect(getGroups("actor", " ")).resolves.toEqual([{ ...group, balance: 5 }]);
    expect(ilike).not.toHaveBeenCalled();
  });

  it("returns no rows for no match", async () => {
    mockGroups([]);
    await expect(getGroups("actor", "missing")).resolves.toEqual([]);
  });

  it("ignores old responses during debounce and after refresh", () => {
    const latest = createLatestRequest();
    const old = latest.start();
    latest.invalidate();
    expect(old()).toBe(false);
    const search = latest.start();
    const refresh = latest.start();
    expect(search()).toBe(false);
    expect(refresh()).toBe(true);
  });
});
