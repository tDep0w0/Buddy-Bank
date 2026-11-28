import React, { useMemo } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Colors } from "@/constants/colors";
import TotalBillCard from "@/components/appTab/reviewItems/TotalBillCard";
import ViewReceiptButton from "@/components/appTab/reviewItems/ViewReceiptButton";
import SectionTitle from "@/components/appTab/reviewItems/SectionTitle";
import SplitChips from "@/components/appTab/reviewItems/SplitChips";
import ItemsList from "@/components/appTab/reviewItems/ItemsList";
import FooterPrimaryButton from "@/components/appTab/reviewItems/FooterPrimaryButton";
import { useRouteReviewDraft, reviewStore } from "@/services/reviewStore";
import type { ReviewItem } from "@/services/receiptDrafts";
import { aggregateItemAllocations, formatCents, MAX_MONEY_CENTS } from "@/services/money";
import { isValidReviewItem, itemAllocations } from "@/services/expenseFormState";

const noItems: ReviewItem[] = [];

export default function ReviewItemsScreen() {
  const { id, draft } = useRouteReviewDraft();
  const items = draft?.items ?? noItems;
  const totalCents = items.reduce((sum, item) => sum + item.priceCents, 0);
  const allocations = useMemo(() => aggregateItemAllocations(items.filter(isValidReviewItem).map((item) => ({
    allocations: itemAllocations(item),
  }))), [items]);
  if (!draft) return <View style={styles.screen}><Text style={styles.error}>This receipt draft is no longer available.</Text></View>;
  const { members, receiptPath } = draft;
  const chips = members.map((member) => ({
    id: member.id,
    name: member.name,
    amountCents: allocations.get(member.id) ?? 0,
    isMe: false,
  }));
  const invalidItems = items.some((item) => !isValidReviewItem(item));
  const invalidTotal = totalCents > MAX_MONEY_CENTS || !Number.isSafeInteger(totalCents);

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topCard}>
          {!invalidTotal ? <TotalBillCard totalCents={totalCents} /> : null}
          {receiptPath ? <ViewReceiptButton draftId={id} /> : null}
          {!invalidTotal ? <Text style={styles.helper}>Item total: ${formatCents(totalCents)}. This exact amount becomes the expense total.</Text> : null}
          {invalidItems ? <Text style={styles.error}>Each item needs a name and positive allocations that add up to its price.</Text> : null}
          {invalidTotal ? <Text style={styles.error}>This receipt exceeds the maximum expense amount.</Text> : null}
        </View>
        <SectionTitle>SPLIT BREAKDOWN</SectionTitle>
        <SplitChips chips={chips} />
        <View style={{ height: 18 }} />
        <ItemsList items={items} draftId={id} />
      </ScrollView>
      <FooterPrimaryButton label="Confirm & Split" onPress={() => {
        if (invalidItems || invalidTotal || items.length === 0 || totalCents <= 0) {
          Alert.alert("Review incomplete", "Add valid receipt items and assign at least one group member to each.");
          return;
        }
        if (reviewStore.confirm(id)) router.back();
      }} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 16, paddingBottom: 28 },
  topCard: { marginBottom: 16 },
  helper: { color: Colors.textGray, marginTop: 10 },
  error: { color: "#ff8f8f", marginTop: 8 },
});
