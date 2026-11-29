import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React, { useCallback, useRef, useState } from "react";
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
import { router, useLocalSearchParams } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";
import ActivityList from "@/components/appTab/activity/ActivityList";
import CorrectionSection from "@/components/appTab/payments/CorrectionSection";
import DebtDetailElement from "@/components/appTab/DebtDetailElement";
import PaymentReportForm from "@/components/appTab/payments/PaymentReportForm";
import PaymentReportRow from "@/components/appTab/payments/PaymentReportRow";
import type { ActivityRead } from "@/services/activity";
import { getBalances } from "@/services/balance";
import { getDebts, type OutstandingDebt } from "@/services/debt";
import {
  getPaymentReports,
  getGroupActivity,
  pendingReportCents,
  type PaymentReportItem,
} from "@/services/finance";
import { getGroupHeader, getGroupMembers } from "@/services/group";
import { createLatestRequest } from "@/services/latestRequest";
import { createSubmissionGate, formatCents, parseStoredMoneyToCents } from "@/services/money";
import { reviewStore, useReviewActor } from "@/services/reviewStore";
import {
  cancelPaymentReport,
  canReportPayment,
  confirmPaymentReport,
  disputePaymentReport,
  getCorrections,
  getPaymentReportHistory,
  isPaymentConflict,
  isPaymentOutcomeUncertain,
  requestCorrection,
  approveCorrection,
  rejectCorrection,
  reportPaymentWithRetry,
  type CorrectionRead,
  type PaymentIntent,
  type SettlementRecord,
} from "@/services/settlement";

function explainPaymentError(
  cause: unknown,
  fallback: string,
  refresh: () => Promise<void>,
) {
  if (isPaymentConflict(cause)) {
    void refresh();
    Alert.alert("Review required", `${cause instanceof Error ? cause.message : fallback} The group has been refreshed.`);
    return;
  }
  if (isPaymentOutcomeUncertain(cause)) {
    Alert.alert(
      "Result unknown",
      "The request may have been recorded. Refresh before trying again; use the same request key if you retry.",
    );
    void refresh();
    return;
  }
  Alert.alert(fallback, cause instanceof Error ? cause.message : "Please try again.");
}

export default function DebtDetailScreen() {
  const styles = useThemedStyles(createStyles);
  const { id } = useLocalSearchParams<{ id?: string }>();
  const actor = useReviewActor();
  if (!actor || typeof id !== "string") {
    return <View style={styles.centered}><Text style={styles.error}>Sign in and select a group.</Text></View>;
  }
  return <DebtDetail key={`${actor}:${id}`} groupId={id} actor={actor} />;
}

function DebtDetail({ groupId, actor }: { groupId: string; actor: string }) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [archived, setArchived] = useState(true);
  const [groupName, setGroupName] = useState("Group");
  const [debts, setDebts] = useState<OutstandingDebt[]>([]);
  const [reports, setReports] = useState<PaymentReportItem[]>([]);
  const [memberNames, setMemberNames] = useState<Record<string, string>>({});
  const [groupBalanceCents, setGroupBalanceCents] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<SettlementRecord[]>([]);
  const [corrections, setCorrections] = useState<Record<string, CorrectionRead[]>>({});
  const [activity, setActivity] = useState<ActivityRead[]>([]);
  const [activityError, setActivityError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reportDebt, setReportDebt] = useState<OutstandingDebt | null>(null);
  const latest = useRef(createLatestRequest()).current;
  const gate = useRef(createSubmissionGate());

  const loadGroup = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true);
    setError(null);
    try {
      const [openDebts, incoming, outgoing, balances, members, group] = await Promise.all([
        getDebts(groupId, actor),
        getPaymentReports("incoming", actor),
        getPaymentReports("outgoing", actor),
        getBalances(groupId, actor),
        getGroupMembers(groupId, true),
        getGroupHeader(groupId),
      ]);
      if (reviewStore.getActor() !== actor) return;
      setArchived(!!group.archived_at);
      setGroupName(group.name || "Group");
      setDebts(openDebts);
      setReports([...incoming, ...outgoing].sort((a, b) => b.created_at.localeCompare(a.created_at)));
      const names: Record<string, string> = {};
      members.forEach((member) => { names[member.id] = member.name; });
      setMemberNames(names);
      const ownBalance = balances.find((row) => row.user.id === actor);
      setGroupBalanceCents(ownBalance ? parseStoredMoneyToCents(String(ownBalance.balance)) : null);
    } catch (cause) {
      setArchived(true);
      setError(cause instanceof Error ? cause.message : "Unable to load group debts.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [actor, groupId]);

  const loadHistory = useCallback(async () => {
    try {
      const [records, events] = await Promise.all([
        getPaymentReportHistory(groupId, actor),
        getGroupActivity(groupId, actor, { limit: 20 }).catch((cause: unknown) => {
          setActivityError(cause instanceof Error ? cause.message : "Unable to load activity.");
          return [] as ActivityRead[];
        }),
      ]);
      if (reviewStore.getActor() !== actor) return;
      setHistory(records);
      setActivity(events);
      const correctionEntries = await Promise.all(records
        .filter((record) => ["confirmed", "applied_legacy", "reversed"].includes(record.status))
        .map(async (record) => {
          try { return [record.id, await getCorrections(groupId, record.id, actor)] as const; }
          catch { return [record.id, [] as CorrectionRead[]] as const; }
        }));
      if (reviewStore.getActor() === actor) setCorrections(Object.fromEntries(correctionEntries));
    } catch (cause) {
      setActivityError(cause instanceof Error ? cause.message : "Unable to load payment history.");
    }
  }, [actor, groupId]);

  const refreshAll = useCallback(async (pull = false) => {
    await Promise.all([loadGroup(pull), loadHistory()]);
  }, [loadGroup, loadHistory]);

  useFocusEffect(useCallback(() => {
    setLoading(true);
    void refreshAll();
    return () => latest.invalidate();
  }, [latest, refreshAll]));

  const settleError = useCallback((cause: unknown, fallback: string) => {
    explainPaymentError(cause, fallback, () => refreshAll(true));
  }, [refreshAll]);

  const submitReport = useCallback(async (intent: PaymentIntent) => {
    if (busy || archived || reviewStore.getActor() !== actor) return;
    await gate.current.run(async () => {
      setBusy(true);
      try {
        await reportPaymentWithRetry(intent, actor);
        setReportDebt(null);
        if (reviewStore.getActor() !== actor) return;
        Alert.alert(
          "Payment reported",
          "Buddy-Bank recorded an offline payment. It did not transfer money. The recipient must confirm before balances change.",
        );
        await refreshAll(true);
      } catch (cause) {
        settleError(cause, "Unable to report payment");
      } finally {
        setBusy(false);
      }
    });
  }, [actor, archived, busy, refreshAll, settleError]);

  const resolveReport = useCallback(async (
    report: PaymentReportItem,
    action: "confirm" | "dispute" | "cancel",
  ) => {
    if (busy || archived || reviewStore.getActor() !== actor) return;
    await gate.current.run(async () => {
      setBusy(true);
      try {
        if (action === "confirm") await confirmPaymentReport(report.group_id, report.id, actor);
        else if (action === "dispute") await disputePaymentReport(report.group_id, report.id, actor);
        else await cancelPaymentReport(report.group_id, report.id, actor);
        if (reviewStore.getActor() !== actor) return;
        Alert.alert(
          "Payment report updated",
          action === "confirm"
            ? "The payment is now applied to this group's balances."
            : action === "dispute"
              ? "The report is marked disputed and no balance changed."
              : "The pending report was cancelled. No balance changed.",
        );
        await refreshAll(true);
      } catch (cause) {
        settleError(cause, "Unable to update payment report");
      } finally {
        setBusy(false);
      }
    });
  }, [actor, archived, busy, refreshAll, settleError]);

  const confirmResolve = (report: PaymentReportItem, action: "confirm" | "dispute" | "cancel") => {
    const messages = {
      confirm: "Confirming applies this offline payment to group balances. Buddy-Bank did not transfer money.",
      dispute: "Disputing keeps balances unchanged and marks the report for review.",
      cancel: "Cancelling removes the pending report. No balance changes.",
    };
    Alert.alert(`${action[0].toUpperCase()}${action.slice(1)} payment report?`, messages[action], [
      { text: "Cancel", style: "cancel" },
      { text: action[0].toUpperCase() + action.slice(1), onPress: () => void resolveReport(report, action) },
    ]);
  };

  const onCorrection = useCallback(async (
    record: SettlementRecord,
    action: "request" | "approve" | "reject",
    reasonOrCorrection: string | CorrectionRead,
    idempotencyKey?: string,
  ) => {
    if (busy || archived || reviewStore.getActor() !== actor) return;
    await gate.current.run(async () => {
      setBusy(true);
      try {
        if (action === "request") {
          if (!idempotencyKey) throw new Error("A request key is required for a correction.");
          await requestCorrection(groupId, record.id, reasonOrCorrection as string, idempotencyKey, actor);
          Alert.alert("Correction requested", "The other party must approve the reversal.");
        } else {
          const correction = reasonOrCorrection as CorrectionRead;
          if (action === "approve") await approveCorrection(groupId, record.id, correction.id, actor);
          else await rejectCorrection(groupId, record.id, correction.id, actor);
          Alert.alert("Correction updated", action === "approve" ? "The payment was reversed in this group." : "The correction was rejected.");
        }
        await refreshAll(true);
      } catch (cause) {
        settleError(cause, "Unable to update correction");
      } finally {
        setBusy(false);
      }
    });
  }, [actor, archived, busy, groupId, refreshAll, settleError]);

  if (loading) return <View style={styles.centered}><ActivityIndicator color={themeColors.primary} size="large" /></View>;
  if (error) return <View style={styles.centered}>
    <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
    <TouchableOpacity accessibilityRole="button" style={styles.retryButton} onPress={() => void refreshAll(true)}>
      <Text style={styles.retryText}>Retry</Text>
    </TouchableOpacity>
  </View>;

  const displayName = (id: string, fallback: string) => memberNames[id] || fallback || "Group member";
  const totalPendingCents = pendingReportCents(reports);
  const confirmedHistory = history.filter((record) => !["reported", "cancelled"].includes(record.status));

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refreshAll(true)} tintColor={themeColors.primary} />}
    >
      {archived ? <Text style={styles.note}>Archived · read-only history</Text> : null}
      <View style={styles.balanceCard}>
        <Text style={styles.sectionTitle}>{groupName} balance</Text>
        <Text style={[styles.balanceAmount, { color: (groupBalanceCents ?? 0) < 0 ? themeColors.danger : themeColors.primary }]}>
          {groupBalanceCents === null ? "—" : `$${formatCents(groupBalanceCents)}`}
        </Text>
        <Text style={styles.note}>Pending payment reports are not included until the recipient confirms them.</Text>
      </View>

      <TouchableOpacity accessibilityRole="button" onPress={() => router.push("/otherTab/paymentReports")}>
        <Text style={styles.action}>All incoming and outgoing payment reports</Text>
      </TouchableOpacity>

      <Text style={styles.sectionTitle}>Outstanding debts</Text>
      {debts.length === 0 ? <Text style={styles.empty}>No outstanding debts in this group.</Text> : debts.map((debt) => {
        const pending = pendingReportCents(reports, groupId, debt.lender_id, debt.borrower_id);
        const canReport = !archived && canReportPayment(debt, actor);
        return (
          <DebtDetailElement
            key={`${debt.group_id}:${debt.borrower_id}:${debt.lender_id}`}
            debtor={displayName(debt.borrower_id, debt.borrower_name)}
            creditor={displayName(debt.lender_id, debt.lender_name)}
            amount={formatCents(parseStoredMoneyToCents(debt.amount))}
            type={debt.borrower_id === actor ? "owe" : "owed"}
            onUp={canReport ? () => setReportDebt(debt) : undefined}
            isSubmitting={busy}
            pendingText={pending > 0 ? `$${formatCents(pending)} pending confirmation` : null}
          />
        );
      })}

      {reportDebt ? <PaymentReportForm
        debt={reportDebt}
        pendingCents={pendingReportCents(reports, reportDebt.group_id, reportDebt.lender_id, reportDebt.borrower_id)}
        submitting={busy}
        onClose={() => setReportDebt(null)}
        onSubmit={(intent) => submitReport(intent)}
      /> : null}

      <View style={styles.historySection}>
        <Text style={styles.sectionTitle}>Pending payment reports</Text>
        <Text style={styles.note}>{totalPendingCents > 0 ? `$${formatCents(totalPendingCents)} reported across this group, awaiting confirmation.` : "No pending reports."}</Text>
        {reports.map((report) => (
          <PaymentReportRow
            key={report.id}
            report={report}
            actor={actor}
            busy={busy || archived}
            onConfirm={(item) => confirmResolve(item, "confirm")}
            onDispute={(item) => confirmResolve(item, "dispute")}
            onCancel={(item) => confirmResolve(item, "cancel")}
          />
        ))}
      </View>

      <View style={styles.historySection}>
        <Text style={styles.sectionTitle}>Confirmed and historical payments</Text>
        <Text style={styles.note}>Only confirmed records affect balances. Records marked &quot;Legacy record&quot; predate the confirmation workflow.</Text>
        <CorrectionSection
          settlements={confirmedHistory}
          corrections={corrections}
          actor={actor}
          readOnly={archived}
          busy={busy}
          onRequest={(record, reason, key) => void onCorrection(record, "request", reason, key)}
          onApprove={(record, correction) => void onCorrection(record, "approve", correction)}
          onReject={(record, correction) => void onCorrection(record, "reject", correction)}
        />
      </View>

      <View style={styles.historySection}>
        <Text style={styles.sectionTitle}>Group activity</Text>
        <ActivityList
          items={activity}
          error={activityError}
          onRetry={() => void loadHistory()}
          emptyMessage="No recent group activity."
        />
      </View>
    </ScrollView>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: themeColors.background },
  content: { padding: 16, paddingBottom: 36 },
  centered: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: themeColors.background, paddingHorizontal: 24 },
  error: { color: themeColors.danger, textAlign: "center", marginBottom: 16 },
  retryButton: { backgroundColor: themeColors.primary, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10 },
  retryText: { color: themeColors.onPrimary, fontWeight: "700" },
  balanceCard: { backgroundColor: themeColors.surface, borderRadius: 14, padding: 16, marginBottom: 12 },
  sectionTitle: { color: themeColors.text, fontSize: 18, fontWeight: "700", marginBottom: 10, marginTop: 10 },
  balanceAmount: { fontSize: 24, fontWeight: "700", marginBottom: 6 },
  note: { color: themeColors.muted, fontSize: 13, lineHeight: 18 },
  empty: { color: themeColors.muted, paddingVertical: 12 },
  historySection: { marginTop: 22 },
  action: { color: themeColors.primary, fontWeight: "700", paddingVertical: 10 },
});
