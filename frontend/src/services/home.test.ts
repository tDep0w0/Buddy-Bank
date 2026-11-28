import { describe, expect, it } from "vitest";
import { projectHome, type HomeActivityRow, type HomeReportRow, type HomeSummaryRow } from "./home";

const event = (id: string, createdAt: string): HomeActivityRow => ({
  id,
  group_id: "group-1",
  created_at: createdAt,
  event_type: "expense_created",
  subject_type: "expense",
  subject_id: `expense-${id}`,
  metadata: {},
  amount: "999.99",
});

const report = (overrides: Partial<HomeReportRow> = {}): HomeReportRow => ({
  id: "report-1",
  status: "reported",
  amount: "40.00",
  group_id: "group-1",
  ...overrides,
});

const summary = (overrides: Partial<HomeSummaryRow> = {}): HomeSummaryRow => ({
  you_owe: "20.00",
  owed_to_you: "50.00",
  net: "30.00",
  ...overrides,
});

describe("projectHome", () => {
  it("uses every authorized summary row with exact integer cents", () => {
    const result = projectHome({
      summaries: [
        summary({ you_owe: "20.01", owed_to_you: "50.02", net: "30.01" }),
        summary({ you_owe: "0.03", owed_to_you: "0.04", net: "0.01" }),
      ],
      activity: [],
      reports: [],
    });

    expect(result).toMatchObject({
      youOweCents: 2004,
      owedToYouCents: 5006,
      netCents: 3002,
      youOweLabel: "$20.04",
      owedToYouLabel: "$50.06",
      netLabel: "$30.02",
      unavailable: false,
    });
  });

  it("keeps reported reservations visible without changing confirmed balances", () => {
    const result = projectHome({
      summaries: [summary()],
      activity: [],
      reports: [
        report(),
        report({ id: "report-2", amount: "10.00" }),
        report({ id: "report-3", status: "confirmed", amount: "900.00" }),
        report({ id: "report-4", status: "applied_legacy", amount: "800.00" }),
      ],
    });

    expect(result.youOweCents).toBe(2000);
    expect(result.owedToYouCents).toBe(5000);
    expect(result.netCents).toBe(3000);
    expect(result.pendingReportsCents).toBe(5000);
    expect(result.pendingReportsLabel).toBe("$50.00");
  });

  it("labels archived and direct groups and splits them into distinct lists", () => {
    const result = projectHome({
      summaries: [
        summary({
          groups: [
            {
              id: "group-1",
              name: "Weekend",
              you_owe: "12.34",
              owed_to_you: "0.00",
            },
            {
              id: "direct-1",
              name: "Alex",
              direct: true,
              you_owe: "0.00",
              owed_to_you: "5.00",
            },
          ],
        }),
      ],
      activity: [],
      reports: [],
      groups: [
        { id: "old-1", name: "Old trip", archived: true, you_owe: "1.00", owed_to_you: "0.00" },
        { id: "old-2", name: "Older trip", archived_at: "2026-01-01T00:00:00Z" },
        { id: "historical", name: "Past", membership: "historical" },
      ],
    });

    expect(result.activeGroups.map((group) => [group.id, group.label])).toEqual([
      ["group-1", "Weekend"],
      ["direct-1", "Alex (Direct)"],
    ]);
    expect(result.archivedGroups.map((group) => [group.id, group.label])).toEqual([
      ["old-1", "Old trip (Archived)"],
      ["old-2", "Older trip (Archived)"],
      ["historical", "Past (Archived)"],
    ]);
    expect(result.archivedGroups[0]?.youOweLabel).toBe("$1.00");
    expect(result.unavailable).toBe(false);
  });

  it("does not double-count a direct group repeated across friend summaries", () => {
    const result = projectHome({
      summaries: [
        summary({
          groups: [{ id: "direct-1", name: "Alex", direct: true, you_owe: "3.00", owed_to_you: "0.00" }],
        }),
        summary({
          groups: [{ id: "direct-1", name: "Alex", direct: true, you_owe: "3.00", owed_to_you: "0.00" }],
        }),
      ],
      activity: [],
      reports: [],
    });

    expect(result.activeGroups).toHaveLength(1);
    expect(result.activeGroups[0]?.youOweCents).toBe(300);
  });

  it("uses complete summary group rows when no separate summary rows are supplied", () => {
    const result = projectHome({
      summaries: [],
      activity: [],
      reports: [],
      groups: [
        { id: "group-1", name: "Weekend", you_owe: "12.34", owed_to_you: "0.00" },
        { id: "group-2", name: "Roommates", you_owe: "0.00", owed_to_you: "5.00" },
      ],
    });

    expect(result).toMatchObject({
      youOweCents: 1234,
      owedToYouCents: 500,
      netCents: -734,
      unavailable: false,
    });
  });

  it("never derives home totals from a loaded activity page", () => {
    const result = projectHome({
      summaries: [summary()],
      activity: [event("b", "2026-11-27T10:00:00Z"), event("a", "2026-11-28T10:00:00Z")],
      reports: [],
      groups: [{ id: "group-1", name: "Weekend", you_owe: "777.00", owed_to_you: "888.00" }],
    });

    expect(result.recentActivity.map((item) => item.id)).toEqual(["a", "b"]);
    expect(result.youOweCents).toBe(2000);
    expect(result.owedToYouCents).toBe(5000);
    expect(result.netCents).toBe(3000);
  });

  it("rejects a malformed summary decimal with an unavailable result", () => {
    const result = projectHome({
      summaries: [summary({ you_owe: "20.001" })],
      activity: [],
      reports: [],
    });

    expect(result.unavailable).toBe(true);
    expect(result.youOweCents).toBe(0);
    expect(result.youOweLabel).toBe("Not available");
    expect(result.recentActivity).toEqual([]);
  });

  it("rejects a malformed pending report decimal", () => {
    const result = projectHome({
      summaries: [summary()],
      activity: [],
      reports: [report({ amount: "not money" })],
    });

    expect(result.unavailable).toBe(true);
    expect(result.pendingReportsCents).toBe(0);
    expect(result.netLabel).toBe("Not available");
  });

  it("rejects a malformed group decimal", () => {
    const result = projectHome({
      summaries: [summary({ groups: [{ id: "group-1", name: "Bad", owed_to_you: "1.2.3" }] })],
      activity: [],
      reports: [],
    });

    expect(result.unavailable).toBe(true);
    expect(result.activeGroups).toEqual([]);
  });

  it("marks non-array inputs as unavailable instead of coercing them", () => {
    const result = projectHome({
      summaries: "summary" as unknown as HomeSummaryRow[],
      activity: [],
      reports: [],
    });

    expect(result.unavailable).toBe(true);
    expect(result.netCents).toBe(0);
  });

  it("accepts negative stored ledger values without coercion", () => {
    const result = projectHome({
      summaries: [summary({ you_owe: "-0.02", owed_to_you: "0.05", net: "0.07" })],
      activity: [],
      reports: [],
    });

    expect(result.youOweCents).toBe(-2);
    expect(result.netCents).toBe(7);
    expect(result.unavailable).toBe(false);
  });
});
