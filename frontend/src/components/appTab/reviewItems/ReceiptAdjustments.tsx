import React from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { Colors } from "@/constants/colors";
import { formatCents, parseNonNegativeMoneyToCents } from "@/services/money";
import type { ReceiptTotals } from "@/services/receiptDrafts";

const FIELDS: [keyof ReceiptTotals, string][] = [
  ["subtotalCents", "Subtotal"], ["discountCents", "Discount"], ["taxCents", "Tax"],
  ["feesCents", "Service fees"], ["tipCents", "Tip"], ["confirmedTotalCents", "Final total"],
];

export default function ReceiptAdjustments({ totals, onChange }: { totals: ReceiptTotals; onChange: (totals: ReceiptTotals) => void }) {
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Receipt adjustments · USD</Text>
      <View style={styles.grid}>
        {FIELDS.map(([key, label]) => <View key={key} style={styles.field}>
          <Text style={styles.label}>{label}</Text>
          <TextInput accessibilityLabel={label} style={styles.input} keyboardType="decimal-pad" value={formatCents(totals[key] as number)}
            onChangeText={(value) => { try { onChange({ ...totals, [key]: parseNonNegativeMoneyToCents(value) }); } catch { /* Keep the last valid value while typing. */ } }} />
        </View>)}
      </View>
      {totals.extractedTotalCents !== null && totals.extractedTotalCents !== totals.confirmedTotalCents ? <Text style={styles.warning}>
        Scanned final total ${formatCents(totals.extractedTotalCents)}; you confirmed ${formatCents(totals.confirmedTotalCents)}.
      </Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: Colors.surface, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, marginBottom: 14 },
  title: { color: "#fff", fontWeight: "700", marginBottom: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  field: { width: "47%" },
  label: { color: Colors.textGray, fontSize: 12, marginBottom: 4 },
  input: { color: "#fff", borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 8 },
  warning: { color: "#ffcf7a", marginTop: 10 },
});
