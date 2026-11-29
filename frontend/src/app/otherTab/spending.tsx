import type { ThemeColors } from "@/theme/tokens";
import { router } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Screen from "@/components/common/Screen";
import Card from "@/components/common/Card";
import StateView from "@/components/common/StateView";
import AccessiblePressable from "@/components/common/AccessiblePressable";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import { useViewState } from "@/hooks/useViewState";
import { useReviewActor } from "@/services/reviewStore";
import { getGroups } from "@/services/group";
import { getExpense, searchExpenses } from "@/services/expense";
import FinancialAmount from "@/components/common/FinancialAmount";
import { spendingByPeriod } from "@/services/spendingByPeriod";
import { createLatestRequest } from "@/services/latestRequest";
import type { ExpenseReadDto } from "@/types/expenseApi";
import { DEFAULT_CATEGORIES } from "@/constants/categories";

const PAGE_CAP = 20;

export default function SpendingScreen() {
  const styles = useThemedStyles(createStyles);
  const actor = useReviewActor();
  if (!actor) {
    return (
      <Screen style={styles.centered}>
        <AccessiblePressable label="Sign in" onPress={() => router.replace("/authTab/login")} />
      </Screen>
    );
  }
  return <SpendingView key={actor} actor={actor} />;
}

function SpendingView({ actor }: { actor: string }) {
  const styles = useThemedStyles(createStyles);
  const { tokens } = useTheme();
  const { state, begin, succeed, fail } = useViewState();
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [summary, setSummary] = useState<ReturnType<typeof spendingByPeriod>>(null);
  const [details, setDetails] = useState<ExpenseReadDto[]>([]);
  const [selected, setSelected] = useState<string>();
  const [thisMonth, setThisMonth] = useState(false);
  const latest = useRef(createLatestRequest()).current;

  const project = useCallback((rows: ExpenseReadDto[], monthly: boolean) => {
    const today = new Date();
    const month = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
    setSummary(spendingByPeriod(rows, actor, true, monthly ? month : undefined));
  }, [actor]);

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
    return () => latest.invalidate();
  }, [load, latest]);

  const selectGroup = useCallback(async (groupId: string) => {
    const current = latest.start();
    setSelected(groupId);
    setSummary(null);
    setDetails([]);
    setThisMonth(false);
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
      if (!complete) throw new Error("Incomplete spending history");
      const rows = await Promise.all([...new Set(ids)].map((id) => getExpense(id, actor)));
      if (!current()) return;
      project(rows, false);
      setDetails(rows);
      succeed(true);
    } catch {
      if (!current()) return;
      setSummary(null);
      fail("Spending totals are unavailable for this group.");
    }
  }, [actor, begin, fail, latest, project, succeed]);

  return (
    <Screen edges={["left", "right", "bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={[styles.heading, { color: tokens.colors.text }]}>Choose a group</Text>
        <StateView state={state} onRetry={() => { void (selected ? selectGroup(selected) : load()); }}>
          {groups.length === 0 ? (
            <Text style={styles.caption}>No active groups with spending.</Text>
          ) : groups.map((group) => (
            <Card key={group.id}>
              <AccessiblePressable
                label={group.name}
                variant="secondary"
                selected={selected === group.id}
                onPress={() => { void selectGroup(group.id); }}
              />
            </Card>
          ))}
          {summary ? (
            <>
            <Card>
              <Text accessibilityRole="header" style={styles.groupName}>Spending totals</Text>
              <View style={styles.periods}>
                {[false, true].map((monthly) => <AccessiblePressable key={String(monthly)} label={monthly ? "This month" : "All time"} variant="secondary" selected={monthly === thisMonth} onPress={() => { project(details, monthly); setThisMonth(monthly); }} />)}
              </View>
              <Text style={styles.caption}>Your allocated share · before refunds</Text>
              <FinancialAmount cents={summary.allocatedCents} />
              <Text style={styles.caption}>Paid by you · before refunds</Text>
              <FinancialAmount cents={summary.paidCents} />
              <Text style={styles.caption}>Refunded</Text>
              <FinancialAmount cents={summary.refundedCents} />
              <Text style={styles.caption}>Group spend · after refunds</Text>
              <FinancialAmount cents={summary.groupSpendCents - summary.refundedCents} />
              <Text style={styles.note}>Refunds are attributed to the original expense. When purchase date is unknown, the recorded date is used. Transfers are excluded.</Text>
            </Card>
            <Card>
              <Text accessibilityRole="header" style={styles.groupName}>Group spending by category</Text>
              {summary.categories.length === 0 ? <Text style={styles.caption}>No expenses in this period.</Text> : summary.categories.map(({ category, cents }) => (
                <View key={category} style={styles.category}>
                  <Text style={styles.caption}>{DEFAULT_CATEGORIES.find(({ id }) => id === (category === "fd" ? "food" : category))?.name ?? "Other"}</Text>
                  <FinancialAmount cents={cents} size="body" />
                </View>
              ))}
            </Card>
            </>
          ) : null}
        </StateView>
      </ScrollView>
    </Screen>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  content: { padding: 16 },
  centered: { justifyContent: "center", alignItems: "center" },
  periods: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  category: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: 8 },
  heading: { fontSize: 20, fontWeight: "700", marginBottom: 12 },
  caption: { fontSize: 12, color: themeColors.muted, marginTop: 6 },
  groupName: { color: themeColors.text, fontWeight: "600" },
  note: { fontSize: 12, color: themeColors.muted, marginTop: 12 },
});
