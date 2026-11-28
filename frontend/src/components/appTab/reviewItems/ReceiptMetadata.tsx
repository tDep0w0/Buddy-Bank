import React from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { Colors } from "@/constants/colors";
import { calendarDate } from "@/services/expenseDate";
import type { StructuredReceipt } from "@/services/receiptDrafts";

type Props = {
  structured: StructuredReceipt;
  onChange: (structured: StructuredReceipt) => void;
};

export default function ReceiptMetadata({ structured, onChange }: Props) {
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Receipt details</Text>
      <Text style={styles.label}>Merchant</Text>
      <TextInput
        accessibilityLabel="Receipt merchant"
        style={styles.input}
        value={structured.merchant ?? ""}
        placeholder="Merchant name"
        placeholderTextColor={Colors.textGray}
        onChangeText={(merchant) => onChange({ ...structured, merchant: merchant.trim() || null })}
      />
      <Text style={styles.label}>Purchase date (YYYY-MM-DD, optional)</Text>
      <TextInput
        accessibilityLabel="Receipt purchase date"
        style={styles.input}
        keyboardType="numbers-and-punctuation"
        value={structured.occurredOn ?? ""}
        placeholder="Leave blank if unknown"
        placeholderTextColor={Colors.textGray}
        onChangeText={(value) => {
          const text = value.trim();
          if (!text) { onChange({ ...structured, occurredOn: null, dateStatus: "unknown" }); return; }
          if (calendarDate(text)) onChange({ ...structured, occurredOn: text, dateStatus: "known" });
        }}
      />
      {structured.dateStatus !== "known" ? <Text style={styles.warning}>Receipt date is unreadable. Enter it from the original receipt or leave it blank.</Text> : null}
      {structured.warnings.map((warning, index) => <Text key={`${index}:${warning}`} accessibilityRole="alert" style={styles.warning}>{warning}</Text>)}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: Colors.surface, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, marginBottom: 14 },
  title: { color: "#fff", fontWeight: "700", marginBottom: 10 },
  label: { color: Colors.textGray, fontSize: 12, marginTop: 8, marginBottom: 4 },
  input: { color: "#fff", borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 8 },
  warning: { color: "#ffcf7a", marginTop: 8 },
});
