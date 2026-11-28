import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DebtEdge, PaymentReportItem } from "./finance";
import {
  approveCorrection,
  cancelPaymentReport,
  canCancelReport,
  canConfirmReport,
  canReportPayment,
  canRequestCorrection,
  canResolveCorrection,
  confirmPaymentReport,
  correctionReversalLabel,
  disputePaymentReport,
  getCorrections,
  getPaymentReportHistory,
  isConfirmedSettlement,
  isPaymentConflict,
  isPaymentOutcomeUncertain,
  isPendingReport,
  paymentStatusLabel,
  rejectCorrection,
  reportPayment,
  reportPaymentWithRetry,
  requestCorrection,
  type CorrectionRead,
  type SettlementRecord,
} from "./settlement";

const mockedApi = vi.hoisted(() => ({ getAuthHeaders: vi.fn() }));

vi.mock("./api", () => ({
  API_URL: "http://test.local/api",
  getAuthHeaders: mockedApi.getAuthHeaders,
}));

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

const baseRecord = {
  id: "settlement-1",
  group_id: "group-1",
  borrower_id: "borrower-1",
  lender_id: "lender-1",
  amount: "40.00",
  recorded_by: "borrower-1",
  idempotency_key: "key-1",
  created_at: "2026-11-27T12:00:00Z",
  status: "reported",
  financial_effect_applied: false,
  payment_method: "cash",
  note: "First part",
  occurred_on: "2026-01-02",
  confirmed_at: null,
  confirmed_by: null,
  disputed_at: null,
  disputed_by: null,
  cancelled_at: null,
  cancelled_by: null,
  reversal_correction_id: null,
};

const record = (overrides: Partial<SettlementRecord> = {}): SettlementRecord => ({ ...baseRecord, ...overrides });

const correction = (overrides: Partial<CorrectionRead> = {}): CorrectionRead => ({
  id: "correction-1",
  group_id: "group-1",
  settlement_id: "settlement-1",
  requester_id: "lender-1",
  approver_id: null,
  amount: "40.00",
  reason: "Wrong amount",
  status: "pending",
  idempotency_key: "correction-key-1",
  created_at: "2026-11-27T12:00:00Z",
  resolved_at: null,
  ...overrides,
});

const intent = {
  groupId: "group-1",
  lenderId: "lender-1",
  amount: "40.00",
  idempotencyKey: "key-1",
  paymentMethod: "cash" as const,
  note: "First part",
  occurredOn: "2026-01-02",
};

const debt: DebtEdge = {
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

const pendingItem: PaymentReportItem = {
  id: "settlement-1",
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
};

beforeEach(() => {
  mockedApi.getAuthHeaders.mockImplementation(async (json = false, actor?: string) => ({
    Authorization: actor === "borrower-1" ? "Bearer payment-token" : "",
    ...(json ? { "Content-Type": "application/json" } : {}),
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  mockedApi.getAuthHeaders.mockReset();
});

describe("payment report workflow", () => {
  it("reports a payment to payment-reports with exact decimal strings and metadata", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(record()));
    vi.stubGlobal("fetch", fetchMock);

    await expect(reportPayment(intent, "borrower-1")).resolves.toMatchObject({
      id: "settlement-1",
      status: "reported",
      financial_effect_applied: false,
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body));
    expect(url).toBe("http://test.local/api/groups/group-1/payment-reports");
    expect(url).not.toContain("/settlements");
    expect(body).toEqual({
      lender_id: "lender-1",
      amount: "40.00",
      idempotency_key: "key-1",
      payment_method: "cash",
      note: "First part",
      occurred_on: "2026-01-02",
    });
    expect(typeof body.amount).toBe("string");
    expect(body.amount).toMatch(/^\d+\.\d{2}$/);
  });

  it("does not report an invalid amount or unknown method", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    expect(() => reportPayment({ ...intent, amount: "40.001" }, "borrower-1")).toThrow();
    expect(() => reportPayment({ ...intent, paymentMethod: "card" as never }, "borrower-1")).toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses to submit without a token bound to the borrower", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(reportPayment(intent, "lender-1")).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("confirms, disputes, and cancels through report-only routes", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(record({ status: "confirmed", financial_effect_applied: true })));
    vi.stubGlobal("fetch", fetchMock);

    await confirmPaymentReport("group/one", "settlement/one", "borrower-1");
    await disputePaymentReport("group/one", "settlement/one", "borrower-1");
    await cancelPaymentReport("group/one", "settlement/one", "borrower-1");

    expect(fetchMock.mock.calls.map((call) => {
      const [url, init] = call as unknown as [string, RequestInit];
      return [url, init.method];
    })).toEqual([
      ["http://test.local/api/groups/group%2Fone/payment-reports/settlement%2Fone/confirm", "POST"],
      ["http://test.local/api/groups/group%2Fone/payment-reports/settlement%2Fone/dispute", "POST"],
      ["http://test.local/api/groups/group%2Fone/payment-reports/settlement%2Fone/cancel", "POST"],
    ]);
    expect(fetchMock.mock.calls.every((call) => !(call as unknown as [string])[0].includes("/settlements/"))).toBe(true);
  });

  it("surfaces a duplicate confirmation conflict without another balance change", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(
      { detail: "This report was already confirmed." },
      409,
    )));

    const caught = await confirmPaymentReport("group-1", "settlement-1", "borrower-1").catch((error: unknown) => error);
    expect(caught).toMatchObject({ status: 409, message: "This report was already confirmed." });
    expect(isPaymentConflict(caught)).toBe(true);
    expect(isPaymentOutcomeUncertain(caught)).toBe(false);
  });

  it("retries an uncertain report with the identical idempotency key", async () => {
    const bodies: string[] = [];
    let call = 0;
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      call += 1;
      if (call === 1) return jsonResponse({ detail: "Gateway timeout" }, 503);
      bodies.push(String(init.body));
      return jsonResponse(record());
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(reportPaymentWithRetry(intent, "borrower-1")).resolves.toMatchObject({ status: "reported" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(bodies).toHaveLength(1);
    expect(JSON.parse(bodies[0]).idempotency_key).toBe("key-1");
  });

  it("does not retry a definite validation failure", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ detail: "amount exceeds outstanding debt" }, 422));
    vi.stubGlobal("fetch", fetchMock);

    await expect(reportPaymentWithRetry(intent, "borrower-1")).rejects.toMatchObject({ status: 422 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reads pending report history with a status filter", async () => {
    const fetchMock = vi.fn(async () => jsonResponse([record({ group_name: "Weekend trip" })]));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getPaymentReportHistory("group/one", "borrower-1", "reported")).resolves.toEqual([
      record({ group_name: "Weekend trip" }),
    ]);
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe(
      "http://test.local/api/groups/group%2Fone/payment-reports?status=reported",
    );
  });

  it("requests, reads, approves, and rejects corrections without deleting history", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      if (init.method === "POST") {
        const body = JSON.parse(String(init.body ?? "{}"));
        return jsonResponse(correction({ idempotency_key: body.idempotency_key ?? "correction-key-1" }));
      }
      return jsonResponse([correction()]);
    });
    vi.stubGlobal("fetch", fetchMock);

    await requestCorrection("group-1", "settlement-1", " Wrong amount ", "correction-key-1", "borrower-1");
    const requestCall = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(requestCall[0]).toBe("http://test.local/api/groups/group-1/settlements/settlement-1/corrections");
    expect(JSON.parse(String(requestCall[1].body))).toEqual({ reason: "Wrong amount", idempotency_key: "correction-key-1" });

    await expect(getCorrections("group-1", "settlement-1", "borrower-1")).resolves.toHaveLength(1);
    await approveCorrection("group-1", "settlement-1", "correction-1", "borrower-1");
    await rejectCorrection("group-1", "settlement-1", "correction-1", "borrower-1");
    expect(fetchMock.mock.calls.map((call) => (call as unknown as [string])[0])).toEqual([
      "http://test.local/api/groups/group-1/settlements/settlement-1/corrections",
      "http://test.local/api/groups/group-1/settlements/settlement-1/corrections",
      "http://test.local/api/groups/group-1/settlements/settlement-1/corrections/correction-1/approve",
      "http://test.local/api/groups/group-1/settlements/settlement-1/corrections/correction-1/reject",
    ]);
    expect(() => requestCorrection("group-1", "settlement-1", "  ", "key", "borrower-1")).toThrow();
  });

  it("applies permission checks for reports and reversals", () => {
    expect(canReportPayment(debt, "borrower-1")).toBe(true);
    expect(canReportPayment(debt, "lender-1")).toBe(false);
    expect(canReportPayment({ ...debt, can_record: false }, "borrower-1")).toBe(false);
    expect(canConfirmReport(pendingItem, "lender-1")).toBe(true);
    expect(canConfirmReport(pendingItem, "borrower-1")).toBe(false);
    expect(canCancelReport(pendingItem, "borrower-1")).toBe(false);
    expect(canCancelReport({ ...pendingItem, can_cancel: true }, "borrower-1")).toBe(true);
  });

  it("keeps pending reports out of confirmed balances and blocks duplicate corrections", () => {
    const pending = record({ status: "reported", financial_effect_applied: false });
    const confirmed = record({ status: "confirmed", financial_effect_applied: true, confirmed_by: "lender-1" });

    expect(isPendingReport(pending)).toBe(true);
    expect(isConfirmedSettlement(pending)).toBe(false);
    expect(isConfirmedSettlement(confirmed)).toBe(true);
    expect(canRequestCorrection(pending, "borrower-1")).toBe(false);
    expect(canRequestCorrection(confirmed, "borrower-1")).toBe(true);
    expect(canRequestCorrection(confirmed, "outsider")).toBe(false);
    expect(canRequestCorrection(confirmed, "borrower-1", [correction()])).toBe(false);
    expect(canRequestCorrection(confirmed, "borrower-1", [correction({ status: "rejected" })])).toBe(true);
    expect(canResolveCorrection(correction(), confirmed, "borrower-1")).toBe(true);
    expect(canResolveCorrection(correction(), confirmed, "lender-1")).toBe(false);
    expect(canResolveCorrection(correction({ status: "approved" }), confirmed, "borrower-1")).toBe(false);
  });

  it("labels legacy and reversed records accurately", () => {
    expect(paymentStatusLabel("reported")).toBe("Pending confirmation");
    expect(paymentStatusLabel("applied_legacy")).toBe("Legacy record");
    expect(correctionReversalLabel(record())).toBe("Applied payment");
    expect(correctionReversalLabel(record({ reversal_correction_id: "correction-1" }))).toBe("Reversed by an approved correction");
  });
});
