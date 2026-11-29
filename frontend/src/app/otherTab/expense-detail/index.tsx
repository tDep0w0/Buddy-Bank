import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React, { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import ExpenseHero from "@/components/appTab/expense-detail/ExpenseHero";
import ItemsCard, { DetailItem } from "@/components/appTab/expense-detail/ItemCard";
import SplitBreakdownCard, { SplitRow } from "@/components/appTab/expense-detail/SplitBreakdownCard";
import ItemDetailSheet from "@/components/appTab/expense-detail/ItemDetailSheet";
import { getExpense, deleteExpense, getRefunds, postRefund, ExpenseApiError, type Refund, type RefundCreate } from "@/services/expense";
import { getGroupHeader, getGroupMembers } from "@/services/group";
import { formatCents, parseMoneyToCents, parseStoredMoneyToCents } from "@/services/money";
import { canManageExpense, historicalParticipantsActive } from "@/services/expenseFormState";
import OccurrenceDatePicker from "@/components/appTab/addExpense/OccurrenceDatePicker";
import { randomUUID } from "expo-crypto";
import { expenseDateLabel } from "@/services/expenseDate";
import { reviewStore, useReviewActor } from "@/services/reviewStore";
import { createLatestRequest } from "@/services/latestRequest";
import type { ExpenseReadDto } from "@/types/expenseApi";

export default function ExpenseDetailScreen() {
  const styles = useThemedStyles(createStyles);
  const { id } = useLocalSearchParams<{ id?: string }>();
  const actor = useReviewActor();
  if (!actor || typeof id !== "string") return <View style={styles.center}><Text style={styles.error}>Sign in and select an expense.</Text></View>;
  return <ExpenseDetail key={`${actor}:${id}`} id={id} actorId={actor} />;
}

function ExpenseDetail({ id, actorId }: { id: string; actorId: string }) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [expense, setExpense] = useState<ExpenseReadDto | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [showRefund, setShowRefund] = useState(false);
  const [readOnly, setReadOnly] = useState(true);
  const [sheetItem, setSheetItem] = useState<DetailItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const latest = useRef(createLatestRequest()).current;

  const load = useCallback(async () => {
    const current = latest.start();
    try {
      setLoading(true);
      setError("");
      const result = await getExpense(id, actorId);
      const [members, group, history] = await Promise.all([getGroupMembers(result.group_id, true), getGroupHeader(result.group_id), getRefunds(id, actorId)]);
      if (!current() || reviewStore.getActor() !== actorId) return;
      setExpense(result);
      setRefunds(history);
      const active = new Set(members.filter((member) => member.active).map((member) => member.id));
      setReadOnly(!!group.archived_at || !historicalParticipantsActive(result, active));
      setNames(Object.fromEntries(members.map((member) => [member.id, member.id === actorId ? "You" : member.name])));
    } catch (cause) {
      if (current()) setError(cause instanceof Error ? cause.message : "Unable to load expense.");
    } finally { if (current()) setLoading(false); }
  }, [id, actorId, latest]);

  useFocusEffect(useCallback(() => { void load(); return () => latest.invalidate(); }, [load, latest]));

  const remove = () => Alert.alert("Delete expense?", "This reverses the expense from group balances. This action cannot be undone.", [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: () => { void (async () => {
      if (!expense || deleting) return;
      setDeleting(true);
      try { await deleteExpense(expense.id, actorId, expense.revision); if (reviewStore.getActor() === actorId) router.back(); }
      catch (cause) { Alert.alert("Unable to delete expense", cause instanceof Error ? cause.message : "Try again later."); }
      finally { setDeleting(false); }
    })(); } },
  ]);

  if (loading) return <View style={styles.center}><ActivityIndicator color={themeColors.primary} size="large" /></View>;
  if (error || !expense) return <View style={styles.center}><Text style={styles.error}>{error || "Expense not found."}</Text><TouchableOpacity onPress={() => void load()}><Text style={styles.retry}>Retry</Text></TouchableOpacity></View>;

  const items: DetailItem[] = expense.items.map((item) => ({
    id: item.id,
    name: item.name,
    priceCents: parseStoredMoneyToCents(item.price),
    sharedWith: item.splits.map((split) => split.user_id),
    participantNames: item.splits.map((split) => names[split.user_id] ?? "Group member"),
    allocations: item.splits.map((split) => ({ userId: split.user_id, name: names[split.user_id] ?? "Group member", amountCents: parseStoredMoneyToCents(split.amount) })),
  }));
  const splits: SplitRow[] = expense.splits.map((split) => ({
    id: split.user_id,
    name: names[split.user_id] ?? "Group member",
    amountCents: parseStoredMoneyToCents(split.amount),
    isPayer: expense.payers?.some((payer) => payer.user_id === split.user_id) ?? split.user_id === expense.payer_id,
  }));
  const categoryNames: Record<string, string> = { general: "General", fd: "Food & Drink", transport: "Transport", shopping: "Shopping", entertainment: "Entertainment" };
  const canChange = !readOnly && canManageExpense(expense.created_by, actorId);
  const refunded = parseStoredMoneyToCents(expense.refunded_amount ?? "0");
  const effective = parseStoredMoneyToCents(expense.amount) - refunded;

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ExpenseHero title={expense.description} payer={(expense.payers?.length ?? 0) > 1 ? `${expense.payers!.length} payers` : names[expense.payer_id] ?? "Group member"} dateStr={expenseDateLabel(expense)} amountCents={parseStoredMoneyToCents(expense.amount)} category={categoryNames[expense.category] ?? expense.category} />
        {(expense.payers?.length ?? 0) > 1 && expense.payers!.map((payer) => <Text key={payer.user_id} style={styles.legacy}>{names[payer.user_id] ?? "Group member"} paid ${payer.amount}</Text>)}
        {canChange && !refunded ? <>
          <TouchableOpacity disabled={deleting} style={styles.delete} onPress={() => router.push({ pathname: "/otherTab/addExpense", params: { expenseId: expense.id } })}><Text style={styles.retry}>Edit expense</Text></TouchableOpacity>
          <TouchableOpacity disabled={deleting} style={styles.delete} onPress={remove}><Text style={styles.deleteText}>{deleting ? "Deleting…" : "Delete expense"}</Text></TouchableOpacity>
        </> : null}
        {!expense.created_by ? <Text style={styles.legacy}>Legacy expense: ownership is unknown, so it cannot be changed.</Text> : null}
        {expense.created_by && readOnly ? <Text style={styles.legacy}>Read-only history: this group is archived or a participant has left.</Text> : null}
        {expense.merchant ? <Text style={styles.legacy}>Merchant: {expense.merchant}</Text> : null}
        {refunded > 0 ? <>
          <Text style={styles.legacy}>Original ${expense.amount} · Refunded ${formatCents(refunded)} · Effective ${formatCents(effective)}</Text>
          <Text style={styles.legacy}>Refund history prevents editing or deleting the original expense.</Text>
          {refunds.map((refund) => <View key={refund.id}>
            <Text style={styles.legacy}>{refund.occurred_on} · ${refund.amount} · {refund.note || "Refund"} · Recorded by {names[refund.actor_id] ?? "Group member"}</Text>
            <Text style={styles.legacy}>Received: {refund.recipients.map((r) => `${names[r.user_id] ?? "Group member"} $${r.amount}`).join(", ")}</Text>
            <Text style={styles.legacy}>Share returned: {refund.reductions.map((r) => `${names[r.user_id] ?? "Group member"} $${r.amount}`).join(", ")}</Text>
          </View>)}
        </> : null}
        {canChange && effective > 0 && expense.revision && !showRefund ? <TouchableOpacity onPress={() => setShowRefund(true)}><Text style={styles.retry}>Record refund</Text></TouchableOpacity> : null}
        {canChange && effective > 0 && expense.revision && showRefund ? <RefundForm expense={expense} revision={expense.revision} refunds={refunds} names={names} actorId={actorId}
          done={() => { setShowRefund(false); void load(); }} cancel={() => setShowRefund(false)} /> : null}
        <ItemsCard items={items} receiptPath={expense.receipt_image_url} groupId={expense.group_id} onPressItem={setSheetItem} />
        <SplitBreakdownCard rows={splits} />
      </ScrollView>
      <ItemDetailSheet visible={!!sheetItem} item={sheetItem ?? undefined} onClose={() => setSheetItem(null)} />
    </View>
  );
}

function RefundForm({ expense, revision, refunds, names, actorId, done, cancel }: {
  expense: ExpenseReadDto; revision: string; refunds: Refund[]; names: Record<string, string>; actorId: string;
  done: () => void; cancel: () => void;
}) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [day, setDay] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const intent = useRef<{ key: string; data: RefundCreate; revision: string } | null>(null);
  const gate = useRef(false);
  const payers = (expense.payers ?? [{ user_id: expense.payer_id, amount: expense.amount }]).map((row) => ({
    id: row.user_id, left: parseStoredMoneyToCents(row.amount) - refunds.reduce((total, refund) => total + refund.recipients
      .filter((r) => r.user_id === row.user_id).reduce((sum, r) => sum + parseStoredMoneyToCents(r.amount), 0), 0),
  })).filter((row) => row.left > 0);
  const submit = async () => {
    if (gate.current) return;
    gate.current = true;
    setBusy(true); setError("");
    try {
      if (!intent.current) {
        if (!day) throw new Error("Select the refund date.");
        const recipients = payers.flatMap(({ id, left }) => {
          if (!amounts[id]?.trim()) return [];
          const amount = parseMoneyToCents(amounts[id]);
          if (amount > left) throw new Error("A recipient exceeds their remaining contribution.");
          return [{ user_id: id, amount: formatCents(amount) }];
        });
        if (!recipients.length) throw new Error("Enter an amount for at least one original payer.");
        intent.current = { key: randomUUID(), data: { occurred_on: day, note: note.trim() || undefined, recipients }, revision };
      }
      const attempt = intent.current;
      await postRefund(expense.id, actorId, attempt.data, attempt.revision, attempt.key);
      if (reviewStore.getActor() === actorId) done();
    } catch (cause) {
      if (cause instanceof ExpenseApiError && cause.status < 500) intent.current = null;
      setError(cause instanceof Error ? cause.message : "Unable to record refund.");
    } finally { gate.current = false; setBusy(false); }
  };
  const locked = busy || !!intent.current;
  return <View>
    <Text style={styles.legacy}>Choose which original payers received money. Shares are reduced proportionally; prior settlements remain recorded.</Text>
    {payers.map(({ id, left }) => <View key={id}><Text style={styles.legacy}>{names[id] ?? "Group member"} (up to ${formatCents(left)})</Text>
      <TextInput style={styles.input} accessibilityLabel={`${names[id] ?? "Member"} refund amount`} keyboardType="decimal-pad" editable={!locked} value={amounts[id] ?? ""} onChangeText={(value) => setAmounts((old) => ({ ...old, [id]: value }))} />
    </View>)}
    {!locked ? <>
      <TouchableOpacity onPress={() => setAmounts(Object.fromEntries(payers.map(({ id, left }) => [id, formatCents(left)])))}><Text style={styles.retry}>Fill full remaining refund</Text></TouchableOpacity>
      <OccurrenceDatePicker value={day} onChange={setDay} label="Refund date" />
      <TextInput style={styles.input} accessibilityLabel="Refund note" placeholder="Optional note" placeholderTextColor={themeColors.placeholder} maxLength={500} value={note} onChangeText={setNote} />
    </> : null}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    <TouchableOpacity disabled={busy} onPress={() => void submit()}><Text style={styles.retry}>{busy ? "Saving…" : intent.current ? "Retry same refund" : "Save refund"}</Text></TouchableOpacity>
    {!locked ? <TouchableOpacity onPress={cancel}><Text style={styles.retry}>Cancel</Text></TouchableOpacity> : null}
  </View>;
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  input: { color: themeColors.text, padding: 10, backgroundColor: themeColors.surface, marginBottom: 8 },
  screen: { flex: 1, backgroundColor: themeColors.background },
  content: { paddingHorizontal: 16, paddingBottom: 24 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: themeColors.background, padding: 24 },
  error: { color: themeColors.danger, textAlign: "center" },
  retry: { color: themeColors.primary, padding: 16, fontWeight: "700" },
  delete: { alignSelf: "flex-end", padding: 10, marginBottom: 10 },
  deleteText: { color: themeColors.danger, fontWeight: "700" },
  legacy: { color: themeColors.muted, marginBottom: 12 },
});
