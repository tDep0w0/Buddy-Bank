import React, { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import Screen from "@/components/common/Screen";
import Card from "@/components/common/Card";
import StateView from "@/components/common/StateView";
import AccessiblePressable from "@/components/common/AccessiblePressable";
import { useTheme } from "@/theme/themeContext";
import { useViewState } from "@/hooks/useViewState";
import { useSyncInvalidation } from "@/hooks/useSyncInvalidation";
import { useHaptic } from "@/hooks/useHaptic";
import { useReviewActor } from "@/services/reviewStore";
import {
  getActivity,
  getFinancialSummary,
  getFriendFinancialSummary,
  getPaymentReports,
  type ActivityRead,
  type FinancialSummary,
} from "@/services/finance";
import { getGroups } from "@/services/group";
import { activityLabel, activityTimestamp } from "@/services/activity";
import { formatCents } from "@/services/money";
import { projectHome } from "@/services/home";
import { balanceCards } from "@/services/groupBalanceCards";
import { eligibleContexts } from "@/services/eligibleContexts";
import { activityLink } from "@/services/activityNavigation";
import { sortActivity } from "@/services/groupActivityOrder";

export default function HomeScreen() {
  const actor = useReviewActor();
  if (!actor) {
    return (
      <Screen style={styles.centered}>
        <AccessiblePressable label="Sign in" onPress={() => router.replace("/authTab/login")} />
      </Screen>
    );
  }
  return <HomeView key={actor} actor={actor} />;
}

function HomeView({ actor }: { actor: string }) {
  const { tokens } = useTheme();
  const { state, begin, succeed, fail } = useViewState();
  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [activity, setActivity] = useState<ActivityRead[]>([]);
  const [contexts, setContexts] = useState<ReturnType<typeof eligibleContexts>>([]);
  const [choosing, setChoosing] = useState(false);
  const haptic = useHaptic();

  const load = useCallback(async (refresh = false) => {
    begin(refresh);
    try {
      const [overview, incoming, outgoing, recent] = await Promise.all([
        getFinancialSummary(actor),
        getPaymentReports("incoming", actor),
        getPaymentReports("outgoing", actor),
        getActivity(actor, { limit: 8 }),
      ]);
      const result = projectHome({
        // The global summary already contains all authorized group rows; adding
        // friend rows too would double-count the same group balances.
        summaries: [overview],
        activity: sortActivity(recent),
        reports: [...incoming, ...outgoing],
        groups: overview.groups,
      });
      if (result.unavailable) {
        throw new Error("Home totals are unavailable because an authorized amount could not be read.");
      }
      setSummary(overview);
      setActivity(result.recentActivity);
      succeed(refresh);
    } catch {
      fail("Unable to load Home. Check your connection and try again.");
    }
  }, [actor, begin, fail, succeed]);

  const refresh = useCallback(() => { void load(true); }, [load]);
  const { invalidate } = useSyncInvalidation(actor, refresh);

  const openContextPicker = useCallback(async () => {
    try {
      const [groups, friends] = await Promise.all([
        getGroups(actor),
        getFriendFinancialSummary(actor),
      ]);
      setContexts(eligibleContexts(groups, friends));
      setChoosing(true);
    } catch {
      setContexts([]);
      setChoosing(true);
    }
  }, [actor]);

  const cards = useMemo(() => balanceCards(summary?.groups ?? []), [summary]);
  const projection = useMemo(() => summary ? projectHome({
    summaries: [summary],
    activity: [],
    reports: [],
    groups: summary.groups,
  }) : null, [summary]);

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[styles.heading, { color: tokens.colors.text }]}>Home</Text>
        <StateView state={state} onRetry={() => { void load(false); }} skeleton={<Card><Text style={{ color: tokens.colors.muted }}>Loading overview…</Text></Card>}>
          <View style={styles.balanceRow}>
            <Card accessibilityLabel="Amount owed to you">
              <Text style={styles.caption}>You are owed</Text>
              <Text style={[styles.amount, { color: tokens.colors.primary }]}>
                ${formatCents(Math.abs(projection?.owedToYouCents ?? 0))}
              </Text>
            </Card>
            <Card accessibilityLabel="Amount you owe">
              <Text style={styles.caption}>You owe</Text>
              <Text style={[styles.amount, { color: tokens.colors.danger }]}>
                ${formatCents(Math.abs(projection?.youOweCents ?? 0))}
              </Text>
            </Card>
          </View>
          <Text style={styles.net}>Net (informational): ${formatCents(Math.abs(projection?.netCents ?? 0))}</Text>
          <Text style={styles.caption}>Pending payment reports are not included in balances.</Text>

          <View style={styles.actions}>
            <AccessiblePressable
              label="Add expense"
              onPress={() => { haptic("confirm"); void openContextPicker(); }}
            />
            <AccessiblePressable
              label="Payment reports"
              variant="secondary"
              onPress={() => router.push("/otherTab/paymentReports")}
            />
            <AccessiblePressable
              label="Spending"
              variant="secondary"
              onPress={() => router.push("/otherTab/spending")}
            />
          </View>

          {choosing ? (
            <Card accessibilityLabel="Choose where to add an expense">
              <Text style={styles.caption}>Choose a group or friend</Text>
              {contexts.length === 0 ? (
                <Text style={styles.caption}>No eligible contexts. Add a group or accepted friend first.</Text>
              ) : contexts.map((context) => (
                <AccessiblePressable
                  key={context.id}
                  label={context.label}
                  variant="secondary"
                  onPress={() => {
                    setChoosing(false);
                    haptic("confirm");
                    router.push({
                      pathname: "/otherTab/addExpense",
                      params: context.route.params,
                    });
                  }}
                />
              ))}
              <AccessiblePressable label="Close" variant="secondary" onPress={() => setChoosing(false)} />
            </Card>
          ) : null}

          <Text accessibilityRole="header" style={styles.section}>Groups</Text>
          {cards.length === 0 ? (
            <Text style={styles.caption}>No shared groups yet.</Text>
          ) : cards.map((card) => (
            <Card key={card.groupId} accessibilityLabel={card.text}>
              <Text style={styles.groupName}>{card.name}{card.archived ? " · Archived" : ""}{card.direct ? " · Direct" : ""}</Text>
              <Text style={{ color: card.label === "You are owed" ? tokens.colors.primary : tokens.colors.muted }}>
                {card.text}
              </Text>
            </Card>
          ))}

          <Text accessibilityRole="header" style={styles.section}>Recent activity</Text>
          {activity.length === 0 ? (
            <Text style={styles.caption}>No recent activity.</Text>
          ) : activity.map((event) => {
            const link = activityLink(event, actor);
            return (
              <Pressable
                key={event.id}
                disabled={!link.route}
                accessibilityRole={link.route ? "button" : "text"}
                accessibilityLabel={`${activityLabel(event.event_type)}. ${link.label}`}
                onPress={() => {
                  if (!link.route) return;
                  const pathname = link.route === "/otherTab/expense-detail/index"
                    ? "/otherTab/expense-detail"
                    : link.route;
                  router.push({ pathname, params: link.params });
                }}
                style={styles.activityRow}
              >
                <Text style={{ color: tokens.colors.text, fontWeight: "600" }}>{activityLabel(event.event_type)}</Text>
                <Text style={styles.caption}>{link.label} · {activityTimestamp(event)}</Text>
              </Pressable>
            );
          })}
        </StateView>
      </ScrollView>
      <View style={styles.footer}>
        <AccessiblePressable label="Refresh Home" variant="secondary" onPress={() => invalidate("focus")} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 24 },
  centered: { justifyContent: "center", alignItems: "center" },
  heading: { fontSize: 20, fontWeight: "700", marginBottom: 12 },
  balanceRow: { flexDirection: "row", gap: 8 },
  caption: { fontSize: 12, color: "#9CA3AF", marginTop: 4 },
  amount: { fontSize: 20, fontWeight: "700", marginTop: 4 },
  net: { fontSize: 13, color: "#9CA3AF", marginTop: 10 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginVertical: 12 },
  section: { fontSize: 16, fontWeight: "700", marginTop: 16, marginBottom: 8 },
  groupName: { color: "white", fontWeight: "600" },
  activityRow: { paddingVertical: 10, borderBottomWidth: 0.5, borderBottomColor: "rgba(255,255,255,0.06)" },
  footer: { paddingHorizontal: 16, paddingBottom: 8 },
});
