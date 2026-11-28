import { afterEach, expect, it, vi } from "vitest";
import { groupPermissions, saveGroupSettings } from "./groupManagement";

const { getAuthHeaders } = vi.hoisted(() => ({ getAuthHeaders: vi.fn() }));
vi.mock("./api", () => ({ API_URL: "http://api.test/api", getAuthHeaders }));
afterEach(() => vi.unstubAllGlobals());

it("keeps owner and admin authority distinct, including when archived", () => {
  const owner = groupPermissions("owner", false);
  expect(owner).toMatchObject({ manage: true, assign: true, leave: false, archive: true });
  expect(owner.canRemove("admin", true)).toBe(true);
  expect(owner.canRemove("member", false)).toBe(false);
  const admin = groupPermissions("admin", false);
  expect(admin).toMatchObject({ manage: true, assign: false, leave: true, archive: false });
  expect(admin.canRemove("member", true)).toBe(true);
  expect(admin.canRemove("admin", true)).toBe(false);
  expect(admin.canRemove("owner", true)).toBe(false);
  expect(groupPermissions("member", false)).toMatchObject({ manage: false, assign: false, leave: true, archive: false });
  expect(groupPermissions("owner", true)).toMatchObject({ manage: false, assign: false, leave: false, archive: true });
  expect(groupPermissions("owner", true).canRemove("member", true)).toBe(false);
});

it("rejects a stale actor before dispatching a group write", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  getAuthHeaders.mockResolvedValue({});
  await expect(saveGroupSettings("old-actor", "trip", "New name", null)).rejects.toThrow("session changed");
  expect(getAuthHeaders).toHaveBeenCalledWith(true, "old-actor");
  expect(fetch).not.toHaveBeenCalled();
});
