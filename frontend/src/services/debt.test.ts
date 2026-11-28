import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDebts, getLegacyPaidDebts } from "./debt";

const mockedApi = vi.hoisted(() => ({ getAuthHeaders: vi.fn() }));

vi.mock("./api", () => ({
  API_URL: "http://test.local/api",
  getAuthHeaders: mockedApi.getAuthHeaders,
}));

const edge = {
  group_id: "group-1",
  group_name: "Weekend trip",
  borrower_id: "borrower-1",
  lender_id: "lender-1",
  borrower_name: "Casey",
  lender_name: "Alex",
  amount: "40.00",
  can_record: true,
  legacy: false,
};

beforeEach(() => {
  mockedApi.getAuthHeaders.mockImplementation(async (json = false, actor?: string) => ({
    Authorization: actor === "actor-1" ? "Bearer debt-token" : "",
    ...(json ? { "Content-Type": "application/json" } : {}),
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  mockedApi.getAuthHeaders.mockReset();
});

describe("debt reads", () => {
  it("loads directed outstanding debts from the authorized group endpoint", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify([edge]), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getDebts("group/one", "actor-1")).resolves.toEqual([edge]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://test.local/api/groups/group%2Fone/debts");
    expect(init.method).toBeUndefined();
    expect(init.headers).toMatchObject({ Authorization: "Bearer debt-token" });
  });

  it("reads only applied legacy history from the settlement read endpoint", async () => {
    const paid = {
      group_id: "group-1",
      borrower_id: "borrower-1",
      lender_id: "lender-1",
      amount: "70.00",
      borrower_name: "Casey",
      lender_name: "Alex",
      created_at: "2026-11-27T12:00:00Z",
    };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify([paid, { group_id: "group-1" }]), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getLegacyPaidDebts("group-1", "actor-1")).resolves.toEqual([paid]);
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe("http://test.local/api/groups/group-1/settlements");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not read debts for a different account", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(getDebts("group-1", "actor-2")).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
