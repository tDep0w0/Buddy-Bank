import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import Screen from "@/components/common/Screen";
import Card from "@/components/common/Card";
import StateView from "@/components/common/StateView";
import AccessiblePressable from "@/components/common/AccessiblePressable";
import { useTheme } from "@/theme/themeContext";
import { useViewState } from "@/hooks/useViewState";
import { useReviewActor } from "@/services/reviewStore";
import { getGroups } from "@/services/group";
import { getExpense, searchExpenses } from "@/services/expense";
import { formatCents } from "@/services/money";
import { spendingSummary, type SpendingSummary } from "@/services/spending";

const PAGE_CAP = 20;

export default function SpendingScreen() {
  const actor = useReviewActor();
  if (!actor) {
    return (
      <Screen style={styles.centered}>
        <AccessiblePressable label="Sign in" onPress={() => undefined} />
      </Screen>
    );
  }
  return <SpendingView key={actor} actor={actor} />;
}

function SpendingView({ actor }: { actor: string }) {
  const { tokens } = useTheme();
  const { state, begin, succeed, fail } = useViewState();
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [summary, setSummary] = useState<SpendingSummary | null>(null);

  const load = useCallback(async () => {
    begin(false);
    try {
      const rows = await getGroups(actor);
      setGroups(rows.filter((row) => !row.archived_at).map((row) => ({ id: row.id, name: row.name })));
      succeed(false);
    } catch {
      fail("Unable to load spending. Check your connection and try again.");
    }
  }, [actor, begin, fail, succeed]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectGroup = useCallback(async (groupId: string) => {
    begin(true);
    try {
      const ids: string[] = [];
      let offset = 0;
      let complete = false;
      for (let page = 0; page < PAGE_CAP; page += 1) {
        const result = await searchExpenses(groupId, actor, {}, offset);
        ids.push(...result.items.map((item) => item.id));
        if (result.next_offset === null) {
          complete = true;
          break;
        }
        offset = result.next_offset;
      }
      const details = await Promise.all(ids.map((id) => getExpense(id, actor)));
      const result = spendingSummary({
        complete,
        actorId: actor,
        expenses: details.map((expense) => ({
          id: expense.id,
          group_id: groupId,
          amount: expense.amount,
          createdAt: expense.created_at,
          payers: (expense.payers?.length ? expense.payers : [{ user_id: expense.payer_id, amount: expense.amount }])
            .map((payer) => ({ userId: payer.user_id, amount: payer.amount })),
          refunds: expense.refunded_amount ? [{ amount: expense.refunded_amount }] : [],
        })),
      });
      setSummary(result);
      succeed(true);
    } catch {
      setSummary(null);
      fail("Spending totals are unavailable for this group.");
    }
  }, [actor, begin, fail, succeed]);

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={[styles.heading, { color: tokens.colors.text }]}>Spending</Text>
        <StateView state={state} onRetry={() => { void load(); }}>
          {groups.length === 0 ? (
            <Text style={styles.caption}>No active groups with spending.</Text>
          ) : groups.map((group) => (
            <Card key={group.id} accessibilityLabel={`Spending for ${group.name}`}>
              <Text style={styles.groupName}>{group.name}</Text>
              <AccessiblePressable
                label={`View spending for ${group.name}`}
                variant="secondary"
                onPress={() => { void selectGroup(group.id); }}
              />
            </Card>
          ))}
          {summary ? (
            <Card accessibilityLabel="Spending totals">
              <Text style={styles.caption}>Allocated</Text>
              <Text style={styles.amount}>${formatCents(summary.allocatedCents)}</Text>
              <Text style={styles.caption}>Paid by you</Text>
              <Text style={styles.amount}>${formatCents(summary.paidCents)}</Text>
              <Text style={styles.caption}>Refunded</Text>
              <Text style={styles.amount}>${formatCents(summary.refundedCents)}</Text>
              <Text style={styles.caption}>Group spend</Text>
              <Text style={styles.amount}>${formatCents(summary.groupSpendCents)}</Text>
              <Text style={styles.note}>Payment reports and settlements are transfers, not spending.</Text>
            </Card>
          ) : null}
        </StateView>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16 },
  centered: { justifyContent: "center", alignItems: "center" },
  heading: { fontSize: 20, fontWeight: "700", marginBottom: 12 },
  caption: { fontSize: 12, color: "#9CA3AF", marginTop: 6 },
  amount: { fontSize: 18, fontWeight: "700", color: "#FFFFFF" },
  groupName: { color: "#FFFFFF", fontWeight: "600" },
  note: { fontSize: 12, color: "#9CA3AF", marginTop: 12 },
});
