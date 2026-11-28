import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Colors } from "@/constants/colors";
import { AmountHeader } from "@/components/appTab/addExpense/AmountHeader";
import ScanReceiptButton from "@/components/appTab/addExpense/ScanReceiptButton";
import { DescriptionField } from "@/components/appTab/addExpense/DescriptionField";
import { PaidByCard } from "@/components/appTab/addExpense/InfoCard";
import { SplitBreakdown, Participant } from "@/components/appTab/addExpense/SplitBreakdown";
import AddExpensesButton from "@/components/appTab/AddExpenses";
import SelectCategoriesModal from "@/components/appTab/addExpense/SelectCategoriesModal";
import { DEFAULT_CATEGORIES } from "@/constants/categories";
import { scanReceipt } from "@/services/receipt";
import { reviewStore, useReviewStore } from "@/services/reviewStore";
import { getGroupMembers } from "@/services/group";
import { supabase } from "@/services/supabase";
import { postExpense } from "@/services/expense";
import { allocateEvenly, aggregateItemAllocations, createSubmissionGate, formatCents, parseMoneyToCents, validateAllocations } from "@/services/money";
import type { ExpenseCreateDto } from "@/types/expenseApi";

type GroupMember = { id: string; name: string; avatar?: string };

export default function AddExpensesScreen() {
  const { groupId: rawGroupId } = useLocalSearchParams<{ groupId?: string }>();
  const groupId = typeof rawGroupId === "string" ? rawGroupId : "";
  const [userId, setUserId] = useState("");
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [amountText, setAmountText] = useState("");
  const [desc, setDesc] = useState("");
  const [payerId, setPayerId] = useState("");
  const [categoryId, setCategoryId] = useState("general");
  const [categoryModal, setCategoryModal] = useState(false);
  const [splitMode, setSplitMode] = useState<"equal" | "custom">("equal");
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [receiptPath, setReceiptPath] = useState<string>();
  const [receiptError, setReceiptError] = useState("");
  const [scanning, setScanning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const submissionGate = useRef(createSubmissionGate());
  const review = useReviewStore();

  const people = useMemo(() => groupMembers.map((member) => ({
    id: member.id,
    name: member.id === userId ? "You" : member.name,
    avatar: member.avatar,
  })), [groupMembers, userId]);

  const loadGroupMembers = useCallback(async () => {
    if (!groupId) {
      setLoadError("A group is required to add an expense.");
      setLoadingMembers(false);
      return;
    }
    try {
      setLoadingMembers(true);
      setLoadError("");
      const { data, error: authError } = await supabase.auth.getUser();
      if (authError || !data.user) throw new Error("Sign in before adding an expense.");
      const members = await getGroupMembers(groupId);
      if (!members.some((member) => member.id === data.user!.id)) {
        throw new Error("You are not a member of this group.");
      }
      setUserId(data.user.id);
      setGroupMembers(members);
      setPayerId((current) => current || data.user!.id);
      const reviewedItems = reviewStore.isReviewed() ? reviewStore.getItems() : [];
      const reviewedShares = aggregateItemAllocations(reviewedItems.map((item) => ({
        allocations: item.sharedWith.length ? allocateEvenly(item.priceCents, item.sharedWith).map((row) => ({ user_id: row.user_id, amount_cents: row.amount_cents })) : [],
      })));
      setParticipants(members.map((member) => ({
        ...member,
        included: reviewedItems.length ? reviewedShares.has(member.id) : true,
        amountText: reviewedShares.has(member.id) ? formatCents(reviewedShares.get(member.id)!) : "",
      })));
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : "Unable to load group members.");
    } finally {
      setLoadingMembers(false);
    }
  }, [groupId]);

  useFocusEffect(useCallback(() => { void loadGroupMembers(); }, [loadGroupMembers]));

  useEffect(() => {
    if (!review.reviewed || review.items.length === 0) return;
    const totalCents = review.items.reduce((sum, item) => sum + item.priceCents, 0);
    setAmountText(formatCents(totalCents));
    setReceiptPath(review.receiptPath || undefined);
    const aggregate = aggregateItemAllocations(review.items.map((item) => ({
      allocations: allocateEvenly(item.priceCents, item.sharedWith).map((row) => ({ user_id: row.user_id, amount_cents: row.amount_cents })),
    })));
    setParticipants((current) => current.map((member) => ({
      ...member,
      included: aggregate.has(member.id),
      amountText: aggregate.has(member.id) ? formatCents(aggregate.get(member.id)!) : "",
    })));
    setSplitMode("custom");
  }, [review.reviewed, review.items, review.receiptPath]);

  const included = participants.filter((member) => member.included);
  const handleReceiptPicked = async (localUri: string) => {
    setReceiptPath(localUri);
    setReceiptError("");
    setScanning(true);
    try {
      const { receiptPath: uploadedPath, items } = await scanReceipt(localUri, groupId);
      const reviewItems = items.map((item, index) => ({
        id: `receipt_${Date.now()}_${index}`,
        name: item.item.trim(),
        priceCents: parseMoneyToCents(String(item.price)),
        sharedWith: groupMembers.map((member) => member.id),
      }));
      if (reviewItems.some((item) => !item.name)) throw new Error("The receipt scan returned an item without a name.");
      if (!reviewItems.length) throw new Error("No receipt items were recognized.");
      reviewStore.init({
        items: reviewItems,
        members: people.map(({ id, name }) => ({ id, name })),
        receiptPath: uploadedPath,
        groupId,
        totalBillCents: reviewItems.reduce((sum, item) => sum + item.priceCents, 0),
      });
      setReceiptPath(uploadedPath);
      router.push({ pathname: "/otherTab/review-item", params: { amount: formatCents(reviewStore.getTotalBillCents()) } });
    } catch (cause) {
      setReceiptError(cause instanceof Error ? cause.message : "Receipt analysis failed.");
      setReceiptPath(undefined);
    } finally {
      setScanning(false);
    }
  };

  const useMockReceipt = () => {
    const mockItems = [{ id: `sample_${Date.now()}`, name: "Sample item", priceCents: 1250, sharedWith: groupMembers.map((member) => member.id) }];
    reviewStore.init({
      items: mockItems,
      members: people.map(({ id, name }) => ({ id, name })),
      receiptPath: "",
      groupId,
      totalBillCents: 1250,
    });
    setReceiptError("");
    router.push({ pathname: "/otherTab/review-item", params: { amount: "12.50" } });
  };

  const submit = async () => submissionGate.current.run(async () => {
    setSubmitting(true);
    setError("");
    try {
      if (!groupId || !userId) throw new Error("Group and signed-in user are required.");
      const totalCents = parseMoneyToCents(amountText);
      if (!desc.trim()) throw new Error("Enter an expense description.");
      if (!groupMembers.some((member) => member.id === payerId)) throw new Error("Choose a payer from this group.");
      if (!included.length) throw new Error("Choose at least one participant.");

      let splits: { user_id: string; amount_cents: number }[];
      let items: ExpenseCreateDto["items"] = null;
      if (review.reviewed) {
        if (review.items.some((item) => !item.name.trim() || item.priceCents <= 0 || item.sharedWith.length === 0)) {
          throw new Error("Every receipt item needs a name, positive price and at least one participant.");
        }
        const itemTotal = review.items.reduce((sum, item) => sum + item.priceCents, 0);
        if (itemTotal !== totalCents) throw new Error("Receipt item total must equal the expense total.");
        const wireItems = review.items.map((item) => {
          const allocations = allocateEvenly(item.priceCents, item.sharedWith);
          return {
            name: item.name.trim(),
            price: formatCents(item.priceCents),
            splits: allocations.map((allocation) => ({ user_id: allocation.user_id, amount: formatCents(allocation.amount_cents) })),
          };
        });
        const aggregates = aggregateItemAllocations(review.items.map((item) => ({
          allocations: allocateEvenly(item.priceCents, item.sharedWith).map((row) => ({ user_id: row.user_id, amount_cents: row.amount_cents })),
        })));
        splits = [...aggregates].map(([user_id, amount_cents]) => ({ user_id, amount_cents }));
        if (splits.some((split) => !included.some((member) => member.id === split.user_id))) {
          throw new Error("Top-level participants must include everyone assigned to receipt items.");
        }
        items = wireItems;
      } else if (splitMode === "equal") {
        splits = allocateEvenly(totalCents, included.map((member) => member.id));
      } else {
        splits = included.map((member) => ({ user_id: member.id, amount_cents: parseMoneyToCents(member.amountText) }));
        validateAllocations(totalCents, splits);
      }
      validateAllocations(totalCents, splits);
      const payload: ExpenseCreateDto = {
        payer_id: payerId,
        group_id: groupId,
        amount: formatCents(totalCents),
        description: desc.trim(),
        category: categoryId === "food" ? "fd" : categoryId as ExpenseCreateDto["category"],
        splits: splits.map((split) => ({ user_id: split.user_id, amount: formatCents(split.amount_cents) })),
        items,
        receipt_image_url:
          receiptPath && !receiptPath.startsWith("http") && !receiptPath.startsWith("file:")
            ? receiptPath
            : null,
      };
      await postExpense(payload);
      reviewStore.reset();
      router.back();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save the expense.");
    } finally {
      setSubmitting(false);
    }
  });

  const equalMode = splitMode === "equal" && !review.reviewed;
  const displayedParticipants = useMemo(() => {
    if (!equalMode || !amountText || !included.length) return participants;
    try {
      const shares = new Map(allocateEvenly(parseMoneyToCents(amountText), included.map((member) => member.id)).map((row) => [row.user_id, formatCents(row.amount_cents)]));
      return participants.map((member) => ({ ...member, amountText: shares.get(member.id) ?? "" }));
    } catch {
      // Keep incomplete input editable until it parses.
      return participants;
    }
  }, [equalMode, amountText, included, participants]);
  return (
    <View style={styles.screen}>
      {loadingMembers ? <ActivityIndicator color={Colors.primary} style={{ marginTop: 20 }} /> : null}
      {loadError ? <Text style={styles.error}>{loadError}</Text> : null}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <AmountHeader value={amountText} onAmountChange={setAmountText} />
        <View style={{ height: 12 }} />
        <ScanReceiptButton receiptUrl={receiptPath} onChangeReceipt={handleReceiptPicked} loading={scanning} />
        {receiptError ? <View><Text style={styles.error}>{receiptError}</Text><TouchableOpacity onPress={useMockReceipt}><Text style={styles.mockLink}>Continue with sample receipt data</Text></TouchableOpacity></View> : null}
        <View style={{ height: 22 }} />
        <DescriptionField value={desc} onChange={setDesc} onNotesPress={() => setCategoryModal(true)} />
        <SelectCategoriesModal visible={categoryModal} categories={DEFAULT_CATEGORIES} selectedId={categoryId} onSelect={(id) => { setCategoryId(id); setCategoryModal(false); }} onClose={() => setCategoryModal(false)} />
        <View style={{ height: 10 }} />
        <PaidByCard selectedId={payerId} people={people} onChange={setPayerId} />
        <View style={styles.modeRow}>
          {(["equal", "custom"] as const).map((mode) => (
            <TouchableOpacity key={mode} disabled={review.reviewed} onPress={() => setSplitMode(mode)} style={[styles.modeButton, splitMode === mode && styles.modeActive, review.reviewed && styles.modeLocked]}>
              <Text style={styles.modeText}>{mode === "equal" ? "Split equally" : review.reviewed ? "Receipt allocation" : "Custom amounts"}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {participants.length > 0 ? <SplitBreakdown
          participants={displayedParticipants}
          editableAmount={!equalMode && !review.reviewed}
          selectionEnabled={!review.reviewed}
          onToggle={(id) => setParticipants((current) => current.map((member) => member.id === id ? { ...member, included: !member.included } : member))}
          onChangeAmount={(id, amountTextValue) => setParticipants((current) => current.map((member) => member.id === id ? { ...member, amountText: amountTextValue } : member))}
        /> : null}
        {equalMode && included.length ? <Text style={styles.hint}>The remaining cents are assigned in stable member-ID order.</Text> : null}
        {review.reviewed ? <Text style={styles.hint}>Receipt items define these allocations. Edit participants on each item to reconcile the bill.</Text> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <View style={{ height: 32 }} />
      </ScrollView>
      <AddExpensesButton onPress={() => void submit()} disabled={loadingMembers || submitting || scanning || !!loadError} label={submitting ? "Saving..." : "Add Expense"} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 16, paddingBottom: 36 },
  modeRow: { flexDirection: "row", gap: 10, marginVertical: 18 },
  modeButton: { flex: 1, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, alignItems: "center" },
  modeActive: { borderColor: Colors.primary, backgroundColor: "rgba(16,185,129,0.12)" },
  modeLocked: { opacity: 0.75 },
  modeText: { color: "white", fontWeight: "600" },
  hint: { color: Colors.textGray, marginTop: 10 },
  error: { color: "#ff8f8f", paddingHorizontal: 16, paddingTop: 10 },
  mockLink: { color: Colors.primary, marginHorizontal: 16, marginTop: 8, fontWeight: "700" },
});
