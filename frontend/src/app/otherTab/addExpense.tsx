import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useIsFocused, useNavigation, usePreventRemove } from "@react-navigation/native";
import { randomUUID } from "expo-crypto";
import { Colors } from "@/constants/colors";
import { AmountHeader } from "@/components/appTab/addExpense/AmountHeader";
import ScanReceiptButton from "@/components/appTab/addExpense/ScanReceiptButton";
import OccurrenceDatePicker from "@/components/appTab/addExpense/OccurrenceDatePicker";
import { DescriptionField } from "@/components/appTab/addExpense/DescriptionField";
import { PaidByCard } from "@/components/appTab/addExpense/InfoCard";
import { SplitBreakdown, Participant } from "@/components/appTab/addExpense/SplitBreakdown";
import AddExpensesButton from "@/components/appTab/AddExpenses";
import SelectCategoriesModal from "@/components/appTab/addExpense/SelectCategoriesModal";
import { DEFAULT_CATEGORIES } from "@/constants/categories";
import { scanReceipt } from "@/services/receipt";
import { reviewStore, useReviewActor } from "@/services/reviewStore";
import type { DraftScope, ReviewItem } from "@/services/receiptDrafts";
import { canManageExpense, historicalParticipantsActive, hydrateExpense, isValidReviewItem, itemAllocations, refreshParticipants } from "@/services/expenseFormState";
import { createLatestRequest } from "@/services/latestRequest";
import { getGroupHeader, getGroupMembers } from "@/services/group";
import { ExpenseApiError, getExpense, postExpense, updateExpense } from "@/services/expense";
import { allocateWeighted, aggregateItemAllocations, createSubmissionGate, formatCents, parseMoneyToCents, parseWeight, validateAllocations } from "@/services/money";
import type { AllocationRule, ExpenseCreateDto, ExpenseReadDto } from "@/types/expenseApi";

type GroupMember = { id: string; name: string; avatar?: string };

export default function AddExpensesScreen() {
  const { groupId: rawGroupId, expenseId } = useLocalSearchParams<{ groupId?: string; expenseId?: string }>();
  const groupId = typeof rawGroupId === "string" ? rawGroupId : "";
  const actorId = useReviewActor();
  if (!actorId) return <View style={styles.screen}><Text style={styles.error}>Sign in to add an expense.</Text></View>;
  if (typeof expenseId === "string" && expenseId) return <EditExpenseLoader key={`${actorId}:${expenseId}`} actorId={actorId} expenseId={expenseId} />;
  return <ExpenseForm key={`${actorId}:${groupId}`} groupId={groupId} userId={actorId} />;
}

function EditExpenseLoader({ expenseId, actorId }: { expenseId: string; actorId: string }) {
  const [expense, setExpense] = useState<ExpenseReadDto>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    void getExpense(expenseId, actorId).then((result) => {
      if (!active) return;
      if (!canManageExpense(result.created_by, actorId)) throw new Error("Only the expense creator may edit this expense.");
      if (!result.revision) throw new Error("This API does not support safe expense edits. Update the backend and retry.");
      setExpense(result);
    }).catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Unable to open the expense."); });
    return () => { active = false; };
  }, [expenseId, actorId, attempt]);
  return <>
    <Stack.Screen options={{ title: "Edit Expense" }} />
    {expense ? <ExpenseForm initial={expense} groupId={expense.group_id} userId={actorId} /> : <View style={styles.screen}>
      {error ? <><Text accessibilityRole="alert" style={styles.error}>{error}</Text><TouchableOpacity onPress={() => setAttempt((n) => n + 1)}><Text style={styles.action}>Retry</Text></TouchableOpacity></> : <ActivityIndicator color={Colors.primary} />}
    </View>}
  </>;
}

function ExpenseForm({ groupId, userId, initial }: { groupId: string; userId: string; initial?: ExpenseReadDto }) {
  const navigation = useNavigation();
  const isFocused = useIsFocused();
  const [formId] = useState(randomUUID);
  const expenseId = initial?.id;
  const scope = useMemo<DraftScope>(() => expenseId
    ? { actorId: userId, groupId, formId, mode: "edit", expenseId }
    : { actorId: userId, groupId, formId, mode: "create" }, [userId, groupId, formId, expenseId]);
  const [hydrated] = useState(() => initial ? hydrateExpense(initial) : undefined);
  const pendingReview = useRef("");
  const pendingSuggestion = useRef<string | null | undefined>(undefined);
  const latestScan = useRef(createLatestRequest()).current;
  const memberIds = useRef<string[] | null>(null);
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [amountText, setAmountText] = useState(hydrated?.amount ?? "");
  const [desc, setDesc] = useState(hydrated?.description ?? "");
  const [occurredOn, setOccurredOn] = useState(hydrated?.occurredOn ?? null);
  const [suggestedDate, setSuggestedDate] = useState<string | null>(null);
  const [payerId, setPayerId] = useState(hydrated?.payer ?? "");
  const [multiplePayers, setMultiplePayers] = useState((hydrated?.payers.length ?? 0) > 1);
  const [payments, setPayments] = useState<Record<string, string>>(() => Object.fromEntries((hydrated?.payers ?? []).map((p) => [p.user_id, p.amount])));
  const [categoryId, setCategoryId] = useState(hydrated?.category ?? "general");
  const [categoryModal, setCategoryModal] = useState(false);
  const [splitMode, setSplitMode] = useState<"equal" | "custom" | "percentage" | "shares">(() => {
    const mode = hydrated?.allocationRule?.mode;
    return mode && mode !== "quantity" ? mode : initial ? "custom" : "equal";
  });
  const [weights, setWeights] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(hydrated?.allocationRule?.weights ?? {}).map(([id, weight]) => [id, hydrated?.allocationRule?.mode === "percentage" ? formatCents(weight) : String(weight)])));
  const [participants, setParticipants] = useState<Participant[]>(hydrated?.participants ?? []);
  const [receiptPath, setReceiptPath] = useState<string | undefined>(hydrated?.receiptPath);
  const [reviewItems, setReviewItems] = useState<ReviewItem[]>(hydrated?.items ?? []);
  const [receiptError, setReceiptError] = useState("");
  const [retryUri, setRetryUri] = useState("");
  const [membershipNotice, setMembershipNotice] = useState("");
  const [scanning, setScanning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const pendingSubmission = useRef<{ requestId: string; payload: ExpenseCreateDto } | null>(null);
  const submissionGate = useRef(createSubmissionGate());
  const itemized = reviewItems.length > 0;

  usePreventRemove(!saved && (dirty || submitting || scanning || !!pendingReview.current), ({ data }) => {
    if (submitting) return;
    Alert.alert(uncertain ? "Leave without checking this submission?" : "Discard this expense?", uncertain
      ? "It may already be saved. Check the group expenses before entering it again; retry information is lost when you leave."
      : "Unsaved edits and reviewed receipt items will be lost.", [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => {
        latestScan.invalidate();
        navigation.dispatch(data.action);
      } },
    ]);
  });
  useEffect(() => { if (saved) router.back(); }, [saved]);
  useEffect(() => () => {
    latestScan.invalidate();
    reviewStore.dropForm(formId);
  }, [formId, latestScan]);

  const people = useMemo(() => groupMembers.map((member) => ({
    id: member.id,
    name: member.id === userId ? "You" : member.name,
    avatar: member.avatar,
  })), [groupMembers, userId]);

  const [loadAttempt, setLoadAttempt] = useState(0);
  useEffect(() => {
    if (!isFocused) return;
    let active = true;
    if (pendingReview.current) {
      const reviewed = reviewStore.take(pendingReview.current, scope);
      const suggestion = pendingSuggestion.current;
      pendingReview.current = "";
      pendingSuggestion.current = undefined;
      if (reviewed) {
        const totalCents = reviewed.items.reduce((sum, item) => sum + item.priceCents, 0);
        setAmountText(formatCents(totalCents));
        setReceiptPath(reviewed.receiptPath || undefined);
        setReviewItems(reviewed.items);
        if (suggestion !== undefined) setSuggestedDate(suggestion);
        setDirty(true);
      }
    }
    setLoadingMembers(true);
    setLoadError("");
    void (async () => {
      try {
        if (!groupId) throw new Error("A group is required to add an expense.");
        const [members, group] = await Promise.all([getGroupMembers(groupId), getGroupHeader(groupId)]);
        if (!active || reviewStore.getActor() !== userId) return;
        if (group.archived_at) throw new Error("This group is archived and read-only.");
        if (!members.some((member) => member.id === userId)) throw new Error("You are not a member of this group.");
        if (initial && !historicalParticipantsActive(initial, new Set(members.map((member) => member.id)))) {
          throw new Error("This expense is read-only because a participant has left the group.");
        }
        const previous = memberIds.current;
        const ids = members.map((member) => member.id);
        memberIds.current = ids;
        if (previous && (previous.length !== ids.length || previous.some((id) => !ids.includes(id)))) {
          setMembershipNotice("Group membership changed. Review the payer and allocations before saving.");
        }
        setGroupMembers(members);
        setPayerId((current) => current || userId);
        setParticipants((current) => refreshParticipants(current, members, !expenseId && previous === null));
      } catch (cause) {
        if (active) setLoadError(cause instanceof Error ? cause.message : "Unable to load group members.");
      } finally {
        if (active) setLoadingMembers(false);
      }
    })();
    return () => { active = false; };
  }, [groupId, userId, scope, loadAttempt, isFocused, expenseId, initial]);

  const included = participants.filter((member) => member.included);
  const preview = useMemo(() => {
    if (splitMode === "custom" || itemized) return {};
    try {
      const selected = participants.filter((p) => p.included);
      const rule: AllocationRule = { mode: splitMode, weights: Object.fromEntries(selected.map((p) => [p.id, splitMode === "equal" ? 1 : parseWeight(weights[p.id] ?? "", splitMode === "percentage")])) };
      const sum = Object.values(rule.weights).reduce((a, b) => a + b, 0);
      if (splitMode === "percentage" && sum !== 10000) return { problem: `Percentage total: ${formatCents(sum)}%. Must equal 100%.` };
      return { rule, rows: allocateWeighted(parseMoneyToCents(amountText), rule.weights) };
    } catch (cause) { return { problem: cause instanceof Error ? cause.message : "Invalid allocation." }; }
  }, [amountText, itemized, participants, splitMode, weights]);
  const payerPreview = useMemo(() => {
    if (!multiplePayers) return {};
    try {
      const rows = Object.entries(payments).filter(([, amount]) => amount.trim()).map(([user_id, amount]) => ({ user_id, amount_cents: parseMoneyToCents(amount) }));
      const remaining = parseMoneyToCents(amountText) - rows.reduce((sum, p) => sum + p.amount_cents, 0);
      return { rows, remaining, valid: rows.length > 0 && remaining === 0 && rows.every((row) => groupMembers.some((m) => m.id === row.user_id)) };
    } catch { return { valid: false }; }
  }, [amountText, groupMembers, multiplePayers, payments]);
  const openReview = (items: ReviewItem[], path: string, suggestion?: string | null) => {
    const draftId = randomUUID();
    if (reviewStore.open(draftId, { scope, items, members: people, receiptPath: path })) {
      pendingReview.current = draftId;
      pendingSuggestion.current = suggestion;
      router.push({ pathname: "/otherTab/review-item", params: { draftId } });
    }
  };
  const handleReceiptPicked = async (localUri: string) => {
    if (reviewStore.getActor() !== userId || !navigation.isFocused()) return;
    const isLatest = latestScan.start();
    setReceiptError("");
    setRetryUri(localUri);
    setScanning(true);
    try {
      const { receiptPath: uploadedPath, items, suggestedDate: suggestion } = await scanReceipt(localUri, groupId, userId);
      const parsedItems = items.map((item) => ({
        id: randomUUID(),
        name: item.item.trim(),
        priceCents: parseMoneyToCents(String(item.price)),
        sharedWith: groupMembers.map((member) => member.id),
      }));
      if (parsedItems.some((item) => !item.name)) throw new Error("The receipt scan returned an item without a name.");
      if (!parsedItems.length) throw new Error("No receipt items were recognized.");
      if (!isLatest() || !navigation.isFocused() || reviewStore.getActor() !== userId) return;
      setRetryUri("");
      openReview(parsedItems, uploadedPath, suggestion);
    } catch (cause) {
      if (isLatest()) setReceiptError(cause instanceof Error ? cause.message : "Receipt analysis failed.");
    } finally {
      if (isLatest()) setScanning(false);
    }
  };

  const submit = async () => submissionGate.current.run(async () => {
    setSubmitting(true);
    setError("");
    try {
      if (!groupId || reviewStore.getActor() !== userId) throw new Error("Group and signed-in user are required.");
      if (pendingSubmission.current) {
        const { requestId, payload } = pendingSubmission.current;
        await postExpense(payload, requestId, userId);
        if (reviewStore.getActor() === userId) setSaved(true);
        return;
      }
      const totalCents = parseMoneyToCents(amountText);
      if (!desc.trim()) throw new Error("Enter an expense description.");
      if (multiplePayers ? !payerPreview.valid : !groupMembers.some((member) => member.id === payerId)) throw new Error("Choose active payers and reconcile contributions to the expense total.");
      if (!itemized && !included.length) throw new Error("Choose at least one participant.");
      if (!itemized && included.some((member) => !groupMembers.some(({ id }) => id === member.id))) {
        throw new Error("Deselect participants who are no longer group members before saving.");
      }

      let splits: { user_id: string; amount_cents: number }[];
      let items: ExpenseCreateDto["items"] = null;
      if (itemized) {
        if (!reviewItems.every(isValidReviewItem)) {
          throw new Error("Each item needs a name and positive allocations that add up to its exact price.");
        }
        const itemTotal = reviewItems.reduce((sum, item) => sum + item.priceCents, 0);
        if (itemTotal !== totalCents) throw new Error("Receipt item total must equal the expense total.");
        const wireItems = reviewItems.map((item) => {
          const allocations = itemAllocations(item);
          return {
            name: item.name.trim(),
            price: formatCents(item.priceCents),
            splits: allocations.map((allocation) => ({ user_id: allocation.user_id, amount: formatCents(allocation.amount_cents) })),
          };
        });
        const aggregates = aggregateItemAllocations(reviewItems.map((item) => ({
          allocations: itemAllocations(item),
        })));
        splits = [...aggregates].map(([user_id, amount_cents]) => ({ user_id, amount_cents }));
        if (splits.some((split) => !groupMembers.some((member) => member.id === split.user_id))) {
          throw new Error("A receipt participant is no longer a group member. Review their item allocations.");
        }
        items = wireItems;
      } else if (splitMode !== "custom") {
        if (!preview.rows) throw new Error(preview.problem ?? "Enter a complete allocation.");
        splits = preview.rows;
      } else {
        splits = included.map((member) => ({ user_id: member.id, amount_cents: parseMoneyToCents(member.amountText) }));
        validateAllocations(totalCents, splits);
      }
      validateAllocations(totalCents, splits, itemized || splitMode !== "custom");
      const payload: ExpenseCreateDto = {
        payer_id: multiplePayers ? payerPreview.rows![0].user_id : payerId,
        ...(multiplePayers ? { payers: payerPreview.rows!.map((row) => ({ user_id: row.user_id, amount: formatCents(row.amount_cents) })) } : {}),
        allocation_rule: preview.rule,
        group_id: groupId,
        amount: formatCents(totalCents),
        description: desc.trim(),
        occurred_on: occurredOn,
        category: categoryId === "food" ? "fd" : categoryId as ExpenseCreateDto["category"],
        splits: splits.map((split) => ({ user_id: split.user_id, amount: formatCents(split.amount_cents) })),
        items,
        ...(initial && receiptPath === hydrated?.receiptPath ? {} : { receipt_image_url: receiptPath ?? null }),
      };
      if (initial) {
        if (!initial.revision) throw new Error("The edit revision is unavailable. Reopen the expense.");
        await updateExpense(initial.id, payload, initial.revision, userId);
        if (reviewStore.getActor() === userId) setSaved(true);
        return;
      }
      const requestId = randomUUID();
      pendingSubmission.current = { requestId, payload };
      await postExpense(payload, requestId, userId);
      if (reviewStore.getActor() === userId) setSaved(true);
    } catch (cause) {
      const rejected = cause instanceof ExpenseApiError && [401, 403, 404, 409, 422].includes(cause.status);
      if (pendingSubmission.current && (uncertain || !rejected)) {
        setUncertain(true);
        setError(rejected && cause.status === 401
          ? "Your session expired before we could check whether the expense was saved. Check the group expenses before entering it again."
          : "We could not confirm whether this expense was saved. Retry this same submission before entering it again.");
      } else {
        pendingSubmission.current = null;
        setError(cause instanceof Error ? cause.message : "Unable to save the expense.");
      }
    } finally {
      setSubmitting(false);
    }
  });

  const displayedParticipants = useMemo(() => {
    if (itemized) {
      const aggregate = aggregateItemAllocations(reviewItems.filter(isValidReviewItem).map((item) => ({ allocations: itemAllocations(item) })));
      return participants.map((member) => ({ ...member, included: aggregate.has(member.id), amountText: aggregate.has(member.id) ? formatCents(aggregate.get(member.id)!) : "" }));
    }
    if (splitMode === "custom") return participants;
    const shares = new Map(preview.rows?.map((row) => [row.user_id, formatCents(row.amount_cents)]));
    return participants.map((member) => ({ ...member, amountText: shares.get(member.id) ?? "" }));
  }, [splitMode, participants, itemized, reviewItems, preview.rows]);
  const disabled = submitting || scanning || saved || (!uncertain && (loadingMembers || !!loadError));
  const invalidSplit = !itemized && splitMode !== "custom" && !preview.rows;
  const editLocked = submitting || scanning || uncertain || saved || loadingMembers || !!loadError;
  return (
    <View style={styles.screen}>
      {loadingMembers ? <ActivityIndicator color={Colors.primary} style={{ marginTop: 20 }} /> : null}
      {loadError ? <Text style={styles.error}>{loadError}</Text> : null}
      {loadError ? <TouchableOpacity onPress={() => setLoadAttempt((attempt) => attempt + 1)}><Text style={styles.action}>Retry group members</Text></TouchableOpacity> : null}
      {membershipNotice ? <Text accessibilityRole="alert" style={styles.error}>{membershipNotice}</Text> : null}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <OccurrenceDatePicker value={occurredOn} disabled={editLocked} onChange={(date) => { setOccurredOn(date); setSuggestedDate(null); setDirty(true); }} />
        {suggestedDate && suggestedDate !== occurredOn ? <TouchableOpacity disabled={editLocked} onPress={() => {
          setOccurredOn(suggestedDate); setSuggestedDate(null); setDirty(true);
        }}><Text style={styles.action}>Use receipt date {suggestedDate} (suggested)</Text></TouchableOpacity> : null}
        <AmountHeader value={amountText} editable={!itemized && !editLocked} onAmountChange={(text) => { setAmountText(text); setDirty(true); }} />
        <View style={{ height: 12 }} />
        <ScanReceiptButton replacing={!!receiptPath || !!receiptError} onChangeReceipt={handleReceiptPicked} loading={scanning} disabled={disabled || editLocked} />
        {receiptError ? <View>
          <Text accessibilityRole="alert" style={styles.error}>{receiptError} You can retry, choose another photo, or enter the expense manually below.</Text>
          {retryUri ? <TouchableOpacity disabled={disabled || editLocked} onPress={() => void handleReceiptPicked(retryUri)}><Text style={styles.action}>Retry scan</Text></TouchableOpacity> : null}
        </View> : null}
        <TouchableOpacity disabled={disabled || editLocked} onPress={() => openReview(reviewItems, receiptPath ?? "")}><Text style={styles.action}>{itemized ? "Review receipt items" : "Add items manually"}</Text></TouchableOpacity>
        {receiptPath ? <TouchableOpacity disabled={disabled || editLocked} onPress={() => Alert.alert("Remove receipt image?", "The amount and item allocations will stay on the expense.", [
          { text: "Cancel", style: "cancel" },
          { text: "Remove", style: "destructive", onPress: () => { setReceiptPath(undefined); setSuggestedDate(null); setDirty(true); } },
        ])}><Text style={styles.action}>Remove receipt image</Text></TouchableOpacity> : null}
        <View style={{ height: 22 }} />
        <DescriptionField value={desc} onChange={(value) => { if (!editLocked) { setDirty(true); setDesc(value); } }} onNotesPress={() => { if (!editLocked) setCategoryModal(true); }} />
        <SelectCategoriesModal visible={categoryModal} categories={DEFAULT_CATEGORIES} selectedId={categoryId} onSelect={(id) => { setDirty(true); setCategoryId(id); setCategoryModal(false); }} onClose={() => setCategoryModal(false)} />
        <View style={{ height: 10 }} />
        {multiplePayers ? <View>
          <Text style={styles.hint}>Payer contributions (USD; leave blank if not paying)</Text>
          {people.map((person) => <View key={person.id} style={styles.modeRow}><Text style={styles.hint}>{person.name}</Text>
            <TextInput accessibilityLabel={`${person.name} contribution`} style={styles.weightInput} keyboardType="decimal-pad" editable={!editLocked} value={payments[person.id] ?? ""} onChangeText={(value) => { setPayments((old) => ({ ...old, [person.id]: value })); setDirty(true); }} />
          </View>)}
          <Text style={styles.hint}>{payerPreview.remaining === undefined ? "Enter valid positive amounts." : `Remaining: $${formatCents(payerPreview.remaining)}`}</Text>
        </View> : <PaidByCard selectedId={payerId} people={people} onChange={(id) => { if (!editLocked) { setDirty(true); setPayerId(id); } }} />}
        <TouchableOpacity disabled={editLocked} onPress={() => { setMultiplePayers((value) => !value); setDirty(true); }}><Text style={styles.action}>{multiplePayers ? "Use one payer" : "Multiple payers"}</Text></TouchableOpacity>
        <View style={styles.modeRow}>
          {(itemized ? ["custom"] as const : ["equal", "custom", "percentage", "shares"] as const).map((mode) => (
            <TouchableOpacity key={mode} disabled={itemized || editLocked} onPress={() => { setDirty(true); setSplitMode(mode); }} style={[styles.modeButton, (itemized ? mode === "custom" : splitMode === mode) && styles.modeActive, itemized && styles.modeLocked]}>
              <Text style={styles.modeText}>{itemized ? "Receipt allocation" : { equal: "Equal", custom: "Exact", percentage: "Percent", shares: "Shares" }[mode]}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {participants.length > 0 ? <SplitBreakdown
          participants={displayedParticipants.map((member) => groupMembers.some(({ id }) => id === member.id) ? member : { ...member, name: `${member.name} (left group)` })}
          editableAmount={splitMode === "custom" && !itemized && !editLocked}
          selectionEnabled={!itemized && !editLocked}
          onToggle={(id) => { setDirty(true); setParticipants((current) => current.map((member) => member.id === id ? { ...member, included: !member.included } : member)); }}
          onChangeAmount={(id, amountTextValue) => { setDirty(true); setParticipants((current) => current.map((member) => member.id === id ? { ...member, amountText: amountTextValue } : member)); }}
        /> : null}
        {!itemized && (splitMode === "percentage" || splitMode === "shares") ? included.map((person) => <View key={person.id} style={styles.modeRow}>
          <Text style={styles.hint}>{person.name} {splitMode === "percentage" ? "%" : "shares"}</Text>
          <TextInput accessibilityLabel={`${person.name} ${splitMode}`} style={styles.weightInput} keyboardType="decimal-pad" editable={!editLocked} value={weights[person.id] ?? ""} onChangeText={(value) => { setWeights((old) => ({ ...old, [person.id]: value })); setDirty(true); }} />
        </View>) : null}
        {!itemized && splitMode !== "custom" ? <Text style={styles.hint}>{preview.problem ?? (splitMode === "percentage" ? "Percentage total: 100%." : "Remaining cents follow the largest remainder, then member-ID order.")}</Text> : null}
        {itemized ? <Text style={styles.hint}>Receipt items define the total and allocations. Edit the items to change these values.</Text> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <View style={{ height: 32 }} />
      </ScrollView>
      <AddExpensesButton onPress={() => void submit()} disabled={disabled || (!uncertain && (invalidSplit || (multiplePayers && !payerPreview.valid)))} label={submitting ? "Saving..." : uncertain ? "Retry Same Submission" : initial ? "Save Changes" : "Add Expense"} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 16, paddingBottom: 36 },
  modeRow: { flexDirection: "row", gap: 10, marginVertical: 18 },
  weightInput: { color: "white", backgroundColor: Colors.surface, minWidth: 78, padding: 8 },
  modeButton: { flex: 1, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, alignItems: "center" },
  modeActive: { borderColor: Colors.primary, backgroundColor: "rgba(16,185,129,0.12)" },
  modeLocked: { opacity: 0.75 },
  modeText: { color: "white", fontWeight: "600" },
  hint: { color: Colors.textGray, marginTop: 10 },
  error: { color: "#ff8f8f", paddingHorizontal: 16, paddingTop: 10 },
  action: { color: Colors.primary, paddingVertical: 12, fontWeight: "700" },
});
