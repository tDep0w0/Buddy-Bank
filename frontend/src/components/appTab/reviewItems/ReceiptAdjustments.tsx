import type { ThemeColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/themeContext";
import React from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { formatCents, parseNonNegativeMoneyToCents } from "@/services/money";
import type { ReceiptTotals } from "@/services/receiptDrafts";

const FIELDS: [keyof ReceiptTotals, string][] = [
  ["subtotalCents", "Subtotal"], ["discountCents", "Discount"], ["taxCents", "Tax"],
  ["feesCents", "Service fees"], ["tipCents", "Tip"], ["confirmedTotalCents", "Final total"],
];

export default function ReceiptAdjustments({ totals, onChange }: { totals: ReceiptTotals; onChange: (totals: ReceiptTotals) => void }) {
  const styles = useThemedStyles(createStyles);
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

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  card: { backgroundColor: themeColors.surface, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: themeColors.border, marginBottom: 14 },
  title: { color: themeColors.text, fontWeight: "700", marginBottom: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  field: { width: "47%" },
  label: { color: themeColors.muted, fontSize: 12, marginBottom: 4 },
  input: { color: themeColors.text, borderWidth: 1, borderColor: themeColors.border, borderRadius: 8, padding: 8 },
  warning: { color: themeColors.warning, marginTop: 10 },
});
