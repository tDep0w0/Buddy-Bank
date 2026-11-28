import { describe, expect, it } from "vitest";
import { balanceCards, type BalanceDebt, type BalanceSummary } from "./groupBalanceCards";

const summary = (overrides: Partial<BalanceSummary> = {}): BalanceSummary => ({
  id: "group-1",
  name: "Weekend",
  you_owe: "12.34",
  owed_to_you: "0.00",
  ...overrides,
});

describe("balanceCards", () => {
  it("uses gross per-group amounts with exact integer cents and text labels", () => {
    const cards = balanceCards([
      summary(),
      summary({ id: "group-2", name: "Roommates", you_owe: "0.00", owed_to_you: "5.01" }),
    ]);

    expect(cards.map((card) => [card.id, card.youOweCents, card.owedToYouCents])).toEqual([
      ["group-1", 1234, 0],
      ["group-2", 0, 501],
    ]);
    expect(cards[0]?.statusLabel).toBe("You owe $12.34");
    expect(cards[1]?.statusLabel).toBe("Owed to you $5.01");
  });

  it("never nets amounts across groups", () => {
    const cards = balanceCards([
      summary({ you_owe: "10.00", owed_to_you: "0.00" }),
      summary({ id: "group-2", name: "Other", you_owe: "0.00", owed_to_you: "10.00" }),
    ]);

    expect(cards.map((card) => [card.youOweCents, card.owedToYouCents])).toEqual([
      [1000, 0],
      [0, 1000],
    ]);
    expect(cards.every((card) => card.status !== "settled")).toBe(true);
  });

  it("labels a zero balance Settled up", () => {
    const [card] = balanceCards([
      summary({ you_owe: "0.00", owed_to_you: "0.00" }),
    ]);

    expect(card?.status).toBe("settled");
    expect(card?.statusLabel).toBe("Settled up");
    expect(card?.amountCents).toBe(0);
  });

  it("labels archived and direct groups in text", () => {
    const cards = balanceCards([
      summary({ archived: true }),
      summary({ id: "direct-1", name: "Alex", direct: true, you_owe: "0.00", owed_to_you: "1.00" }),
      summary({ id: "old-direct", name: "Sam", direct: true, archived_at: "2026-01-01T00:00:00Z", you_owe: "0.00", owed_to_you: "0.00" }),
    ]);

    expect(cards.map((card) => card.label)).toEqual([
      "Weekend (Archived)",
      "Alex (Direct)",
      "Sam (Archived, Direct)",
    ]);
  });

  it("dedupes a direct group repeated across summaries by id", () => {
    const cards = balanceCards([
      summary({ id: "direct-1", name: "Alex", direct: true, you_owe: "7.00" }),
      summary({ id: "direct-1", name: "Alex", direct: true, you_owe: "7.00" }),
    ]);

    expect(cards).toHaveLength(1);
    expect(cards[0]?.youOweCents).toBe(700);
  });

  it("excludes legacy paid debts from balances but labels the history", () => {
    const debts: BalanceDebt[] = [
      { group_id: "group-1", amount: "9.00", status: "applied_legacy", legacy: true },
      { group_id: "group-2", amount: "4.00", status: "reported" },
    ];
    const cards = balanceCards(
      [
        summary(),
        summary({ id: "group-2", name: "Other", you_owe: "2.00" }),
      ],
      debts,
    );

    expect(cards[0]?.youOweCents).toBe(1234);
    expect(cards[0]?.legacyHistory).toBe(true);
    expect(cards[0]?.historyLabel).toContain("Legacy");
    expect(cards[1]?.legacyHistory).toBe(false);
  });

  it("throws on malformed decimal strings instead of coercing to zero", () => {
    expect(() => balanceCards([summary({ owed_to_you: "1.2.3" })])).toThrow();
    expect(() => balanceCards([summary()], [{ group_id: "group-1", amount: "NaN" }])).toThrow();
  });

  it("keeps both gross directions visible without netting", () => {
    const [card] = balanceCards([summary({ you_owe: "3.00", owed_to_you: "2.00" })]);

    expect(card?.status).toBe("both");
    expect(card?.youOweCents).toBe(300);
    expect(card?.owedToYouCents).toBe(200);
    expect(card?.statusLabel).toContain("You owe $3.00");
    expect(card?.statusLabel).toContain("owed to you $2.00");
  });
});
