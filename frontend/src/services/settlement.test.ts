import { afterEach, describe, expect, it, vi } from "vitest";
import { createSubmissionGate } from "./money";
import { getSettlementHistory, postSettlement, SettlementApiError,
  canRecordSettlement, createOrReuseSettlementIntent, isSettlementConflict,
  parseSettlementHistory,
} from "./settlement";

const mockedApi = vi.hoisted(() => ({ getAuthHeaders: vi.fn() }));

vi.mock("./api", () => ({
  API_URL: "http://test.local/api",
  getAuthHeaders: mockedApi.getAuthHeaders,
}));

afterEach(() => {
  vi.unstubAllGlobals();
  mockedApi.getAuthHeaders.mockReset();
  mockedApi.getAuthHeaders.mockImplementation(async (json = false) => ({
    Authorization: "Bearer settlement-test-token",
    ...(json ? { "Content-Type": "application/json" } : {}),
  }));
});

mockedApi.getAuthHeaders.mockImplementation(async (json = false) => ({
  Authorization: "Bearer settlement-test-token",
  ...(json ? { "Content-Type": "application/json" } : {}),
}));

const intent = {
  groupId: "group-1",
  lenderId: "lender-1",
  amount: "12.34",
  idempotencyKey: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
};

const settlement = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  group_id: "group-1",
  borrower_id: "borrower-1",
  lender_id: "lender-1",
  amount: "12.34",
  recorded_by: "borrower-1",
  idempotency_key: intent.idempotencyKey,
  created_at: "2026-11-27T12:00:00Z",
};

describe("settlement API client", () => {
  it("sends authenticated full-settlement requests with exact Decimal strings", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(settlement), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(postSettlement(intent)).resolves.toEqual(settlement);
    const [url, init] = (fetchMock.mock.calls as unknown as [string, RequestInit][])[0];
    expect(url).toBe("http://test.local/api/groups/group-1/settlements");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      Authorization: "Bearer settlement-test-token",
      "Content-Type": "application/json",
    });
    expect(JSON.parse(String(init.body))).toEqual({
      lender_id: "lender-1",
      amount: "12.34",
      idempotency_key: intent.idempotencyKey,
    });
    expect(typeof JSON.parse(String(init.body)).amount).toBe("string");
  });

  it("refuses to call the API without an authenticated bearer token", async () => {
    mockedApi.getAuthHeaders.mockImplementationOnce(async () => ({}));
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(postSettlement(intent)).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates one key for a logical request and reuses it on retry", () => {
    const keyFactory = vi.fn(() => "cccccccc-cccc-4ccc-8ccc-cccccccccccc");
    const first = createOrReuseSettlementIntent(null, "group-1", "lender-1", "12.34", keyFactory);
    const retry = createOrReuseSettlementIntent(first, "group-1", "lender-1", "12.34", keyFactory);

    expect(retry).toBe(first);
    expect(retry.idempotencyKey).toBe("cccccccc-cccc-4ccc-8ccc-cccccccccccc");
    expect(keyFactory).toHaveBeenCalledTimes(1);
  });

  it("allows only the borrower to record a non-self settlement", () => {
    expect(canRecordSettlement({ borrower_id: "borrower-1", lender_id: "lender-1" }, "borrower-1")).toBe(true);
    expect(canRecordSettlement({ borrower_id: "borrower-1", lender_id: "lender-1" }, "lender-1")).toBe(false);
    expect(canRecordSettlement({ borrower_id: "borrower-1", lender_id: "lender-1" }, "outsider")).toBe(false);
    expect(canRecordSettlement({ borrower_id: "borrower-1", lender_id: "borrower-1" }, "borrower-1")).toBe(false);
  });

  it("surfaces stale-debt conflicts for the screen to refresh", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(
      JSON.stringify({ detail: "amount must equal the current outstanding debt" }),
      { status: 409 },
    )));

    let caught: unknown;
    try {
      await postSettlement(intent);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SettlementApiError);
    expect(isSettlementConflict(caught)).toBe(true);
    expect(caught).toMatchObject({ status: 409 });
  });

  it("prevents duplicate submissions while a request is in flight", async () => {
    const gate = createSubmissionGate();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(settlement), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    let release!: () => void;
    const pending = gate.run(async () => {
      await new Promise<void>((resolve) => { release = resolve; });
      return postSettlement(intent);
    });

    expect(await gate.run(() => postSettlement(intent))).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
    release();
    await expect(pending).resolves.toEqual(settlement);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("loads and parses group history through the authenticated endpoint", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify([settlement]), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getSettlementHistory("group/one")).resolves.toEqual([settlement]);
    const [url, init] = (fetchMock.mock.calls as unknown as [string, RequestInit][])[0];
    expect(url).toBe("http://test.local/api/groups/group%2Fone/settlements");
    expect(init.headers).toMatchObject({ Authorization: "Bearer settlement-test-token" });
  });

  it("rejects malformed history and non-exact amount strings", () => {
    expect(() => parseSettlementHistory({ settlements: [] })).toThrow();
    expect(() => parseSettlementHistory([{ ...settlement, amount: 12.34 }])).toThrow();
    expect(() => parseSettlementHistory([{ ...settlement, amount: "12.345" }])).toThrow();
  });
});
