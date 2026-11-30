import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError, apiRequest, cancelApiReads, errorMessage, retryUncertain } from "./apiClient";

const mockedApi = vi.hoisted(() => ({
  API_URL: "http://test.local/api",
  getAuthHeaders: vi.fn(),
}));

vi.mock("./api", () => ({
  API_URL: mockedApi.API_URL,
  getAuthHeaders: mockedApi.getAuthHeaders,
}));

beforeEach(() => {
  mockedApi.getAuthHeaders.mockImplementation(async (json = false, actor?: string) => ({
    ...(actor ? { "X-Actor": actor } : {}),
    Authorization: "Bearer api-client-token",
    ...(json ? { "Content-Type": "application/json" } : {}),
  }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  mockedApi.getAuthHeaders.mockReset();
});

describe("authorized API client", () => {
  it("deduplicates only identical in-flight actor reads and does not cache settled data", async () => {
    const fetchMock = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    const first = apiRequest("/friends/summary", { actor: "a" });
    expect(apiRequest("/friends/summary", { actor: "a" })).toBe(first);
    await Promise.all([first, apiRequest("/friends/summary", { actor: "b" })]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await apiRequest("/friends/summary", { actor: "a" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("bounds a native request that never settles, even without an explicit timeout", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    const result = expect(apiRequest("/finance/activity", { actor: "a" })).rejects.toMatchObject({ detail: { category: "timeout" } });
    await vi.advanceTimersByTimeAsync(8_000);
    await result;
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("keeps caller cancellation independent and cancels old shared reads at logout", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    const controller = new AbortController();
    const privateRead = apiRequest("/finance/activity", { actor: "a", signal: controller.signal });
    const shared = apiRequest("/finance/activity", { actor: "a" });
    expect(privateRead).not.toBe(shared);
    const first = expect(privateRead).rejects.toMatchObject({ detail: { category: "cancelled" } });
    const second = expect(shared).rejects.toMatchObject({ detail: { category: "cancelled" } });
    controller.abort();
    await first;
    cancelApiReads();
    await second;
  });

  it("does not retry a transport failure on a financial mutation", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("native transport"));
    vi.stubGlobal("fetch", fetchMock);
    await expect(apiRequest("/payment", { actor: "a", method: "POST" })).rejects.toMatchObject({ detail: { category: "network" } });
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("rejects local requests before fetch when there is no bearer token", async () => {
    mockedApi.getAuthHeaders.mockResolvedValueOnce({});
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest("/friends/summary", { actor: "actor-1" })).rejects.toMatchObject({
      status: 401,
      name: "ApiClientError",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("binds every request to the actor that was active on the screen", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest("/groups/group-1/debts", { actor: "actor-1" })).resolves.toEqual({ ok: true });
    expect(mockedApi.getAuthHeaders).toHaveBeenCalledWith(false, "actor-1");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://test.local/api/groups/group-1/debts");
    expect(init.headers).toMatchObject({ Authorization: "Bearer api-client-token", "X-Actor": "actor-1" });
  });

  it("does not send a bearer token when the session belongs to another actor", async () => {
    mockedApi.getAuthHeaders.mockResolvedValueOnce({});
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest("/finance/activity", { actor: "new-account" })).rejects.toBeInstanceOf(ApiClientError);
    expect(mockedApi.getAuthHeaders).toHaveBeenCalledWith(false, "new-account");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses the backend detail message and preserves HTTP status on errors", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(
      JSON.stringify({ detail: "Only the lender can confirm this report." }),
      { status: 403 },
    )));

    await expect(apiRequest("/groups/g/payment-reports/r/confirm", { actor: "a", method: "POST" }))
      .rejects.toMatchObject({
        status: 403,
        message: "Only the lender can confirm this report.",
      });
  });

  it("maps duplicate confirmation conflicts to a refreshable error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(
      JSON.stringify({ detail: "This report was already confirmed." }),
      { status: 409 },
    )));

    const caught = await apiRequest("/x", { actor: "a" }).catch((error: unknown) => error);
    expect(caught).toBeInstanceOf(ApiClientError);
    expect(errorMessage(409, "Already confirmed", "")).toBe("Already confirmed");
  });

  it("aborts a request after the configured timeout", async () => {
    let requestSignal: AbortSignal | undefined;
    vi.stubGlobal("fetch", vi.fn((_url: string, init: RequestInit) => {
      requestSignal = init.signal ?? undefined;
      return new Promise((_resolve, reject) => {
        requestSignal?.addEventListener("abort", () => reject(new Error("Request timed out.")));
      });
    }));

    await expect(apiRequest("/x", { actor: "a", timeoutMs: 10 })).rejects.toThrow("Request timed out.");
    expect(requestSignal?.aborted).toBe(true);
  });

  it("retries uncertain outcomes but not definite validation failures", async () => {
    const uncertain = vi.fn()
      .mockRejectedValueOnce(new ApiClientError(503, null, "Server unavailable"))
      .mockResolvedValueOnce("done");
    const definite = vi.fn().mockRejectedValue(new ApiClientError(422, null, "Invalid body"));

    await expect(retryUncertain(uncertain, (error) => error instanceof ApiClientError && error.status >= 500, 1))
      .resolves.toBe("done");
    await expect(retryUncertain(definite, (error) => error instanceof ApiClientError && error.status >= 500, 1))
      .rejects.toMatchObject({ status: 422 });
    expect(uncertain).toHaveBeenCalledTimes(2);
    expect(definite).toHaveBeenCalledTimes(1);
  });
});
