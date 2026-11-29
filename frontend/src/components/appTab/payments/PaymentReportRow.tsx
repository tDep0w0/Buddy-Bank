import type { ThemeColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/themeContext";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import type { PaymentReportItem } from "@/services/finance";
import { formatCents, parseStoredMoneyToCents } from "@/services/money";
import { canCancelReport, canConfirmReport } from "@/services/settlement";

type Props = {
  report: PaymentReportItem;
  actor: string;
  busy?: boolean;
  onConfirm: (report: PaymentReportItem) => void;
  onDispute: (report: PaymentReportItem) => void;
  onCancel: (report: PaymentReportItem) => void;
};

export default function PaymentReportRow({ report, actor, busy, onConfirm, onDispute, onCancel }: Props) {
  const styles = useThemedStyles(createStyles);
  let amount = "—";
  try { amount = `$${formatCents(parseStoredMoneyToCents(report.amount))}`; }
  catch { /* Keep the unavailable marker. */ }
  const canConfirm = canConfirmReport(report, actor);
  const canCancel = canCancelReport(report, actor);
  const canDispute = canConfirm;
  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <Text style={styles.title}>{report.group_name}</Text>
        <Text style={styles.amount}>{amount}</Text>
      </View>
      <Text style={styles.detail}>
        {report.borrower_name} reported paying {report.lender_name}
      </Text>
      <Text style={styles.meta}>
        Pending confirmation · {report.payment_method ? report.payment_method.replace(/_/g, " ") : "method not specified"}
        {report.occurred_on ? ` · ${report.occurred_on}` : ""}
      </Text>
      {report.note ? <Text style={styles.note}>{report.note}</Text> : null}
      <View style={styles.actions}>
        {canConfirm ? <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => onConfirm(report)}>
          <Text style={styles.action}>Confirm</Text>
        </TouchableOpacity> : null}
        {canDispute ? <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => onDispute(report)}>
          <Text style={styles.danger}>Dispute</Text>
        </TouchableOpacity> : null}
        {canCancel ? <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => onCancel(report)}>
          <Text style={styles.danger}>Cancel report</Text>
        </TouchableOpacity> : null}
        {!canConfirm && !canCancel ? <Text style={styles.meta}>Only the involved parties can update this report.</Text> : null}
      </View>
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  card: { backgroundColor: themeColors.surface, borderRadius: 12, padding: 14, marginBottom: 10 },
  top: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  title: { color: themeColors.text, fontWeight: "700", fontSize: 16, flexShrink: 1 },
  amount: { color: themeColors.primary, fontWeight: "700" },
  detail: { color: themeColors.text, marginTop: 6 },
  meta: { color: themeColors.muted, fontSize: 12, marginTop: 4 },
  note: { color: themeColors.muted, marginTop: 6, fontStyle: "italic" },
  actions: { flexDirection: "row", gap: 16, marginTop: 10 },
  action: { color: themeColors.primary, fontWeight: "700" },
  danger: { color: themeColors.danger, fontWeight: "700" },
});
