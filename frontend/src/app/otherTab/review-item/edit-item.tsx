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
import type { AllocationMode } from "@/types/reviewItem";
import { formatCents, parseMoneyToCents, parseNonNegativeMoneyToCents, parseWeight } from "@/services/money";
import { isValidReviewItem, itemAllocations } from "@/services/expenseFormState";

type SplitMode = Exclude<AllocationMode, "exact"> | "exact";
type Row = {
  id: string;
  name: string;
  included: boolean;
  amount: string;
  weight: string;
};

const MODES: { mode: SplitMode; label: string }[] = [
  { mode: "equal", label: "Equal" },
  { mode: "exact", label: "Exact" },
  { mode: "shares", label: "Shares" },
  { mode: "quantity", label: "Quantity" },
  { mode: "percentage", label: "Percent" },
];

export default function EditItemScreen() {
  const { itemId } = useLocalSearchParams<{ itemId?: string }>();
  const { id, draft } = useRouteReviewDraft();
  const item = draft?.items.find((row) => row.id === itemId);
  if (!draft || draft.confirmed || !item) return <View style={styles.screen}><Text style={styles.label}>This receipt item is no longer available.</Text></View>;
  return <EditItemForm key={`${id}:${item.id}`} draftId={id} item={item} members={draft.members} />;
}

function EditItemForm({ draftId, item, members }: { draftId: string; item: ReviewItem; members: ReviewMember[] }) {
  const [name, setName] = useState(item.name);
  const [lineTotal, setLineTotal] = useState(formatCents(item.lineTotalCents ?? item.priceCents));
  const [quantity, setQuantity] = useState(item.quantity === null || item.quantity === undefined ? "" : String(item.quantity));
  const [unitPrice, setUnitPrice] = useState(item.unitPriceCents === null || item.unitPriceCents === undefined ? "" : formatCents(item.unitPriceCents));
  const [discount, setDiscount] = useState(item.discountCents === null || item.discountCents === undefined ? "" : formatCents(item.discountCents));
  const [mode, setMode] = useState<SplitMode>(item.mode ?? (item.allocations ? "exact" : "equal"));
  const [rows, setRows] = useState<Row[]>(() => {
    const allocations = isValidReviewItem(item) ? itemAllocations(item) : [];
    return members.map((member) => ({
      id: member.id,
      name: member.name,
      included: item.sharedWith.includes(member.id),
      amount: allocations.find((row) => row.user_id === member.id)?.amount_cents !== undefined
        ? formatCents(allocations.find((row) => row.user_id === member.id)!.amount_cents)
        : "",
      weight: item.weights?.[member.id] !== undefined
        ? String(item.weights[member.id])
        : mode === "percentage" ? "1" : "1",
    }));
  });

  const updateRow = (id: string, patch: Partial<Row>) => setRows((prev) => prev.map((row) => row.id === id ? { ...row, ...patch } : row));
  const selected = rows.filter((row) => row.included);

  const save = () => {
    try {
      const includedIds = selected.map((row) => row.id);
      if (!name.trim() || !includedIds.length) throw new Error("Enter a name and assign at least one participant.");
      const parsedQuantity = quantity.trim() ? Number(quantity) : null;
      if (parsedQuantity !== null && (!Number.isInteger(parsedQuantity) || parsedQuantity < 1)) throw new Error("Quantity must be a whole number.");
      const lineTotalCents = parseNonNegativeMoneyToCents(lineTotal);
      let allocations: ReviewItem["allocations"];
      let weights: Record<string, number> | undefined;
      if (mode === "exact") {
        allocations = selected.map((row) => ({ user_id: row.id, amount_cents: parseMoneyToCents(row.amount) }));
      } else {
        weights = Object.fromEntries(selected.map((row) => [row.id,
          mode === "percentage" ? parseMoneyToCents(row.weight) : parseWeight(row.weight, false)]));
        if (mode === "percentage" && Object.values(weights).reduce((sum, value) => sum + value, 0) !== 10000) {
          throw new Error("Percentages must total exactly 100%.");
        }
        if (mode === "quantity" && (parsedQuantity === null || Object.values(weights).reduce((sum, value) => sum + value, 0) !== parsedQuantity)) {
          throw new Error("Assigned units must equal the receipt quantity.");
        }
      }
      const updated: ReviewItem = {
        ...item,
        name: name.trim(),
        mode,
        weights,
        allocations,
        sharedWith: includedIds,
        lineTotalCents,
        quantity: parsedQuantity,
        unitPriceCents: unitPrice.trim() ? parseNonNegativeMoneyToCents(unitPrice) : null,
        discountCents: discount.trim() ? parseNonNegativeMoneyToCents(discount) : null,
      };
      if (!isValidReviewItem(updated)) throw new Error("Allocations must add up exactly to the item's payable amount.");
      reviewStore.changeItems(draftId, (items) => items.map((row) => row.id === item.id ? updated : row));
      router.back();
    } catch (error) { Alert.alert("Invalid item", error instanceof Error ? error.message : "Check item details."); }
  };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.label}>Item Name</Text>
        <TextInput value={name} onChangeText={setName} style={styles.input} placeholder="Item name" placeholderTextColor={Colors.textGray} />

        <Text style={[styles.label, { marginTop: 14 }]}>Receipt line total</Text>
        <View style={styles.inputRow}>
          <Text style={styles.prefix}>$</Text>
          <TextInput keyboardType="decimal-pad" value={lineTotal} onChangeText={setLineTotal} style={[styles.input, styles.inlineInput]} />
        </View>
        {item.lineTotalCents !== undefined && item.lineTotalCents !== null && item.lineTotalCents !== item.priceCents
          ? <Text style={styles.helper}>Computed payable after receipt adjustments: ${formatCents(item.priceCents)}.</Text>
          : null}

        <SectionTitle>RECEIPT LINE (OPTIONAL)</SectionTitle>
        <View style={styles.grid}>
          <TextInput accessibilityLabel="Quantity" style={[styles.input, styles.gridItem]} keyboardType="number-pad" placeholder="Qty" placeholderTextColor={Colors.textGray} value={quantity} onChangeText={setQuantity} />
          <TextInput accessibilityLabel="Unit price" style={[styles.input, styles.gridItem]} keyboardType="decimal-pad" placeholder="Unit price" placeholderTextColor={Colors.textGray} value={unitPrice} onChangeText={setUnitPrice} />
          <TextInput accessibilityLabel="Item discount" style={[styles.input, styles.gridItem]} keyboardType="decimal-pad" placeholder="Discount" placeholderTextColor={Colors.textGray} value={discount} onChangeText={setDiscount} />
        </View>

        <View style={{ height: 12 }} />
        <SectionTitle>SPLIT BREAKDOWN</SectionTitle>
        <View style={styles.modeRow}>
          {MODES.map((option) => (
            <TouchableOpacity key={option.mode} onPress={() => setMode(option.mode)} style={[styles.modeButton, mode === option.mode && styles.modeActive]}>
              <Text style={styles.modeText}>{option.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity onPress={() => setRows((prev) => prev.map((row) => ({ ...row, included: true })))}>
          <Text style={styles.action}>Select all participants</Text>
        </TouchableOpacity>
        <Text style={styles.helper}>
          {mode === "equal" ? "Exact cents use largest remainder, then member-ID order."
            : mode === "percentage" ? "Enter basis points (100% = 10000) so the total is exactly 100%."
            : mode === "quantity" ? "Enter assigned units; their sum must equal the receipt quantity."
            : "Enter the exact amount each participant owes."}
        </Text>

        <View>
          {rows.map((row) => (
            <View key={row.id} style={styles.row}>
              <TouchableOpacity onPress={() => updateRow(row.id, { included: !row.included })} style={[styles.radio, row.included && styles.radioOn]} />
              <Image source={require("../../../../assets/images/default_ava.jpg")} style={styles.avatarSmall} />
              <Text style={styles.rowName}>{row.name}</Text>
              {row.included && mode !== "equal" ? <TextInput
                accessibilityLabel={`${mode === "exact" ? "Amount" : mode === "percentage" ? "Basis points" : "Weight"} for ${row.name}`}
                keyboardType={mode === "exact" || mode === "percentage" ? "decimal-pad" : "number-pad"}
                value={mode === "exact" ? row.amount : row.weight}
                placeholder={mode === "exact" ? "0.00" : "1"}
                placeholderTextColor={Colors.textGray}
                style={styles.amountInput}
                onChangeText={(value) => updateRow(row.id, mode === "exact" ? { amount: value } : { weight: value })}
              /> : null}
            </View>
          ))}
        </View>

        <View style={{ height: 18 }} />
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity onPress={save} style={styles.primaryBtn} activeOpacity={0.9}>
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
  helper: { color: Colors.textGray, marginTop: 8 },
  action: { color: Colors.primary, fontWeight: "700", marginVertical: 8 },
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
  inlineInput: { flex: 1, marginTop: 0, backgroundColor: "transparent", borderWidth: 0 },
  prefix: { color: Colors.textGray, fontSize: 16, marginRight: 6 },
  grid: { flexDirection: "row", gap: 8 },
  gridItem: { flex: 1 },
  modeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginVertical: 10 },
  modeButton: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: Colors.border },
  modeActive: { borderColor: Colors.primary, backgroundColor: "rgba(16,185,129,0.12)" },
  modeText: { color: "#fff", fontWeight: "600" },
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
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: "#82e1ae", marginRight: 10 },
  radioOn: { backgroundColor: "#11c26a" },
  avatarSmall: { width: 24, height: 24, borderRadius: 12, marginRight: 10 },
  rowName: { color: "#fff", fontWeight: "600", flex: 1 },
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
