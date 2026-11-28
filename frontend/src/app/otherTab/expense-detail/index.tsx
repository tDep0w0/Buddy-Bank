import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Colors } from "@/constants/colors";
import ExpenseHero from "@/components/appTab/expense-detail/ExpenseHero";
import ItemsCard, { DetailItem } from "@/components/appTab/expense-detail/ItemCard";
import SplitBreakdownCard, { SplitRow } from "@/components/appTab/expense-detail/SplitBreakdownCard";
import ItemDetailSheet from "@/components/appTab/expense-detail/ItemDetailSheet";
import { getExpense, deleteExpense } from "@/services/expense";
import { getGroupMembers } from "@/services/group";
import { supabase } from "@/services/supabase";
import { parseStoredMoneyToCents } from "@/services/money";
import { canManageExpense } from "@/services/expenseFormState";
import { useReviewActor } from "@/services/reviewStore";
import type { ExpenseReadDto } from "@/types/expenseApi";

export default function ExpenseDetailScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [expense, setExpense] = useState<ExpenseReadDto | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [actorId, setActorId] = useState("");
  const sessionActor = useReviewActor();
  const [sheetItem, setSheetItem] = useState<DetailItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!id) { setError("Expense not found."); setLoading(false); return; }
    try {
      setLoading(true);
      setError("");
      const [{ data: auth }, result] = await Promise.all([supabase.auth.getUser(), getExpense(id)]);
      if (!auth.user) throw new Error("Sign in to view this expense.");
      setActorId(auth.user.id);
      setExpense(result);
      const members = await getGroupMembers(result.group_id);
      setNames(Object.fromEntries(members.map((member) => [member.id, member.id === auth.user!.id ? "You" : member.name])));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load expense.");
    } finally { setLoading(false); }
  }, [id]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const remove = () => Alert.alert("Delete expense?", "This reverses the expense from group balances. This action cannot be undone.", [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: () => { void (async () => {
      if (!expense || deleting) return;
      setDeleting(true);
      try { await deleteExpense(expense.id); router.back(); }
      catch (cause) { Alert.alert("Unable to delete expense", cause instanceof Error ? cause.message : "Try again later."); }
      finally { setDeleting(false); }
    })(); } },
  ]);

  if (loading) return <View style={styles.center}><ActivityIndicator color={Colors.primary} size="large" /></View>;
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
    isPayer: split.user_id === expense.payer_id,
  }));
  const categoryNames: Record<string, string> = { general: "General", fd: "Food & Drink", transport: "Transport", shopping: "Shopping", entertainment: "Entertainment" };
  const canChange = sessionActor === actorId && canManageExpense(expense.created_by, actorId);

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <ExpenseHero title={expense.description} payer={names[expense.payer_id] ?? "Group member"} dateStr={new Date(expense.created_at).toLocaleString()} amountCents={parseStoredMoneyToCents(expense.amount)} category={categoryNames[expense.category] ?? expense.category} />
        {canChange ? <>
          <TouchableOpacity disabled={deleting} style={styles.delete} onPress={() => router.push({ pathname: "/otherTab/addExpense", params: { expenseId: expense.id } })}><Text style={styles.retry}>Edit expense</Text></TouchableOpacity>
          <TouchableOpacity disabled={deleting} style={styles.delete} onPress={remove}><Text style={styles.deleteText}>{deleting ? "Deleting…" : "Delete expense"}</Text></TouchableOpacity>
        </> : null}
        {!expense.created_by ? <Text style={styles.legacy}>Legacy expense: ownership is unknown, so it cannot be changed.</Text> : null}
        <ItemsCard items={items} receiptPath={expense.receipt_image_url} groupId={expense.group_id} onPressItem={setSheetItem} />
        <SplitBreakdownCard rows={splits} />
      </ScrollView>
      <ItemDetailSheet visible={!!sheetItem} item={sheetItem ?? undefined} onClose={() => setSheetItem(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 16, paddingBottom: 24 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: Colors.background, padding: 24 },
  error: { color: "#ff8f8f", textAlign: "center" },
  retry: { color: Colors.primary, padding: 16, fontWeight: "700" },
  delete: { alignSelf: "flex-end", padding: 10, marginBottom: 10 },
  deleteText: { color: "#ff8f8f", fontWeight: "700" },
  legacy: { color: Colors.textGray, marginBottom: 12 },
});
