import { SafeAreaView } from "react-native-safe-area-context";
import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useIsFocused, useNavigation, usePreventRemove } from "@react-navigation/native";
import { randomUUID } from "expo-crypto";
import { AmountHeader } from "@/components/appTab/addExpense/AmountHeader";
import ScanReceiptButton from "@/components/appTab/addExpense/ScanReceiptButton";
import OccurrenceDatePicker from "@/components/appTab/addExpense/OccurrenceDatePicker";
import { DescriptionField } from "@/components/appTab/addExpense/DescriptionField";
import { PaidByCard } from "@/components/appTab/addExpense/InfoCard";
import { SplitBreakdown, Participant } from "@/components/appTab/addExpense/SplitBreakdown";
import AddExpensesButton from "@/components/appTab/AddExpenses";
import SelectCategoriesModal from "@/components/appTab/addExpense/SelectCategoriesModal";
import { DEFAULT_CATEGORIES } from "@/constants/categories";
import { expenseDraftSlot } from "@/services/expenseDraft";
import { scanStructuredReceipt, uploadReceiptImage } from "@/services/receipt";
import { prepareReceiptImage } from "@/services/receiptImage";
import { reviewStore, useReviewActor } from "@/services/reviewStore";
import { defaultTotals, itemLineDetail, reconcile, summaryToTotals, toLedgerLines, toReceiptSummary, totalsToSummary } from "@/services/receiptV1";
import type { DraftScope, ReceiptTotals, ReviewItem, StructuredReceipt } from "@/services/receiptDrafts";
import { canManageExpense, historicalParticipantsActive, hydrateExpense, isValidReviewItem, itemAllocations, refreshParticipants } from "@/services/expenseFormState";
import { createLatestRequest } from "@/services/latestRequest";
import { getGroupHeader, getGroupMembers } from "@/services/group";
import { ExpenseApiError, getExpense, postExpense, updateExpense } from "@/services/expense";
import { allocateWeighted, aggregateItemAllocations, createSubmissionGate, formatCents, parseMoneyToCents, parseNonNegativeMoneyToCents, parseWeight, validateAllocations } from "@/services/money";
import type { AllocationRule, ExpenseCreateDto, ExpenseReadDto } from "@/types/expenseApi";

type SplitMode = "equal" | "custom" | "percentage" | "shares";
type Pending = { requestId: string; payload: ExpenseCreateDto };
type DraftData = {
  amountText: string; desc: string; occurredOn: string | null; suggestedDate: string | null;
  payerId: string; multiplePayers: boolean; payments: Record<string, string>; categoryId: string;
  splitMode: SplitMode; weights: Record<string, string>; selections: { id: string; included: boolean; amountText: string }[];
  receiptPath?: string; reviewItems: ReviewItem[]; revision?: string | null; pending?: Pending;
  receiptTotals?: ReceiptTotals | null; receiptStructured?: StructuredReceipt | null;
  working?: {
    items: ReviewItem[]; path: string; suggestion?: string | null;
    totals?: ReceiptTotals | null; structured?: StructuredReceipt | null;
  };
};
type GroupMember = { id: string; name: string; avatar?: string };

export default function AddExpensesScreen() {
  const styles = useThemedStyles(createStyles);
  const { groupId: rawGroupId, expenseId } = useLocalSearchParams<{ groupId?: string; expenseId?: string }>();
  const groupId = typeof rawGroupId === "string" ? rawGroupId : "";
  const actorId = useReviewActor();
  if (!actorId) return <View style={styles.screen}><Text style={styles.error}>Sign in to add an expense.</Text></View>;
  if (typeof expenseId === "string" && expenseId) return <EditExpenseLoader key={`${actorId}:${expenseId}`} actorId={actorId} expenseId={expenseId} />;
  return <ExpenseForm key={`${actorId}:${groupId}`} groupId={groupId} userId={actorId} />;
}

function EditExpenseLoader({ expenseId, actorId }: { expenseId: string; actorId: string }) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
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
      {error ? <><Text accessibilityRole="alert" style={styles.error}>{error}</Text><TouchableOpacity onPress={() => setAttempt((n) => n + 1)}><Text style={styles.action}>Retry</Text></TouchableOpacity></> : <ActivityIndicator color={themeColors.primary} />}
    </View>}
  </>;
}

function ExpenseForm({ groupId, userId, initial }: { groupId: string; userId: string; initial?: ExpenseReadDto }) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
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
  const [splitMode, setSplitMode] = useState<SplitMode>(() => {
    const mode = hydrated?.allocationRule?.mode;
    return mode && mode !== "quantity" ? mode : initial ? "custom" : "equal";
  });
  const [weights, setWeights] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(hydrated?.allocationRule?.weights ?? {}).map(([id, weight]) => [id, hydrated?.allocationRule?.mode === "percentage" ? formatCents(weight) : String(weight)])));
  const [participants, setParticipants] = useState<Participant[]>(hydrated?.participants ?? []);
  const [receiptPath, setReceiptPath] = useState<string | undefined>(hydrated?.receiptPath);
  const [reviewItems, setReviewItems] = useState<ReviewItem[]>(hydrated?.items ?? []);
  const [receiptTotals, setReceiptTotals] = useState<ReceiptTotals | null>(hydrated?.totals ?? null);
  const [receiptStructured, setReceiptStructured] = useState<StructuredReceipt | null>(hydrated?.structured ?? null);
  const [receiptError, setReceiptError] = useState("");
  const [retryUri, setRetryUri] = useState("");
  const [membershipNotice, setMembershipNotice] = useState("");
  const [scanning, setScanning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const pendingSubmission = useRef<Pending | null>(null);
  const submissionGate = useRef(createSubmissionGate());
  const [localRevision, setLocalRevision] = useState(initial?.revision);
  const slot = useMemo(() => expenseDraftSlot<DraftData>(globalThis.localStorage, process.env.EXPO_PUBLIC_SUPABASE_URL ?? "", scope), [scope]);
  const [recoverable, setRecoverable] = useState<ReturnType<typeof slot.read>>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [draftError, setDraftError] = useState("");
  const draftOwner = useRef(formId);
  const working = useRef<DraftData["working"]>(undefined);
  const itemized = reviewItems.length > 0;

  usePreventRemove(!saved && (dirty || submitting || scanning || !!pendingReview.current), ({ data }) => {
    if (submitting) return;
    Alert.alert("Leave expense?", uncertain ? "The pending submission is saved locally. Reopen this form to retry it with the same key." :
      draftError ? "Local storage is unavailable; changes may not be recoverable." : "Unsaved work remains on this device as a local draft.", [
      { text: "Keep editing", style: "cancel" },
      { text: "Leave", onPress: () => { latestScan.invalidate(); navigation.dispatch(data.action); } },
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
        working.current = undefined;
        const totals = reviewed.totals ?? defaultTotals(reviewed.items);
        const totalCents = totals.confirmedTotalCents;
        setAmountText(formatCents(totalCents));
        setReceiptPath(reviewed.receiptPath || undefined);
        setReviewItems(reviewed.items);
        setReceiptTotals(totals);
        setReceiptStructured(reviewed.structured ?? null);
        const date = suggestion ?? (reviewed.structured?.dateStatus === "known" ? reviewed.structured.occurredOn : null);
        if (date !== undefined) setSuggestedDate(date);
        if (reviewed.structured?.merchant) setDesc((current) => current.trim() ? current : reviewed.structured!.merchant!);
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

  useEffect(() => {
    if (draftReady || loadingMembers || loadError || reviewStore.getActor() !== userId) return;
    try { setRecoverable(slot.read()); }
    catch { setDraftError("This device could not read the saved draft."); }
    setDraftReady(true);
  }, [draftReady, loadingMembers, loadError, userId, slot]);

  const snapshot = useMemo<DraftData>(() => ({ amountText, desc, occurredOn, suggestedDate,
    payerId, multiplePayers, payments, categoryId, splitMode, weights,
    selections: participants.map(({ id, included, amountText }) => ({ id, included, amountText })),
    receiptPath, reviewItems, receiptTotals, receiptStructured, revision: localRevision,
  }), [amountText, desc, occurredOn, suggestedDate, payerId, multiplePayers, payments, categoryId, splitMode, weights, participants, receiptPath, reviewItems, receiptTotals, receiptStructured, localRevision]);
  const currentSnapshot = useRef(snapshot);
  useEffect(() => { currentSnapshot.current = snapshot; }, [snapshot]);
  useEffect(() => {
    if (!draftReady || !dirty || recoverable || saved || loadingMembers || loadError || reviewStore.getActor() !== userId) return;
    try { slot.write(draftOwner.current, { ...snapshot, working: working.current, pending: pendingSubmission.current ?? undefined }); }
    catch (cause) { setDraftError(cause instanceof Error ? cause.message : "Local storage is unavailable."); }
  }, [draftReady, dirty, recoverable, saved, loadingMembers, loadError, userId, snapshot, slot]);
  const restore = () => {
    if (!recoverable) return;
    const { data } = recoverable;
    draftOwner.current = recoverable.id;
    setAmountText(data.amountText); setDesc(data.desc); setOccurredOn(data.occurredOn); setSuggestedDate(data.suggestedDate);
    setPayerId(data.payerId); setMultiplePayers(data.multiplePayers); setPayments(data.payments); setCategoryId(data.categoryId);
    setSplitMode(data.splitMode); setWeights(data.weights);
    setParticipants(refreshParticipants(data.selections.map((p) => ({ ...p, name: "Group member" })), groupMembers, false));
    setReceiptPath(data.receiptPath); setReviewItems(data.reviewItems);
    setReceiptTotals(data.receiptTotals ?? null); setReceiptStructured(data.receiptStructured ?? null);
    setLocalRevision(data.revision);
    working.current = data.working;
    pendingSubmission.current = data.pending ?? null;
    setUncertain(!!data.pending); setDirty(true); setRecoverable(null);
    if (initial && data.revision !== initial.revision) setError("This draft is based on an older revision. Keep it for reference or discard it and reopen the expense.");
  };
  const discardDraft = () => {
    if (pendingSubmission.current || recoverable?.data.pending) return;
    try { slot.discard(recoverable?.id ?? draftOwner.current); }
    catch { setDraftError("Unable to discard the local draft."); return; }
    if (recoverable) setRecoverable(null);
    else setSaved(true);
  };
  useEffect(() => reviewStore.subscribe(() => {
    const id = pendingReview.current;
    const review = id ? reviewStore.get(id) : undefined;
    if (!review || reviewStore.getActor() !== userId) return;
    working.current = {
      items: review.items, path: review.receiptPath, suggestion: pendingSuggestion.current,
      totals: review.totals, structured: review.structured,
    };
    try { slot.write(draftOwner.current, { ...currentSnapshot.current, working: working.current }); }
    catch { setDraftError("Unable to save receipt review to this device."); }
  }), [slot, userId]);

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
  const openReview = (
    items: ReviewItem[], path: string, suggestion?: string | null,
    totals?: ReceiptTotals | null, structured?: StructuredReceipt | null,
  ) => {
    const draftId = randomUUID();
    const reviewTotals = totals ?? defaultTotals(items);
    const reviewStructured = structured ?? {
      merchant: null, location: null, occurredOn: suggestion ?? null,
      dateStatus: suggestion ? "known" as const : "unknown" as const, warnings: [],
    };
    if (reviewStore.open(draftId, { scope, items, members: people, receiptPath: path, totals: reviewTotals, structured: reviewStructured })) {
      pendingReview.current = draftId;
      pendingSuggestion.current = suggestion;
      working.current = { items, path, suggestion, totals: reviewTotals, structured: reviewStructured };
      setDirty(true);
      try { slot.write(draftOwner.current, { ...currentSnapshot.current, working: working.current }); }
      catch { setDraftError("Unable to save receipt review to this device."); }
      router.push({ pathname: "/otherTab/review-item", params: { draftId } });
    }
  };
  const handleAttachOnly = async (localUri: string) => {
    if (reviewStore.getActor() !== userId || !navigation.isFocused()) return;
    const isLatest = latestScan.start();
    setScanning(true); setReceiptError("");
    try {
      const prepared = await prepareReceiptImage(localUri);
      const path = await uploadReceiptImage(prepared.uri, groupId, userId);
      if (!isLatest() || reviewStore.getActor() !== userId) return;
      setReceiptPath(path); setRetryUri(""); setDirty(true);
    } catch (cause) { if (isLatest()) setReceiptError(cause instanceof Error ? cause.message : "Unable to attach the receipt."); }
    finally { if (isLatest()) setScanning(false); }
  };
  const handleReceiptPicked = async (localUri: string, preparedUri = localUri) => {
    if (reviewStore.getActor() !== userId || !navigation.isFocused()) return;
    const isLatest = latestScan.start();
    setReceiptError("");
    setRetryUri(preparedUri);
    setScanning(true);
    try {
      const { receiptPath: uploadedPath, extraction } = await scanStructuredReceipt(preparedUri, groupId, userId);
      const summary = toReceiptSummary(extraction);
      const ledger = toLedgerLines(extraction);
      if (!ledger.length) throw new Error("No receipt items were recognized.");
      const lines = ledger.map((line) => line.detail);
      let totals = summaryToTotals(summary);
      try {
        reconcile(summary, lines);
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : "Receipt totals do not reconcile.";
        extraction.warnings.push(message);
        totals = { ...totals, confirmedTotalCents: parseMoneyToCents(summary.confirmed_total) };
      }
      const parsedItems: ReviewItem[] = ledger.map((line) => ({
        id: randomUUID(),
        name: line.name,
        lineTotalCents: parseNonNegativeMoneyToCents(line.detail.line_total!),
        priceCents: parseNonNegativeMoneyToCents(line.detail.line_total!),
        quantity: line.detail.quantity ?? null,
        unitPriceCents: line.detail.unit_price ? parseNonNegativeMoneyToCents(line.detail.unit_price) : null,
        discountCents: line.detail.discount ? parseNonNegativeMoneyToCents(line.detail.discount) : null,
        sharedWith: groupMembers.map((member) => member.id),
      }));
      if (!isLatest() || !navigation.isFocused() || reviewStore.getActor() !== userId) return;
      setRetryUri("");
      const structured: StructuredReceipt = {
        merchant: extraction.merchant ?? null,
        location: extraction.location ?? null,
        occurredOn: extraction.date_status === "known" ? extraction.occurred_on ?? null : null,
        dateStatus: extraction.date_status,
        warnings: extraction.warnings,
      };
      openReview(parsedItems, uploadedPath, structured.occurredOn, totals, structured);
    } catch (cause) {
      if (isLatest()) setReceiptError(cause instanceof Error ? cause.message : "Receipt analysis failed.");
    } finally {
      if (isLatest()) setScanning(false);
    }
  };

  const submit = async () => submissionGate.current.run(async () => {
    setSubmitting(true);
    setError("");
    const finish = () => {
      try { slot.discard(draftOwner.current); }
      catch { /* A leftover intent remains replay-safe. */ }
      if (reviewStore.getActor() === userId) setSaved(true);
    };
    let dispatched = false;
    try {
      if (!draftReady || recoverable || loadError) throw new Error("Restore or discard the local draft before saving.");
      if (!groupId || reviewStore.getActor() !== userId) throw new Error("Group and signed-in user are required.");
      if (pendingSubmission.current) {
        const { requestId, payload } = pendingSubmission.current;
        dispatched = true;
        await postExpense(payload, requestId, userId);
        finish();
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
      let receiptSummary: ExpenseCreateDto["receipt_summary"] = null;
      if (itemized) {
        if (!reviewItems.every(isValidReviewItem)) {
          throw new Error("Each item needs a name and positive allocations that add up to its exact price.");
        }
        const itemTotal = reviewItems.reduce((sum, item) => sum + item.priceCents, 0);
        if (itemTotal !== totalCents) throw new Error("Receipt item total must equal the expense total.");
        if (receiptTotals) {
          const summary = totalsToSummary(receiptTotals);
          try {
            const payables = reconcile(summary, reviewItems.map(itemLineDetail));
            if (payables.some((value, index) => value !== reviewItems[index].priceCents)) {
              throw new Error("Receipt allocations are stale. Reopen the receipt review and confirm it again.");
            }
          } catch (cause) {
            if (cause instanceof Error && cause.message.includes("stale")) throw cause;
            throw new Error(`${cause instanceof Error ? cause.message : "Receipt totals changed."} Reopen the receipt review and correct them.`);
          }
          receiptSummary = summary;
        }
        const wireItems = reviewItems.map((item) => {
          const allocations = itemAllocations(item);
          const rule = item.mode && item.mode !== "exact" && item.weights
            ? { mode: item.mode, weights: item.weights }
            : null;
          return {
            name: item.name.trim(),
            price: formatCents(item.priceCents),
            splits: allocations.map((allocation) => ({ user_id: allocation.user_id, amount: formatCents(allocation.amount_cents) })),
            ...(rule ? { allocation_rule: rule } : {}),
            ...(receiptSummary ? { line_detail: itemLineDetail(item) } : {}),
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
        receipt_summary: receiptSummary,
        merchant: receiptStructured?.merchant?.trim() || undefined,
        ...(initial && receiptPath === hydrated?.receiptPath ? {} : { receipt_image_url: receiptPath ?? null }),
      };
      if (initial) {
        if (!localRevision || localRevision !== initial.revision) throw new Error("The edit revision is stale. Reopen the expense without this draft.");
        await updateExpense(initial.id, payload, localRevision, userId);
        finish();
        return;
      }
      const requestId = randomUUID();
      const pending = { requestId, payload };
      slot.write(draftOwner.current, { ...snapshot, pending });
      pendingSubmission.current = pending;
      dispatched = true;
      await postExpense(payload, requestId, userId);
      finish();
    } catch (cause) {
      const rejected = cause instanceof ExpenseApiError && [401, 403, 404, 409, 422].includes(cause.status);
      if (pendingSubmission.current && (uncertain || (dispatched && !rejected))) {
        setUncertain(true);
        setError(rejected && cause.status === 401
          ? "Your session expired before we could check whether the expense was saved. Check the group expenses before entering it again."
          : "We could not confirm whether this expense was saved. Retry this same submission before entering it again.");
      } else {
        if (pendingSubmission.current) {
          pendingSubmission.current = null;
          try { slot.write(draftOwner.current, snapshot); }
          catch { setDraftError("The last local submission could not be cleared."); }
        }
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
  const disabled = submitting || scanning || saved || loadingMembers || !!loadError || !draftReady || !!recoverable;
  const invalidSplit = !itemized && splitMode !== "custom" && !preview.rows;
  const editLocked = disabled || uncertain;
  return (
    <SafeAreaView edges={["bottom", "left", "right"]} style={styles.screen}>
      {loadingMembers ? <ActivityIndicator color={themeColors.primary} style={{ marginTop: 20 }} /> : null}
      {loadError ? <Text style={styles.error}>{loadError}</Text> : null}
      {loadError ? <TouchableOpacity onPress={() => setLoadAttempt((attempt) => attempt + 1)}><Text style={styles.action}>Retry group members</Text></TouchableOpacity> : null}
      {membershipNotice ? <Text accessibilityRole="alert" style={styles.error}>{membershipNotice}</Text> : null}
      {draftError ? <Text style={styles.error}>{draftError}</Text> : null}
      {recoverable ? <View>
        <Text style={styles.hint}>Local unsaved draft · {new Date(recoverable.savedAt).toLocaleString()}</Text>
        <TouchableOpacity onPress={restore}><Text style={styles.action}>{recoverable.data.pending ? "Restore pending submission" : "Restore draft"}</Text></TouchableOpacity>
        {!recoverable.data.pending ? <TouchableOpacity onPress={discardDraft}><Text style={styles.action}>Discard saved draft</Text></TouchableOpacity> : null}
      </View> : null}
      {draftReady && !recoverable && !loadError ? <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <OccurrenceDatePicker value={occurredOn} disabled={editLocked} onChange={(date) => { setOccurredOn(date); setSuggestedDate(null); setDirty(true); }} />
        {suggestedDate && suggestedDate !== occurredOn ? <TouchableOpacity disabled={editLocked} onPress={() => {
          setOccurredOn(suggestedDate); setSuggestedDate(null); setDirty(true);
        }}><Text style={styles.action}>Use receipt date {suggestedDate} (suggested)</Text></TouchableOpacity> : null}
        <AmountHeader value={amountText} editable={!itemized && !editLocked} onAmountChange={(text) => { setAmountText(text); setDirty(true); }} />
        <View style={{ height: 12 }} />
        <ScanReceiptButton onAttachWithoutAi={(uri) => void handleAttachOnly(uri)} replacing={!!receiptPath || !!receiptError} onChangeReceipt={handleReceiptPicked} loading={scanning} disabled={disabled || editLocked} />
        {receiptError ? <View>
          <Text accessibilityRole="alert" style={styles.error}>{receiptError} You can retry, choose another photo, or enter the expense manually below.</Text>
          {retryUri ? <TouchableOpacity disabled={disabled || editLocked} onPress={() => void handleReceiptPicked(retryUri)}><Text style={styles.action}>Retry scan</Text></TouchableOpacity> : null}
        </View> : null}
        {working.current && !itemized ? <TouchableOpacity disabled={editLocked} onPress={() => { const review = working.current; if (review) openReview(review.items, review.path, review.suggestion, review.totals, review.structured); }}><Text style={styles.action}>Resume unsaved receipt review</Text></TouchableOpacity> : null}
        <TouchableOpacity disabled={disabled || editLocked} onPress={() => {
          const review = working.current;
          const items = review?.items ?? reviewItems;
          openReview(items, review?.path ?? receiptPath ?? "", review?.suggestion,
            review?.totals ?? receiptTotals ?? defaultTotals(items),
            review?.structured ?? receiptStructured);
        }}><Text style={styles.action}>{itemized ? "Review receipt items" : "Add items manually"}</Text></TouchableOpacity>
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
            <TouchableOpacity key={mode} accessibilityRole="button" accessibilityState={{ selected: splitMode === mode, disabled: itemized || editLocked }} disabled={itemized || editLocked} onPress={() => { setDirty(true); setSplitMode(mode); }} style={[styles.modeButton, (itemized ? mode === "custom" : splitMode === mode) && styles.modeActive, itemized && styles.modeLocked]}>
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
        {dirty && !uncertain ? <TouchableOpacity disabled={submitting} onPress={() => Alert.alert("Discard local draft?", "This does not change any saved expense.", [{ text: "Cancel" }, { text: "Discard", style: "destructive", onPress: discardDraft }])}><Text style={styles.action}>Discard local draft</Text></TouchableOpacity> : null}
      </ScrollView> : null}
      <View style={styles.footer}><AddExpensesButton onPress={() => void submit()} disabled={disabled || (!uncertain && (invalidSplit || (multiplePayers && !payerPreview.valid)))} label={submitting ? "Saving..." : uncertain ? "Retry Same Submission" : initial ? "Save Changes" : "Add Expense"} /></View>
    </SafeAreaView>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: themeColors.background },
  content: { paddingHorizontal: 16, paddingBottom: 36 },
  footer: { paddingHorizontal: 16, paddingVertical: 8 },
  modeRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginVertical: 12 },
  weightInput: { color: themeColors.text, backgroundColor: themeColors.surface, minWidth: 78, padding: 8 },
  modeButton: { flexGrow: 1, minHeight: 44, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: themeColors.border, alignItems: "center" },
  modeActive: { borderColor: themeColors.primary, backgroundColor: themeColors.selected },
  modeLocked: { opacity: 0.75 },
  modeText: { color: themeColors.text, fontWeight: "600" },
  hint: { color: themeColors.muted, marginTop: 10 },
  error: { color: themeColors.danger, paddingHorizontal: 16, paddingTop: 10 },
  action: { color: themeColors.primary, paddingVertical: 12, fontWeight: "700" },
});
