import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import { View, Text, StyleSheet, Image, TouchableOpacity, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";

interface Props {
  debtor: string;
  creditor: string;
  amount: string;
  debtorImageUrl?: string | null;
  creditorImageUrl?: string | null;
  onUp?: () => void;
  isSubmitting?: boolean;
  type: "owe" | "owed";
  actionLabel?: string;
  pendingText?: string | null;
}

export default function DebtDetailElement({
  debtor,
  creditor,
  amount,
  debtorImageUrl,
  creditorImageUrl,
  onUp,
  isSubmitting = false,
  type,
  actionLabel = "Report payment",
  pendingText,
}: Props) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const colorAmount = type === 'owe'
    ? themeColors.danger
    : themeColors.primary;
  const avatarUrl = type === "owe" ? debtorImageUrl : creditorImageUrl;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Image
          source={avatarUrl ? { uri: avatarUrl } : require("../../../assets/images/default_ava.jpg")}
          style={styles.avatar}
        />

        <View>
          <Text style={styles.textLine}>
            {type === "owe" ? `You owe ${creditor}` : `${debtor} owes you`}
          </Text>
          <Text style={[styles.amount, {color: colorAmount}]}>${amount}</Text>
        </View>
      </View>

      <View style={styles.actions}>
        {onUp ? (
          <TouchableOpacity
            style={[styles.up, isSubmitting && styles.disabled]}
            onPress={onUp}
            disabled={isSubmitting}
            accessibilityRole="button"
            accessibilityLabel={`Report offline payment of ${amount} to ${creditor}`}
          >
            {isSubmitting ? (
              <ActivityIndicator color={themeColors.onPrimary} />
            ) : (
              <>
                <View style={styles.circle}>
                  <Ionicons name="checkmark" size={22} color={themeColors.primary} />
                </View>
                <Text style={styles.upText}>{actionLabel}</Text>
              </>
            )}
          </TouchableOpacity>
        ) : (
          <Text style={styles.borrowerOnly}>
            {type === "owe" ? "Only the borrower can report a payment." : "The borrower reports payments; you can confirm them here."}
          </Text>
        )}
      </View>
      {pendingText ? <Text style={styles.pending}>{pendingText}</Text> : null}
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  card: {
    backgroundColor: themeColors.surface,
    borderRadius: 14,
    padding: 14,
    marginVertical: 10,
  },

  header: {
    flexDirection: "row",
    alignItems: 'center',
    justifyContent: 'flex-start',
    marginBottom: 12,
    marginLeft: 12,
    width: '95%',
  },

  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    marginRight: 12,
  },

  textLine: {
    color: themeColors.muted,
    fontSize: 16,
    fontWeight: "600",
  },

  amount: {
    fontSize: 24,
    fontWeight: "700",
    marginTop: 4,
  },

  actions: {
    flexDirection: "row",
    justifyContent: "center",
  },

  up: {
    flexDirection: "row",
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: themeColors.primary,
    paddingVertical: 12,
    borderRadius: 12,
    width: '95%'
  },

  upText: {
    color: themeColors.onPrimary,
    fontWeight: "600",
    textAlign: "center",
    fontSize: 18
  },

  disabled: {
    opacity: 0.6,
  },

  borrowerOnly: {
    color: themeColors.muted,
    fontSize: 13,
    textAlign: "center",
    paddingVertical: 8,
  },

  pending: {
    color: themeColors.muted,
    fontSize: 12,
    textAlign: "center",
    marginTop: 6,
  },

  circle: {
    width: 26,
    height: 26,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: themeColors.background,
    marginRight: 8,
    backgroundColor: themeColors.background,
  },
});
