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
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import * as Crypto from "expo-crypto";
import DebtDetailElement from "@/components/appTab/DebtDetailElement";
import { Colors } from "@/constants/colors";
import { getBalances } from "@/services/balance";
import { getGroupHeader, getGroupMembers } from "@/services/group";
import { getDebts, getLegacyPaidDebts, type LegacyPaidDebt, type OutstandingDebt } from "@/services/debt";
import { reviewStore, useReviewActor } from "@/services/reviewStore";
import { formatCents, parseStoredMoneyToCents, createSubmissionGate } from "@/services/money";
import {
  canRecordSettlement,
  createOrReuseSettlementIntent,
  getSettlementHistory,
  isSettlementConflict,
  isSettlementOutcomeUncertain,
  postSettlement,
  type SettlementDto,
  type SettlementIntent,
} from "@/services/settlement";

type DebtCard = {
  debt: OutstandingDebt;
  cents: number;
};

export default function DebtDetailScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const actor = useReviewActor();
  if (!actor || typeof id !== "string") return <View style={styles.container}><Text style={styles.errorText}>Sign in and select a group.</Text></View>;
  return <DebtDetail key={`${actor}:${id}`} groupId={id} userId={actor} />;
}

function DebtDetail({ groupId, userId }: { groupId: string; userId: string }) {
  const [archived, setArchived] = useState(true);
  const [debts, setDebts] = useState<DebtCard[]>([]);
  const [legacyPaidDebts, setLegacyPaidDebts] = useState<LegacyPaidDebt[]>([]);
  const [memberNames, setMemberNames] = useState<Record<string, string>>({});
  const [groupBalanceCents, setGroupBalanceCents] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<SettlementDto[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [submittingKey, setSubmittingKey] = useState<string | null>(null);

  const pendingIntent = useRef<SettlementIntent | null>(null);
  const confirmingRef = useRef(false);
  const submittingRef = useRef(false);
  const submissionGate = useRef(createSubmissionGate());

  const loadGroupData = useCallback(async (showSpinner = false) => {
    if (!groupId) {
      setError("Group not found.");
      setLoading(false);
      return;
    }
    if (showSpinner) setRefreshing(true);
    setError(null);
    try {
      const [openDebts, paidDebts, balances, members, group] = await Promise.all([
        getDebts(groupId, userId),
        getLegacyPaidDebts(groupId, userId),
        getBalances(groupId, userId),
        getGroupMembers(groupId, true),
        getGroupHeader(groupId),
      ]);
      setArchived(!!group.archived_at);

      setDebts(openDebts.map((debt) => ({
        debt,
        cents: parseStoredMoneyToCents(debt.amount),
      })));
      setLegacyPaidDebts(paidDebts);
      const names: Record<string, string> = {};
      members.forEach((member) => { names[member.id] = member.name; });
      setMemberNames(names);
      const ownBalance = balances.find((row) => row.user.id === userId);
      setGroupBalanceCents(ownBalance ? parseStoredMoneyToCents(String(ownBalance.balance)) : null);
    } catch (cause) {
      setArchived(true);
      setError(cause instanceof Error ? cause.message : "Unable to load group debts.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [groupId, userId]);

  const loadHistory = useCallback(async () => {
    if (!groupId) return;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      setHistory(await getSettlementHistory(groupId, userId));
    } catch (cause) {
      setHistoryError(cause instanceof Error ? cause.message : "Unable to load settlement history.");
    } finally {
      setHistoryLoading(false);
    }
  }, [groupId, userId]);

  const refreshAll = useCallback(async (showSpinner = false) => {
    await Promise.all([loadGroupData(showSpinner), loadHistory()]);
  }, [loadGroupData, loadHistory]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void refreshAll();
    }, [refreshAll]),
  );

  const recordSettlement = useCallback(async (intent: SettlementIntent) => {
    if (submittingRef.current || archived || reviewStore.getActor() !== userId) return;
    await submissionGate.current.run(async () => {
      submittingRef.current = true;
      setSubmittingKey(intent.idempotencyKey);
      try {
        await postSettlement(intent, userId);
        if (reviewStore.getActor() !== userId) return;
        pendingIntent.current = null;
        Alert.alert(
          "Payment recorded",
          "This records an offline payment. Buddy-Bank did not transfer any money.",
        );
        await refreshAll(true);
      } catch (cause) {
        if (isSettlementConflict(cause)) {
          pendingIntent.current = null;
          await refreshAll(true);
          Alert.alert(
            "Debt changed",
            "The current debts and balances have been refreshed. Review them before trying again.",
          );
          return;
        }
        if (isSettlementOutcomeUncertain(cause)) {
          const message = cause instanceof Error
            ? cause.message
            : "The result is unknown. Retry with the same request key.";
          Alert.alert("Payment result unknown", message, [
            { text: "Not now", style: "cancel" },
            { text: "Retry same request", onPress: () => void recordSettlement(intent) },
          ]);
          return;
        }
        pendingIntent.current = null;
        Alert.alert(
          "Unable to record payment",
          cause instanceof Error ? cause.message : "Please review the debt and try again.",
        );
      } finally {
        submittingRef.current = false;
        setSubmittingKey(null);
      }
    });
  }, [archived, refreshAll, userId]);

  const confirmSettlement = useCallback((card: DebtCard) => {
    const debt = card.debt;
    if (archived || !canRecordSettlement(debt, userId) || confirmingRef.current || submittingRef.current) {
      return;
    }
    const amount = formatCents(card.cents);
    const intent = createOrReuseSettlementIntent(
      pendingIntent.current,
      groupId,
      debt.lender_id,
      amount,
      () => Crypto.randomUUID(),
    );
    pendingIntent.current = intent;
    confirmingRef.current = true;
    Alert.alert(
      "Record offline payment?",
      `This records that you paid ${memberNames[debt.lender_id] ?? debt.lender.username} ${amount}. It will not transfer money.`,
      [
        {
          text: "Cancel",
          style: "cancel",
          onPress: () => { confirmingRef.current = false; },
        },
        {
          text: "Record payment",
          onPress: () => {
            confirmingRef.current = false;
            void recordSettlement(intent);
          },
        },
      ],
      { cancelable: true, onDismiss: () => { confirmingRef.current = false; } },
    );
  }, [archived, groupId, memberNames, recordSettlement, userId]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={Colors.primary} size="large" />
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>{error}</Text>
        <TouchableOpacity style={styles.retryButton} onPress={() => void refreshAll(true)}>
          <Text style={styles.retryText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const displayName = (id: string, fallback: string) => memberNames[id] ?? fallback;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refreshAll(true)}
          tintColor={Colors.primary}
        />
      }
    >
      <View style={styles.balanceCard}>
        <Text style={styles.sectionTitle}>Your group balance</Text>
        <Text style={[
          styles.balanceAmount,
          { color: (groupBalanceCents ?? 0) < 0 ? Colors.red : Colors.primary },
        ]}>
          {groupBalanceCents === null ? "—" : `$${formatCents(groupBalanceCents)}`}
        </Text>
      </View>

      <Text style={styles.sectionTitle}>Outstanding debts</Text>
      {debts.length === 0 ? (
        <Text style={styles.emptyText}>You have no outstanding debts in this group.</Text>
      ) : debts.map((card) => {
        const debt = card.debt;
        const isBorrower = !archived && canRecordSettlement(debt, userId);
        const amount = formatCents(card.cents);
        return (
          <DebtDetailElement
            key={`${debt.group_id}:${debt.borrower_id}:${debt.lender_id}`}
            debtor={displayName(debt.borrower_id, debt.borrower.username)}
            creditor={displayName(debt.lender_id, debt.lender.username)}
            amount={amount}
            debtorImageUrl={debt.borrower.image_url}
            creditorImageUrl={debt.lender.image_url}
            type={isBorrower ? "owe" : "owed"}
            onUp={isBorrower ? () => confirmSettlement(card) : undefined}
            isSubmitting={submittingKey !== null}
          />
        );
      })}

      {legacyPaidDebts.length > 0 && (
        <View style={styles.historySection}>
          <Text style={styles.sectionTitle}>Legacy paid debt records</Text>
          <Text style={styles.noteText}>
            These records predate settlement history. They do not include a verified payment date or recorder.
          </Text>
          {legacyPaidDebts.map((debt, index) => (
            <View style={styles.legacyRow} key={`${debt.group_id}:${debt.borrower_id}:${debt.lender_id}:${index}`}>
              <Text style={styles.historyNames}>
                {displayName(debt.borrower_id, debt.borrower.username)} paid {displayName(debt.lender_id, debt.lender.username)}
              </Text>
              <Text style={styles.historyAmount}>${formatCents(parseStoredMoneyToCents(debt.amount))}</Text>
              <Text style={styles.noteText}>Historical record; payment date and recorder unknown.</Text>
            </View>
          ))}
        </View>
      )}

      <View style={styles.historySection}>
        <Text style={styles.sectionTitle}>Settlement history</Text>
        <Text style={styles.noteText}>Verified offline payment records created with the settlement API.</Text>
        {historyLoading ? (
          <ActivityIndicator color={Colors.primary} style={styles.historySpinner} />
        ) : historyError ? (
          <View>
            <Text style={styles.errorText}>{historyError}</Text>
            <TouchableOpacity onPress={() => void loadHistory()} style={styles.retryButton}>
              <Text style={styles.retryText}>Retry history</Text>
            </TouchableOpacity>
          </View>
        ) : history.length === 0 ? (
          <Text style={styles.emptyText}>No verified settlement records yet.</Text>
        ) : history.map((item) => (
          <View style={styles.historyRow} key={item.id}>
            <View style={styles.historyTextGroup}>
              <Text style={styles.historyNames}>
                {displayName(item.borrower_id, item.borrower_id)} paid {displayName(item.lender_id, item.lender_id)}
              </Text>
              <Text style={styles.timestamp}>{new Date(item.created_at).toLocaleString()}</Text>
            </View>
            <Text style={styles.historyAmount}>${formatCents(parseStoredMoneyToCents(item.amount))}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: 16, paddingBottom: 36 },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: Colors.background,
    paddingHorizontal: 24,
  },
  balanceCard: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 16,
    marginBottom: 20,
  },
  sectionTitle: { color: "white", fontSize: 18, fontWeight: "700", marginBottom: 10 },
  balanceAmount: { fontSize: 24, fontWeight: "700" },
  emptyText: { color: Colors.textGray, fontSize: 15, marginBottom: 12 },
  historySection: { marginTop: 22 },
  noteText: { color: Colors.textGray, fontSize: 13, lineHeight: 18, marginBottom: 10 },
  historyRow: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 14,
    marginVertical: 5,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  legacyRow: { backgroundColor: Colors.surface, borderRadius: 12, padding: 14, marginVertical: 5 },
  historyTextGroup: { flex: 1 },
  historyNames: { color: "white", fontSize: 15, fontWeight: "600" },
  historyAmount: { color: Colors.primary, fontSize: 16, fontWeight: "700" },
  timestamp: { color: Colors.textGray, fontSize: 12, marginTop: 5 },
  historySpinner: { marginVertical: 18 },
  errorText: { color: Colors.red, textAlign: "center", marginBottom: 16 },
  retryButton: { backgroundColor: Colors.primary, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10, alignSelf: "center" },
  retryText: { color: Colors.background, fontWeight: "700" },
});
