import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import { useRef, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { randomUUID } from "expo-crypto";
import OccurrenceDatePicker from "@/components/appTab/addExpense/OccurrenceDatePicker";
import type { DebtEdge } from "@/services/finance";
import { formatCents, parseStoredMoneyToCents } from "@/services/money";
import {
  createOrReusePaymentIntent,
  type PaymentIntent,
  type PaymentMethod,
} from "@/services/settlement";
import {
  PAYMENT_METHODS,
  validatePaymentForm,
} from "@/services/paymentForm";

type Props = {
  debt: DebtEdge;
  pendingCents: number;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (intent: PaymentIntent) => Promise<void>;
};

export default function PaymentReportForm({ debt, pendingCents, submitting, onClose, onSubmit }: Props) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const outstandingCents = parseStoredMoneyToCents(debt.amount);
  const availableCents = Math.max(0, outstandingCents - pendingCents);
  const [amountText, setAmountText] = useState(formatCents(availableCents));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | "">("");
  const [note, setNote] = useState("");
  const [occurredOn, setOccurredOn] = useState<string | null>(null);
  const [error, setError] = useState("");
  const intentRef = useRef<PaymentIntent | null>(null);

  const submit = () => {
    const result = validatePaymentForm({
      amountText,
      outstandingAmount: debt.amount,
      pendingAmount: formatCents(pendingCents),
      paymentMethod,
      note,
      occurredOn,
    });
    if (!result.ok) { setError(result.error); return; }
    setError("");
    const intent = createOrReusePaymentIntent(
      intentRef.current,
      debt.group_id,
      debt.lender_id,
      result.amount,
      paymentMethod as PaymentMethod,
      note,
      occurredOn,
      randomUUID,
    );
    intentRef.current = intent;
    Alert.alert(
      "Report offline payment?",
      `This records that you paid ${debt.lender_name || "the lender"} $${result.amount}. Buddy-Bank records offline payments; it does not transfer money. The recipient must confirm before balances change.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Report payment", onPress: () => void onSubmit(intent) },
      ],
    );
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Report an offline payment</Text>
      <Text style={styles.note}>Outstanding to {debt.lender_name || "this member"}: ${formatCents(outstandingCents)}. Already pending: ${formatCents(pendingCents)}.</Text>
      <View style={styles.row}>
        <TextInput
          accessibilityLabel="Payment amount"
          keyboardType="decimal-pad"
          value={amountText}
          onChangeText={setAmountText}
          style={styles.input}
          editable={!submitting}
        />
        <TouchableOpacity accessibilityRole="button" disabled={submitting} onPress={() => setAmountText(formatCents(availableCents))}>
          <Text style={styles.action}>Full amount</Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.note}>Partial payments are allowed. The remaining balance stays in this group.</Text>
      <Text style={styles.section}>How was it paid?</Text>
      <View style={styles.methods}>
        {PAYMENT_METHODS.map((method) => (
          <TouchableOpacity
            key={method.value}
            accessibilityRole="button"
            accessibilityState={{ selected: paymentMethod === method.value }}
            disabled={submitting}
            onPress={() => setPaymentMethod(method.value)}
            style={[styles.method, paymentMethod === method.value && styles.methodSelected]}
          >
            <Text style={paymentMethod === method.value ? styles.action : styles.note}>{method.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <TextInput
        accessibilityLabel="Payment note"
        placeholder="Optional note (up to 500 characters)"
        placeholderTextColor={themeColors.placeholder}
        maxLength={500}
        multiline
        value={note}
        onChangeText={setNote}
        editable={!submitting}
        style={[styles.input, styles.noteInput]}
      />
      <OccurrenceDatePicker label="Payment date (optional)" value={occurredOn} disabled={submitting} onChange={setOccurredOn} />
      <Text style={styles.disclaimer}>Buddy-Bank records offline payments; it does not transfer money.</Text>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <View style={styles.row}>
        <TouchableOpacity accessibilityRole="button" disabled={submitting} onPress={onClose}>
          <Text style={styles.action}>Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" disabled={submitting} onPress={submit}>
          {submitting ? <ActivityIndicator color={themeColors.primary} /> : <Text style={styles.action}>Report payment</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  card: { backgroundColor: themeColors.surface, borderRadius: 14, padding: 14, marginVertical: 8 },
  title: { color: themeColors.text, fontWeight: "700", fontSize: 17 },
  section: { color: themeColors.text, fontWeight: "600", marginTop: 12 },
  note: { color: themeColors.muted, fontSize: 13, lineHeight: 18 },
  disclaimer: { color: themeColors.muted, fontSize: 12, marginVertical: 10 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 8 },
  input: { color: themeColors.text, backgroundColor: themeColors.background, borderRadius: 8, padding: 10, minWidth: 110 },
  noteInput: { marginTop: 10, minHeight: 60, textAlignVertical: "top" },
  action: { color: themeColors.primary, fontWeight: "700", paddingVertical: 8 },
  methods: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  method: { borderWidth: 1, borderColor: themeColors.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  methodSelected: { borderColor: themeColors.primary },
  error: { color: themeColors.danger, marginTop: 8 },
});
