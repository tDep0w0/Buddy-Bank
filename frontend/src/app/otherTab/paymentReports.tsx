import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import ActivityList from "@/components/appTab/activity/ActivityList";
import PaymentReportRow from "@/components/appTab/payments/PaymentReportRow";
import type { ActivityRead } from "@/services/activity";
import {
  cancelPaymentReport,
  confirmPaymentReport,
  disputePaymentReport,
  getPaymentReportHistory,
  isPaymentConflict,
  isPaymentOutcomeUncertain,
  type SettlementRecord,
} from "@/services/settlement";
import {
  getActivity,
  getFinancialSummary,
  getPaymentReports,
  type PaymentReportItem,
} from "@/services/finance";
import { createLatestRequest } from "@/services/latestRequest";
import { formatCents, parseStoredMoneyToCents } from "@/services/money";
import { reviewStore, useReviewActor } from "@/services/reviewStore";

export default function PaymentReportsScreen() {
  const styles = useThemedStyles(createStyles);
  const actor = useReviewActor();
  if (!actor) return <View style={styles.centered}><Text style={styles.error}>Sign in to view payment reports.</Text></View>;
  return <Reports key={actor} actor={actor} />;
}

function Reports({ actor }: { actor: string }) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [direction, setDirection] = useState<"incoming" | "outgoing">("incoming");
  const [reports, setReports] = useState<PaymentReportItem[]>([]);
  const [history, setHistory] = useState<SettlementRecord[]>([]);
  const [activity, setActivity] = useState<ActivityRead[]>([]);
  const [activityError, setActivityError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const latest = useRef(createLatestRequest()).current;

  const load = useCallback(async (pull = false) => {
    const current = latest.start();
    setError("");
    if (pull) setRefreshing(true);
    else setLoading(true);
    try {
      const [incoming, outgoing, summary, events] = await Promise.all([
        getPaymentReports("incoming", actor),
        getPaymentReports("outgoing", actor),
        getFinancialSummary(actor),
        getActivity(actor, { limit: 20 }).catch((cause: unknown) => {
          if (current()) setActivityError(cause instanceof Error ? cause.message : "Unable to load activity.");
          return [] as ActivityRead[];
        }),
      ]);
      const groupNames = new Map(summary.groups.map((group) => [group.id, group.name]));
      const groupIds = [...new Set([...incoming, ...outgoing].map((report) => report.group_id))];
      const histories = await Promise.all(groupIds.map(async (groupId) => {
        try { return await getPaymentReportHistory(groupId, actor); }
        catch { return [] as SettlementRecord[]; }
      }));
      if (!current() || reviewStore.getActor() !== actor) return;
      setReports(direction === "incoming" ? incoming : outgoing);
      setHistory(histories.flat()
        .filter((record) => ["confirmed", "applied_legacy", "reversed", "disputed"].includes(record.status))
        .map((record) => ({ ...record, group_name: groupNames.get(record.group_id) ?? record.group_id })));
      setActivity(events);
      // Keep both directions available when the tab changes without a refetch.
      allReports.current = { incoming, outgoing };
    } catch (cause) {
      if (current()) setError(cause instanceof Error ? cause.message : "Unable to load payment reports.");
    } finally {
      if (current()) { setLoading(false); setRefreshing(false); }
    }
  }, [actor, direction, latest]);

  const allReports = useRef<{ incoming: PaymentReportItem[]; outgoing: PaymentReportItem[] }>({ incoming: [], outgoing: [] });
  useFocusEffect(useCallback(() => {
    void load();
    return () => latest.invalidate();
  }, [latest, load]));

  const changeDirection = (next: "incoming" | "outgoing") => {
    setDirection(next);
    setReports(allReports.current[next]);
  };

  const resolve = async (report: PaymentReportItem, action: "confirm" | "dispute" | "cancel") => {
    if (busy) return;
    setBusy(true);
    try {
      if (action === "confirm") await confirmPaymentReport(report.group_id, report.id, actor);
      else if (action === "dispute") await disputePaymentReport(report.group_id, report.id, actor);
      else await cancelPaymentReport(report.group_id, report.id, actor);
      Alert.alert(
        "Payment report updated",
        action === "confirm" ? "Balances now include this confirmed payment." : "No balance was changed.",
      );
      await load(true);
    } catch (cause) {
      if (isPaymentConflict(cause)) await load(true);
      Alert.alert(
        "Unable to update report",
        isPaymentOutcomeUncertain(cause)
          ? "The result is unknown. Refresh before retrying; reuse the same report."
          : cause instanceof Error ? cause.message : "Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <View style={styles.centered}><ActivityIndicator color={themeColors.primary} size="large" /></View>;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={themeColors.primary} />}
    >
      <Text style={styles.title}>Payment reports</Text>
      <Text style={styles.note}>Buddy-Bank records offline payments; it does not transfer money. Pending reports never change balances.</Text>
      <View style={styles.tabs}>
        {(["incoming", "outgoing"] as const).map((option) => (
          <TouchableOpacity
            key={option}
            accessibilityRole="button"
            accessibilityState={{ selected: direction === option }}
            style={[styles.tab, direction === option && styles.activeTab]}
            onPress={() => changeDirection(option)}
          >
            <Text style={[styles.tabText, direction === option && styles.activeTabText]}>
              {option === "incoming" ? "Incoming" : "Outgoing"}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      {error ? <View>
        <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
        <TouchableOpacity accessibilityRole="button" onPress={() => void load()}><Text style={styles.action}>Retry</Text></TouchableOpacity>
      </View> : null}
      {reports.length === 0 ? <Text style={styles.empty}>{direction === "incoming" ? "No payments awaiting your confirmation." : "No reports waiting for confirmation."}</Text> : reports.map((report) => (
        <PaymentReportRow
          key={report.id}
          report={report}
          actor={actor}
          busy={busy}
          onConfirm={(item) => void resolve(item, "confirm")}
          onDispute={(item) => void resolve(item, "dispute")}
          onCancel={(item) => void resolve(item, "cancel")}
        />
      ))}

      <Text style={styles.sectionTitle}>Confirmed and historical payments</Text>
      {history.length === 0 ? <Text style={styles.empty}>No confirmed payment records yet.</Text> : history.map((record) => {
        let amount = "—";
        try { amount = `$${formatCents(parseStoredMoneyToCents(record.amount))}`; }
        catch { /* Keep the unavailable marker. */ }
        return (
          <View style={styles.historyRow} key={record.id}>
            <View style={styles.historyText}>
              <Text style={styles.historyGroup}>{record.group_name}</Text>
              <Text style={styles.note}>{record.status.replace(/_/g, " ")} · {new Date(record.created_at).toLocaleString()}</Text>
            </View>
            <Text style={styles.amount}>{amount}</Text>
          </View>
        );
      })}

      <Text style={styles.sectionTitle}>Recent financial activity</Text>
      <ActivityList
        items={activity}
        error={activityError}
        onRetry={() => void load()}
        showGroupName
        emptyMessage="No recent financial activity."
      />
    </ScrollView>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: themeColors.background },
  content: { padding: 16, paddingBottom: 36 },
  centered: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: themeColors.background, padding: 24 },
  title: { color: themeColors.text, fontSize: 22, fontWeight: "700" },
  note: { color: themeColors.muted, fontSize: 13, lineHeight: 18, marginTop: 6 },
  tabs: { flexDirection: "row", backgroundColor: themeColors.surface, borderRadius: 10, marginVertical: 14 },
  tab: { flex: 1, paddingVertical: 12, alignItems: "center", borderRadius: 10, margin: 5 },
  activeTab: { backgroundColor: themeColors.primary },
  tabText: { color: themeColors.muted, fontWeight: "600" },
  activeTabText: { color: themeColors.onPrimary, fontWeight: "700" },
  error: { color: themeColors.danger, paddingVertical: 8 },
  action: { color: themeColors.primary, fontWeight: "700", paddingVertical: 8 },
  empty: { color: themeColors.muted, paddingVertical: 12 },
  sectionTitle: { color: themeColors.text, fontSize: 18, fontWeight: "700", marginTop: 22, marginBottom: 10 },
  historyRow: { backgroundColor: themeColors.surface, borderRadius: 12, padding: 14, marginBottom: 8, flexDirection: "row", justifyContent: "space-between", gap: 12 },
  historyText: { flex: 1 },
  historyGroup: { color: themeColors.text, fontWeight: "600" },
  amount: { color: themeColors.primary, fontWeight: "700" },
});
