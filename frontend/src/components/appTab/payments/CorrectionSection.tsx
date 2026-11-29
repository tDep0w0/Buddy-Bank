import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { formatCents, parseStoredMoneyToCents } from "@/services/money";
import {
  canRequestCorrection,
  canResolveCorrection,
  correctionReversalLabel,
  paymentStatusLabel,
  type CorrectionRead,
  type SettlementRecord,
} from "@/services/settlement";

type Props = {
  settlements: SettlementRecord[];
  corrections: Record<string, CorrectionRead[]>;
  actor: string;
  readOnly: boolean;
  busy: boolean;
  onRequest: (record: SettlementRecord, reason: string, key: string) => void;
  onApprove: (record: SettlementRecord, correction: CorrectionRead) => void;
  onReject: (record: SettlementRecord, correction: CorrectionRead) => void;
};

export default function CorrectionSection({
  settlements, corrections, actor, readOnly, busy, onRequest, onApprove, onReject,
}: Props) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const history = settlements.filter((record) => !["reported", "cancelled"].includes(record.status));

  if (history.length === 0) {
    return <Text style={styles.empty}>No confirmed payments to review yet.</Text>;
  }

  return (
    <View>
      {history.map((record) => {
        let amount = "—";
        try { amount = `$${formatCents(parseStoredMoneyToCents(record.amount))}`; }
        catch { /* Keep the unavailable marker. */ }
        const rows = corrections[record.id] ?? [];
        const canRequest = !readOnly && canRequestCorrection(record, actor, rows);
        const reason = reasons[record.id] ?? "";
        return (
          <View style={styles.card} key={record.id}>
            <View style={styles.top}>
              <Text style={styles.title}>{record.borrower_id === actor ? "You paid" : "Payment to you"}</Text>
              <Text style={styles.amount}>{amount}</Text>
            </View>
            <Text style={styles.meta}>
              {paymentStatusLabel(record.status)} · {correctionReversalLabel(record)}
            </Text>
            <Text style={styles.meta}>Recorded {new Date(record.created_at).toLocaleString()}</Text>
            {record.note ? <Text style={styles.note}>{record.note}</Text> : null}
            {rows.map((correction) => (
              <View style={styles.correction} key={correction.id}>
                <Text style={styles.detail}>Correction: {correction.reason}</Text>
                <Text style={styles.meta}>
                  {paymentStatusLabel(correction.status)} · requested by {correction.requester_id === actor ? "you" : "the other party"}
                </Text>
                {!readOnly && canResolveCorrection(correction, record, actor) ? (
                  <View style={styles.actions}>
                    <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => onApprove(record, correction)}>
                      <Text style={styles.action}>Approve reversal</Text>
                    </TouchableOpacity>
                    <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => onReject(record, correction)}>
                      <Text style={styles.danger}>Reject</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            ))}
            {canRequest ? (
              <View style={styles.request}>
                <TextInput
                  accessibilityLabel={`Reason for correcting ${record.id}`}
                  placeholder="Explain what needs correcting"
                  placeholderTextColor={themeColors.placeholder}
                  maxLength={500}
                  multiline
                  value={reason}
                  onChangeText={(text) => setReasons((current) => ({ ...current, [record.id]: text }))}
                  editable={!busy}
                  style={styles.input}
                />
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={busy || !reason.trim()}
                  onPress={() => {
                    onRequest(record, reason.trim(), randomUUID());
                    setReasons((current) => ({ ...current, [record.id]: "" }));
                  }}
                >
                  {busy ? <ActivityIndicator color={themeColors.primary} /> : <Text style={styles.action}>Request correction</Text>}
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  card: { backgroundColor: themeColors.surface, borderRadius: 12, padding: 14, marginBottom: 10 },
  top: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  title: { color: themeColors.text, fontWeight: "700", fontSize: 16 },
  amount: { color: themeColors.primary, fontWeight: "700" },
  meta: { color: themeColors.muted, fontSize: 12, marginTop: 4 },
  note: { color: themeColors.muted, fontStyle: "italic", marginTop: 6 },
  detail: { color: themeColors.text, marginTop: 4 },
  correction: { borderTopWidth: 1, borderTopColor: themeColors.border, marginTop: 10, paddingTop: 8 },
  request: { borderTopWidth: 1, borderTopColor: themeColors.border, marginTop: 10, paddingTop: 8 },
  input: { color: themeColors.text, backgroundColor: themeColors.background, borderRadius: 8, padding: 10, minHeight: 52, textAlignVertical: "top" },
  actions: { flexDirection: "row", gap: 16, marginTop: 8 },
  action: { color: themeColors.primary, fontWeight: "700", paddingVertical: 8 },
  danger: { color: themeColors.danger, fontWeight: "700", paddingVertical: 8 },
  empty: { color: themeColors.muted, paddingVertical: 12 },
});
