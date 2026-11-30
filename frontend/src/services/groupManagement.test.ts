import { afterEach, expect, it, vi } from "vitest";
import { createGroup, groupAction, groupPermissions, saveGroupSettings } from "./groupManagement";

const { getAuthHeaders } = vi.hoisted(() => ({ getAuthHeaders: vi.fn() }));
vi.mock("./api", () => ({ API_URL: "http://api.test/api", getAuthHeaders }));
afterEach(() => vi.unstubAllGlobals());

it("sends the selected friends only as invitee IDs on creation", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "new-group" }), { status: 201 }));
  vi.stubGlobal("fetch", fetch);
  getAuthHeaders.mockResolvedValue({ Authorization: "Bearer test" });
  await expect(createGroup("owner", "Trip", ["friend-b"])).resolves.toEqual({ id: "new-group" });
  expect(fetch).toHaveBeenCalledOnce();
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe("http://api.test/api/groups/");
  expect(init.method).toBe("POST");
  expect(JSON.parse(init.body)).toEqual({ name: "Trip", invitee_ids: ["friend-b"] });
});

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

it("archives and restores with the existing owner routes and preserves conflicts", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ detail: "Resolve pending payments first." }), { status: 409 }));
  vi.stubGlobal("fetch", fetch);
  getAuthHeaders.mockResolvedValue({ Authorization: "Bearer test" });
  await expect(groupAction("owner", "trip", "archive")).resolves.toBeUndefined();
  await expect(groupAction("owner", "trip", "restore")).resolves.toBeUndefined();
  await expect(groupAction("owner", "trip", "archive")).rejects.toThrow("Resolve pending payments first.");
  expect(fetch.mock.calls.map(([url, req]) => [url, req.method])).toEqual([
    ["http://api.test/api/groups/trip/archive", "POST"], ["http://api.test/api/groups/trip/restore", "POST"], ["http://api.test/api/groups/trip/archive", "POST"],
  ]);
});
