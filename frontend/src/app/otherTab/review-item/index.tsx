import type { ThemeColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/themeContext";
import React, { useMemo } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import TotalBillCard from "@/components/appTab/reviewItems/TotalBillCard";
import ViewReceiptButton from "@/components/appTab/reviewItems/ViewReceiptButton";
import SectionTitle from "@/components/appTab/reviewItems/SectionTitle";
import SplitChips from "@/components/appTab/reviewItems/SplitChips";
import ItemsList from "@/components/appTab/reviewItems/ItemsList";
import ReceiptAdjustments from "@/components/appTab/reviewItems/ReceiptAdjustments";
import ReceiptMetadata from "@/components/appTab/reviewItems/ReceiptMetadata";
import FooterPrimaryButton from "@/components/appTab/reviewItems/FooterPrimaryButton";
import { useRouteReviewDraft, reviewStore } from "@/services/reviewStore";
import type { ReceiptTotals, ReviewItem, StructuredReceipt } from "@/services/receiptDrafts";
import { defaultTotals, itemLineDetail, reconcile, totalsToSummary } from "@/services/receiptV1";
import { aggregateItemAllocations, formatCents, MAX_MONEY_CENTS } from "@/services/money";
import { isValidReviewItem, itemAllocations } from "@/services/expenseFormState";

const noItems: ReviewItem[] = [];
const fallbackStructured: StructuredReceipt = { merchant: null, location: null, occurredOn: null, dateStatus: "unknown", warnings: [] };

export default function ReviewItemsScreen() {
  const styles = useThemedStyles(createStyles);
  const { id, draft } = useRouteReviewDraft();
  const items = draft?.items ?? noItems;
  const totals = draft?.totals ?? defaultTotals(items);
  const structured = draft?.structured ?? fallbackStructured;
  const reconciliation = useMemo(() => {
    try {
      return { payables: reconcile(totalsToSummary(totals), items.map(itemLineDetail)), error: "" };
    } catch (cause) {
      return { payables: null, error: cause instanceof Error ? cause.message : "Receipt totals do not reconcile." };
    }
  }, [totals, items]);
  const effectiveItems = useMemo(() => reconciliation.payables
    ? items.map((item, index) => ({ ...item, priceCents: reconciliation.payables![index] }))
    : items, [items, reconciliation.payables]);
  const totalCents = effectiveItems.reduce((sum, item) => sum + item.priceCents, 0);
  const allocations = useMemo(() => aggregateItemAllocations(effectiveItems.filter(isValidReviewItem).map((item) => ({
    allocations: itemAllocations(item),
  }))), [effectiveItems]);
  if (!draft) return <View style={styles.screen}><Text style={styles.error}>This receipt draft is no longer available.</Text></View>;
  const { members, receiptPath } = draft;
  const chips = members.map((member) => ({
    id: member.id,
    name: member.name,
    amountCents: allocations.get(member.id) ?? 0,
    isMe: false,
  }));
  const invalidItems = effectiveItems.some((item) => !isValidReviewItem(item));
  const invalidTotal = totalCents > MAX_MONEY_CENTS || !Number.isSafeInteger(totalCents);
  const blocked = reconciliation.error || invalidItems || invalidTotal || effectiveItems.length === 0 || totalCents <= 0;

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topCard}>
          {!invalidTotal ? <TotalBillCard totalCents={totalCents} /> : null}
          {receiptPath ? <ViewReceiptButton draftId={id} /> : null}
          {!invalidTotal ? <Text style={styles.helper}>
            {reconciliation.error ? "Receipt totals must reconcile before continuing." : `Exact receipt total: $${formatCents(totalCents)}.`}
          </Text> : null}
          {reconciliation.error ? <Text accessibilityRole="alert" style={styles.error}>{reconciliation.error}</Text> : null}
          {invalidItems ? <Text style={styles.error}>Each item needs a name and allocations that add up exactly to its payable amount.</Text> : null}
          {invalidTotal ? <Text style={styles.error}>This receipt exceeds the maximum expense amount.</Text> : null}
        </View>
        <ReceiptMetadata structured={structured} onChange={(next) => reviewStore.changeStructured(id, () => next)} />
        <ReceiptAdjustments totals={totals} onChange={(next: ReceiptTotals) => reviewStore.changeTotals(id, () => next)} />
        <SectionTitle>SPLIT BREAKDOWN</SectionTitle>
        <SplitChips chips={chips} />
        <View style={{ height: 18 }} />
        <ItemsList items={effectiveItems} members={members} draftId={id} />
      </ScrollView>
      <FooterPrimaryButton label="Confirm & Split" onPress={() => {
        if (blocked) {
          Alert.alert("Review incomplete", reconciliation.error || "Add valid receipt items and assign at least one group member to each.");
          return;
        }
        // Store the reconciled payable per line; retain the raw line total in
        // line_detail so later edits re-run the exact same reconciliation.
        reviewStore.changeItems(id, () => effectiveItems);
        if (reviewStore.confirm(id)) router.back();
      }} />
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: themeColors.background },
  content: { paddingHorizontal: 16, paddingBottom: 28 },
  topCard: { marginBottom: 16 },
  helper: { color: themeColors.muted, marginTop: 10 },
  error: { color: themeColors.danger, marginTop: 8 },
});
