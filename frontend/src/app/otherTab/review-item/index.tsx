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
import { useReviewStore, reviewStore } from "@/services/reviewStore";
import { allocateEvenly, aggregateItemAllocations, formatCents } from "@/services/money";

export default function ReviewItemsScreen() {
  const { items, members, receiptPath, groupId } = useReviewStore();
  const totalCents = items.reduce((sum, item) => sum + item.priceCents, 0);
  const allocations = useMemo(() => aggregateItemAllocations(items.map((item) => ({
    allocations: item.sharedWith.length ? allocateEvenly(item.priceCents, item.sharedWith).map((row) => ({ user_id: row.user_id, amount_cents: row.amount_cents })) : [],
  }))), [items]);
  const chips = members.map((member) => ({
    id: member.id,
    name: member.name,
    amountCents: allocations.get(member.id) ?? 0,
    isMe: false,
  }));
  const invalidItems = items.some((item) => !item.name.trim() || item.priceCents <= 0 || item.sharedWith.length === 0);

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topCard}>
          <TotalBillCard totalCents={totalCents} />
          <ViewReceiptButton receiptPath={receiptPath} groupId={groupId} />
          <Text style={styles.helper}>Item total: ${formatCents(totalCents)}. This exact amount becomes the expense total.</Text>
          {invalidItems ? <Text style={styles.error}>Every item must have a positive price and at least one participant.</Text> : null}
        </View>
        <SectionTitle>SPLIT BREAKDOWN</SectionTitle>
        <SplitChips chips={chips} />
        <View style={{ height: 18 }} />
        <ItemsList items={items.map((item) => ({ id: item.id, name: item.name, priceCents: item.priceCents, sharedWith: item.sharedWith }))} members={members} />
      </ScrollView>
      <FooterPrimaryButton label="Confirm & Split" onPress={() => {
        if (invalidItems || items.length === 0 || totalCents <= 0) {
          Alert.alert("Review incomplete", "Add valid receipt items and assign at least one group member to each.");
          return;
        }
        reviewStore.init({ items, members, receiptPath, groupId, totalBillCents: totalCents });
        reviewStore.setReviewed(true);
        router.back();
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
