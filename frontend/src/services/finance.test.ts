import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  activityDescription,
  activityIsAvailable,
  activityLabel,
  type ActivityRead,
} from "./activity";
import {
  getActivity,
  getFinancialSummary,
  getFriendActivity,
  getGroupActivity,
  getPaymentReports,
  pendingReportCents,
  summarizeFinancialActivity,
  type PaymentReportItem,
} from "./finance";

const mockedApi = vi.hoisted(() => ({ getAuthHeaders: vi.fn() }));

vi.mock("./api", () => ({
  API_URL: "http://test.local/api",
  getAuthHeaders: mockedApi.getAuthHeaders,
}));

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200 });
}

const event: ActivityRead = {
  id: "event-1",
  group_id: "group-1",
  group_name: "Weekend trip",
  event_type: "payment_confirmed",
  actor_id: "lender-1",
  actor_name: "Alex",
  subject_type: "settlement",
  subject_id: "settlement-1",
  amount: "40.00",
  occurred_on: "2026-01-02",
  metadata: { settlement_id: "settlement-1" },
  created_at: "2026-11-27T12:00:00Z",
};

const report = (overrides: Partial<PaymentReportItem> = {}): PaymentReportItem => ({
  id: "report-1",
  group_id: "group-1",
  group_name: "Weekend trip",
  borrower_id: "borrower-1",
  borrower_name: "Casey",
  lender_id: "lender-1",
  lender_name: "Alex",
  amount: "40.00",
  status: "reported",
  payment_method: "cash",
  note: null,
  occurred_on: null,
  created_at: "2026-11-27T12:00:00Z",
  can_confirm: true,
  can_cancel: false,
  ...overrides,
});

beforeEach(() => {
  mockedApi.getAuthHeaders.mockImplementation(async (json = false, actor?: string) => ({
    Authorization: actor === "actor-1" ? "Bearer finance-token" : "",
    ...(json ? { "Content-Type": "application/json" } : {}),
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  mockedApi.getAuthHeaders.mockReset();
});

describe("finance reads", () => {
  it("loads the account summary from the authorized summary endpoint", async () => {
    const summary = { you_owe: "20.00", owed_to_you: "50.00", net: "30.00", groups: [] };
    const fetchMock = vi.fn(async () => jsonResponse(summary));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getFinancialSummary("actor-1")).resolves.toEqual(summary);
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe("http://test.local/api/friends/summary");
    expect(mockedApi.getAuthHeaders).toHaveBeenCalledWith(false, "actor-1");
  });

  it("reads incoming and outgoing pending reports from distinct endpoints", async () => {
    const fetchMock = vi.fn(async () => jsonResponse([report()]));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getPaymentReports("incoming", "actor-1")).resolves.toHaveLength(1);
    await expect(getPaymentReports("outgoing", "actor-1")).resolves.toHaveLength(1);
    expect(fetchMock.mock.calls.map((call) => (call as unknown as [string])[0])).toEqual([
      "http://test.local/api/finance/payment-reports/incoming",
      "http://test.local/api/finance/payment-reports/outgoing",
    ]);
  });

  it("passes limit and cursor through global and group activity reads", async () => {
    const fetchMock = vi.fn(async () => jsonResponse([event]));
    vi.stubGlobal("fetch", fetchMock);

    await getActivity("actor-1", { limit: 20, cursor: "2026-11-27T12:00:00Z|event-1" });
    await getGroupActivity("group/one", "actor-1", { limit: 50, cursor: "cursor|1" });
    expect(fetchMock.mock.calls.map((call) => (call as unknown as [string])[0])).toEqual([
      "http://test.local/api/finance/activity?limit=20&cursor=2026-11-27T12%3A00%3A00Z%7Cevent-1",
      "http://test.local/api/groups/group%2Fone/activity?limit=50&cursor=cursor%7C1",
    ]);
  });

  it("reads friend activity through the friendship-scoped endpoint", async () => {
    const fetchMock = vi.fn(async () => jsonResponse([event]));
    vi.stubGlobal("fetch", fetchMock);

    await getFriendActivity("friend/one", "actor-1", { limit: 50 });
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe(
      "http://test.local/api/friends/friend%2Fone/activity?limit=50",
    );
  });

  it("refuses activity reads for a different active account", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(getActivity("actor-2")).rejects.toMatchObject({ status: 401 });
    await expect(getFriendActivity("friend-1", "actor-2")).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reserves only pending reports, scoped by group, lender, and borrower", () => {
    const reports = [
      report(),
      report({ id: "report-2", amount: "10.00" }),
      report({ id: "report-3", status: "confirmed", amount: "999.00" }),
      report({ id: "report-4", group_id: "group-2", amount: "5.00" }),
    ];

    expect(pendingReportCents(reports)).toBe(5500);
    expect(pendingReportCents(reports, "group-1")).toBe(5000);
    expect(pendingReportCents(reports, "group-1", "lender-1", "borrower-1")).toBe(5000);
    expect(pendingReportCents(reports, "group-1", "other-lender")).toBe(0);
  });

  it("keeps confirmed balances separate from pending reservations", () => {
    const summary = { you_owe: "20.00", owed_to_you: "50.00", net: "30.00", groups: [] };
    const result = summarizeFinancialActivity(summary, [report(), report({ id: "report-2", amount: "10.00" })]);

    expect(result).toMatchObject({
      youOweCents: 2000,
      owedToYouCents: 5000,
      netCents: 3000,
      pendingCents: 5000,
      netLabel: "$30.00",
    });
  });

  it("labels known activity and marks unavailable subjects neutrally", () => {
    expect(activityLabel("payment_confirmed")).toBe("Payment confirmed");
    expect(activityLabel("unknown_event")).toBe("Account activity");
    expect(activityIsAvailable(event)).toBe(true);
    expect(activityDescription(event)).toBe("Alex confirmed an offline payment.");
    const deleted: ActivityRead = { ...event, metadata: { deleted: true, description: "Dinner" } };
    expect(activityIsAvailable(deleted)).toBe(false);
    expect(activityDescription(deleted)).toBe("The original record is no longer available.");
  });
});
