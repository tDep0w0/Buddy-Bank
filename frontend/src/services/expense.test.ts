import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteExpense, ExpenseApiError, getExpense, postExpense, updateExpense } from "./expense";
import type { ExpenseCreateDto } from "@/types/expenseApi";

vi.mock("./api", () => ({
  API_URL: "http://test.local/api",
  getAuthHeaders: vi.fn(async (json: boolean) => ({ Authorization: "Bearer test-token", ...(json ? { "Content-Type": "application/json" } : {}) })),
}));

afterEach(() => vi.unstubAllGlobals());

const payload: ExpenseCreateDto = {
  payer_id: "user-a", group_id: "group-a", amount: "1.00", description: "Lunch", category: "general",
  splits: [{ user_id: "user-b", amount: "1.00" }], items: null, receipt_image_url: null,
};

describe("expense API client", () => {
  it("sends bearer auth and explicit decimal DTOs without creator input", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "e1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await postExpense(payload, "request-key", "user-a");
    const [url, init] = (fetchMock.mock.calls as unknown as [string, RequestInit][])[0];
    expect(url).toBe("http://test.local/api/expenses/");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-token");
    expect(init.headers).toMatchObject({ "Idempotency-Key": "request-key" });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(String(init.body))).toEqual(payload);
    expect(JSON.parse(String(init.body))).not.toHaveProperty("created_by");
  });

  it("loads details only from the authenticated FastAPI endpoint", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "expense-1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await getExpense("expense-1");
    const [url, init] = (fetchMock.mock.calls as unknown as [string, RequestInit][])[0];
    expect(url).toBe("http://test.local/api/expenses/expense-1");
    expect(init.headers).toMatchObject({ Authorization: "Bearer test-token" });
  });

  it("uses the loaded revision and leaves an unchanged receipt field omitted", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "expense-1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { receipt_image_url, ...update } = payload;
    expect(receipt_image_url).toBeNull();
    await updateExpense("expense-1", update, "revision", "user-a");
    const [, init] = (fetchMock.mock.calls as unknown as [string, RequestInit][])[0];
    expect(init.headers).toMatchObject({ "If-Match": '"revision"' });
    expect(JSON.parse(String(init.body))).not.toHaveProperty("receipt_image_url");
  });

  it.each([401, 403, 404, 409, 422])("preserves API error status %i and useful detail", async (status) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ detail: "contract error" }), { status })));
    await expect(getExpense("e1")).rejects.toMatchObject({ status, detail: "contract error" });
    await expect(getExpense("e1")).rejects.toBeInstanceOf(ExpenseApiError);
  });

  it("handles DELETE 204 without trying to decode a JSON body", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(deleteExpense("expense-1")).resolves.toBeUndefined();
    expect((fetchMock.mock.calls as unknown as [string, RequestInit][])[0][1].method).toBe("DELETE");
  });
});
