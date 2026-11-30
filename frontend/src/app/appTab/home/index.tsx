import React, { useCallback, useMemo, useRef, useState } from "react";
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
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
  type FinancialSummary,
} from "@/services/finance";
import { getGroups } from "@/services/group";
import { activityLabel } from "@/services/activity";
import { parseStoredMoneyToCents } from "@/services/money";
import { projectHome, type HomeActivityRow } from "@/services/home";
import { createHomeRefresh } from "@/services/homeRefresh";
import { moneyDisplay, useStackedRows } from "@/components/common/FinancialAmount";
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
  const overviewState = useViewState();
  const activityState = useViewState();
  const paymentState = useViewState();
  const { begin: beginOverview, succeed: readyOverview, fail: failOverview } = overviewState;
  const { begin: beginActivity, succeed: readyActivity, fail: failActivity } = activityState;
  const { begin: beginPayments, succeed: readyPayments, fail: failPayments } = paymentState;
  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const runRefresh = useRef(createHomeRefresh()).current;
  const [pulling, setPulling] = useState(false);
  const [pending, setPending] = useState(0);
  const [activity, setActivity] = useState<HomeActivityRow[]>([]);
  const [contexts, setContexts] = useState<ReturnType<typeof eligibleContexts>>([]);
  const [contextError, setContextError] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const haptic = useHaptic();
  const { width, fontScale } = useWindowDimensions();
  const stacked = useStackedRows();
  const c = tokens.colors;

  const loadOverview = useCallback(async () => {
    beginOverview(true);
    try {
      const overview = await getFinancialSummary(actor);
      if (projectHome({ summaries: [overview], activity: [], reports: [], groups: overview.groups }).unavailable) throw new Error();
      setSummary(overview);
      readyOverview(true);
    } catch { failOverview("Balance and groups unavailable. Try again."); }
  }, [actor, beginOverview, readyOverview, failOverview]);
  const loadActivity = useCallback(async () => {
    beginActivity(true);
    try {
      setActivity(projectHome({ summaries: [], reports: [], activity: sortActivity(await getActivity(actor, { limit: 8 })) }).recentActivity);
      readyActivity(true);
    } catch { failActivity("Recent activity unavailable. Try again."); }
  }, [actor, beginActivity, readyActivity, failActivity]);
  const loadPayments = useCallback(async () => {
    beginPayments(true);
    try {
      const [incoming, outgoing] = await Promise.all([getPaymentReports("incoming", actor), getPaymentReports("outgoing", actor)]);
      const result = projectHome({ summaries: [], activity: [], reports: [...incoming, ...outgoing] });
      if (result.unavailable) throw new Error();
      setPending(result.pendingReportsCents);
      readyPayments(true);
    } catch { failPayments("Pending payments unavailable. Try again."); }
  }, [actor, beginPayments, readyPayments, failPayments]);
  const refresh = useCallback(() => runRefresh(async () => {
    await Promise.all([loadOverview(), loadActivity(), loadPayments()]);
  }), [runRefresh, loadOverview, loadActivity, loadPayments]);
  const { invalidate } = useSyncInvalidation(actor, refresh);
  const pull = () => {
    setPulling(true);
    invalidate("focus");
    void refresh().finally(() => setPulling(false));
  };

  const openContextPicker = useCallback(async () => {
    setContextError(false);
    try {
      const [groups, friends] = await Promise.all([
        getGroups(actor),
        getFriendFinancialSummary(actor),
      ]);
      setContexts(eligibleContexts(groups, friends));
      setChoosing(true);
    } catch {
      setContexts([]);
      setContextError(true);
      setChoosing(true);
    }
  }, [actor]);

  const projection = useMemo(() => summary ? projectHome({
    summaries: [summary],
    activity: [],
    reports: [],
    groups: summary.groups,
  }) : null, [summary]);

  const groups = projection?.activeGroups.slice(0, 3) ?? [];
  const net = projection?.netCents ?? 0;
  const caption = { color: c.muted, fontSize: tokens.font.secondary };
  const title = { color: c.text, fontSize: tokens.font.title, fontWeight: "600" as const };
  const section = { ...title, fontSize: tokens.font.heading };
  const icon = (name: React.ComponentProps<typeof Ionicons>["name"]) => function ActionIcon(color: string) { return <Ionicons name={name} size={18} color={color} />; };

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} tintColor={c.primary} colors={[c.primary]} />}>
        <StateView state={overviewState.state} onRetry={loadOverview}>
          {projection && <>
            <Card style={styles.overview}>
              <Text accessibilityRole="header" style={caption}>Net balance · across groups</Text>
              <Text style={{ color: net < 0 ? c.danger : net > 0 ? c.positive : c.text, fontSize: tokens.font.display, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{moneyDisplay(net, true)}</Text>
              <View style={[styles.totals, { borderTopColor: c.divider }, stacked && styles.stack]}>
                {[{ label: "You are owed", amount: projection.owedToYouCents, color: c.positive }, { label: "You owe", amount: projection.youOweCents, color: c.danger }].map(({ label, amount, color }) => (
                  <View key={label} style={styles.total}><Text style={caption}>{label}</Text><Text style={{ ...title, color, fontVariant: ["tabular-nums"] }}>{moneyDisplay(amount)}</Text></View>
                ))}
              </View>
            </Card>
          </>}
          </StateView>
          <StateView state={paymentState.state} skeleton={<></>} onRetry={loadPayments}>
            {!paymentState.state.error && pending > 0 && <Text style={{ ...caption, color: c.warning }}>{moneyDisplay(pending)} reported · awaiting confirmation</Text>}
          </StateView>
          <View style={[styles.actions, (width < 390 || fontScale >= 1.2) && styles.stack]}>
            <AccessiblePressable style={styles.action} label="Add expense" icon={icon("add")} onPress={() => { haptic("confirm"); void openContextPicker(); }} />
            <AccessiblePressable style={styles.action} label="Payments" icon={icon("swap-horizontal-outline")} variant="secondary" onPress={() => router.push("/otherTab/paymentReports")} />
            <AccessiblePressable style={styles.action} label="Spending" icon={icon("stats-chart-outline")} variant="secondary" onPress={() => router.push("/otherTab/spending")} />
          </View>
          {choosing && <Card>
            <Text style={title}>Choose a group or friend</Text>
            {contextError ? <AccessiblePressable label="Could not load groups and friends. Retry" variant="secondary" onPress={openContextPicker} /> : contexts.length === 0 ? <Text style={caption}>No eligible groups or friends are available.</Text> : contexts.map((context) => (
              <AccessiblePressable key={context.id} label={context.label} variant="secondary" onPress={() => {
                setChoosing(false);
                haptic("confirm");
                router.push({ pathname: "/otherTab/addExpense", params: context.route.params });
              }} />
            ))}
            <AccessiblePressable label="Close" variant="secondary" onPress={() => setChoosing(false)} />
          </Card>}
          <View style={styles.sectionLine}>
            <Text accessibilityRole="header" style={section}>Groups</Text>
            <AccessiblePressable label="See all groups" variant="secondary" onPress={() => router.navigate("/appTab/groupTab")} />
          </View>
          {projection && (groups.length === 0 ? <Text style={caption}>No active shared groups yet.</Text> : groups.map((group) => {
            const image = summary?.groups.find((g) => g.id === group.id)?.image_url;
            return <Pressable key={group.id} accessibilityRole="button" onPress={() => router.push({ pathname: "/otherTab/groupDetail", params: { id: group.id } })}
              style={({ pressed }) => [styles.row, { backgroundColor: pressed ? c.selected : c.surface }]}>
              {image && /^https?:\/\//.test(image) ? <Image source={{ uri: image }} style={styles.avatar} /> : <View style={[styles.avatar, { backgroundColor: c.secondary }]}><Ionicons name={group.direct ? "person-outline" : "people-outline"} size={18} color={c.primary} /></View>}
              <View style={styles.main}>
                <Text style={title} numberOfLines={2}>{group.name}</Text>
                {group.direct && <Text style={caption}>Direct expenses</Text>}
                {group.youOweCents > 0 && <Text style={{ ...caption, color: c.danger }}>You owe {group.youOweLabel}</Text>}
                {group.owedToYouCents > 0 && <Text style={{ ...caption, color: c.positive }}>You are owed {group.owedToYouLabel}</Text>}
                {!group.youOweCents && !group.owedToYouCents && <Text style={caption}>Settled up</Text>}
              </View>
              <Ionicons name="chevron-forward" size={16} color={c.muted} />
            </Pressable>;
          }))}
          <Text accessibilityRole="header" style={[section, styles.activityHeading]}>Recent activity</Text>
          <StateView state={activityState.state} onRetry={loadActivity}>
          {activity.length === 0 ? <Text style={caption}>No recent activity.</Text> : activity.map((event) => {
            const link = activityLink(event, actor);
            const eventTitle = event.event_type === "correction_approved" ? "Payment reversed" : activityLabel(event.event_type);
            const name = event.event_type === "correction_approved" || event.event_type === "refund_recorded" ? "return-up-back-outline"
              : event.event_type === "payment_confirmed" ? "checkmark-circle-outline" : event.event_type === "payment_reported" ? "time-outline" : "receipt-outline";
            let amount: string | null = null;
            try { if (event.amount != null) amount = moneyDisplay(parseStoredMoneyToCents(event.amount)); } catch { amount = null; }
            const date = new Date(event.created_at);
            const dateLabel = Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
            return <Pressable key={event.id} disabled={!link.route} accessibilityRole={link.route ? "button" : "text"} accessibilityLabel={[eventTitle, event.group_name, dateLabel, amount].filter(Boolean).join(". ")}
              onPress={() => { if (link.route) router.push({ pathname: link.route === "/otherTab/expense-detail/index" ? "/otherTab/expense-detail" : link.route, params: link.params }); }}
              style={({ pressed }) => [styles.row, { backgroundColor: pressed ? c.selected : c.surface }]}>
              <View style={[styles.avatar, { backgroundColor: c.secondary }]}><Ionicons name={name} size={18} color={c.primary} /></View>
              <View style={styles.main}>
                <Text style={title}>{eventTitle}</Text>
                <Text style={caption}>{[event.group_name, dateLabel].filter(Boolean).join(" · ")}</Text>
                {amount && <Text style={{ ...caption, color: c.text, fontVariant: ["tabular-nums"] }}>{amount}</Text>}
              </View>
              {link.route && <Ionicons name="chevron-forward" size={16} color={c.muted} />}
            </Pressable>;
          })}
        </StateView>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 24 },
  centered: { justifyContent: "center", alignItems: "center" },
  overview: { gap: 8 },
  totals: { flexDirection: "row", gap: 12, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12, marginTop: 4 },
  total: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 4 },
  actions: { flexDirection: "row", gap: 8, marginTop: 12, marginBottom: 16 },
  stack: { flexDirection: "column" },
  action: { flexGrow: 1, flexShrink: 1 },
  sectionLine: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 },
  activityHeading: { marginTop: 16, marginBottom: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, padding: 12, marginBottom: 8, borderRadius: 12 },
  avatar: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  main: { flex: 1, minWidth: 0, gap: 4 },
});
