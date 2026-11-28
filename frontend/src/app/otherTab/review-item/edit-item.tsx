import React, { useState } from "react";
import {
  View,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  Image,
  Alert,
} from "react-native";
import { Colors } from "@/constants/colors";
import SectionTitle from "@/components/appTab/reviewItems/SectionTitle";
import { useLocalSearchParams, router } from "expo-router";
import { useRouteReviewDraft, reviewStore } from "@/services/reviewStore";
import type { ReviewItem, ReviewMember } from "@/services/receiptDrafts";
import { formatCents, parseMoneyToCents } from "@/services/money";
import { isValidReviewItem, itemAllocations } from "@/services/expenseFormState";

type Row = { id: string; name: string; included: boolean; amount: string };

export default function EditItemScreen() {
  const { itemId } = useLocalSearchParams<{ itemId?: string }>();
  const { id, draft } = useRouteReviewDraft();
  const item = draft?.items.find((row) => row.id === itemId);
  if (!draft || draft.confirmed || !item) return <View style={styles.screen}><Text style={styles.label}>This receipt item is no longer available.</Text></View>;
  return <EditItemForm key={`${id}:${item.id}`} draftId={id} item={item} members={draft.members} />;
}

function EditItemForm({ draftId, item, members }: { draftId: string; item: ReviewItem; members: ReviewMember[] }) {
  const [name, setName] = useState(item.name);
  const [price, setPrice] = useState(formatCents(item.priceCents));
  const [custom, setCustom] = useState(!!item.allocations);

  // Build rows from real members, marking those in sharedWith as included
  const [rows, setRows] = useState<Row[]>(
    members.map((m) => {
      const isIncluded = item.sharedWith.includes(m.id);
      const cents = isValidReviewItem(item) ? itemAllocations(item).find((row) => row.user_id === m.id)?.amount_cents : undefined;
      return {
        id: m.id,
        name: m.name,
        included: isIncluded,
        amount: cents === undefined ? "" : formatCents(cents),
      };
    }),
  );

  const toggleRow = (id: string) => {
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, included: !r.included } : r)),
    );
  };
  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.label}>Item Name</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          style={styles.input}
          placeholder="Item name"
          placeholderTextColor={Colors.textGray}
        />

        <Text style={[styles.label, { marginTop: 14 }]}>Price</Text>
        <View style={styles.inputRow}>
          <Text style={styles.prefix}>$</Text>
          <TextInput
            keyboardType="decimal-pad"
            value={price}
            onChangeText={setPrice}
            style={[
              styles.input,
              {
                flex: 1,
                marginTop: 0,
                backgroundColor: "transparent",
                borderWidth: 0,
              },
            ]}
          />
        </View>

        <View style={{ height: 12 }} />
        <SectionTitle>SPLIT BREAKDOWN</SectionTitle>
        <TouchableOpacity onPress={() => setCustom((value) => !value)} accessibilityRole="button">
          <Text style={styles.label}>{custom ? "Exact amounts · Use equal split" : "Equal split · Enter exact amounts"}</Text>
        </TouchableOpacity>

        <View>
          {rows.map((r) => (
            <View key={r.id} style={styles.row}>
              <TouchableOpacity
                onPress={() => toggleRow(r.id)}
                style={[styles.radio, r.included && styles.radioOn]}
              />
              <Image
                source={require("../../../../assets/images/default_ava.jpg")}
                style={styles.avatarSmall}
              />
              <Text style={styles.rowName}>{r.name}</Text>
              {custom && r.included ? <TextInput
                accessibilityLabel={`Amount assigned to ${r.name}`}
                keyboardType="decimal-pad"
                value={r.amount}
                placeholder="0.00"
                placeholderTextColor={Colors.textGray}
                style={styles.amountInput}
                onChangeText={(amount) => setRows((prev) => prev.map((row) => row.id === r.id ? { ...row, amount } : row))}
              /> : null}
            </View>
          ))}
        </View>

        <View style={{ height: 18 }} />
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity
          onPress={() => {
            try {
              const includedIds = rows
                .filter((r) => r.included)
                .map((r) => r.id);
              if (!name.trim() || includedIds.length === 0) throw new Error("Enter a name and assign at least one participant.");
              const updated = {
                ...item,
                name: name.trim(),
                priceCents: parseMoneyToCents(price),
                sharedWith: includedIds,
                allocations: custom ? rows.filter((row) => row.included).map((row) => ({ user_id: row.id, amount_cents: parseMoneyToCents(row.amount) })) : undefined,
              };
              if (!isValidReviewItem(updated)) throw new Error("Positive item allocations must add up to the item price exactly.");
              reviewStore.changeItems(draftId, (items) => items.map((row) => row.id === item.id ? updated : row));
              router.back();
            } catch (error) { Alert.alert("Invalid item", error instanceof Error ? error.message : "Check item details."); }
          }}
          style={styles.primaryBtn}
          activeOpacity={0.9}
        >
          <Text style={styles.check}>✓</Text>
          <Text style={styles.primaryText}>Save Changes</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: 16, paddingBottom: 24 },
  label: { color: Colors.textGray, marginTop: 8, marginBottom: 6 },
  input: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 12,
    color: "#fff",
    borderWidth: 1,
    borderColor: Colors.border,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surface,
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  prefix: { color: Colors.textGray, fontSize: 16, marginRight: 6 },
  row: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 10,
  },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: "#82e1ae",
    marginRight: 10,
  },
  radioOn: { backgroundColor: "#11c26a" },
  avatarSmall: { width: 24, height: 24, borderRadius: 12, marginRight: 10 },
  rowName: { color: "#fff", fontWeight: "600", flex: 1 },
  amountField: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0d1a14",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 10,
    height: 36,
  },
  currency: { color: Colors.textGray, marginRight: 4 },
  amountInput: { color: "#fff", minWidth: 60, textAlign: "right" },
  footer: { padding: 12, backgroundColor: Colors.background },
  primaryBtn: {
    backgroundColor: Colors.primary,
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },
  check: { color: "#083b1f", fontWeight: "900", marginRight: 8, fontSize: 18 },
  primaryText: { color: "#083b1f", fontWeight: "800", fontSize: 16 },
});
