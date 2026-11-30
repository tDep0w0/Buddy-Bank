import type { ThemeColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/themeContext";
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { formatCents } from '@/services/money';

type Props = { totalCents: number };

export default function TotalBillCard({ totalCents }: Props) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.card}>
      <Text style={styles.label}>TOTAL BILL</Text>
      <Text style={styles.amount}>${formatCents(totalCents)}</Text>
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  card: {
    backgroundColor: themeColors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1, borderColor: themeColors.border,
  },
  label: { color: themeColors.muted, fontSize: 12, marginBottom: 6 },
  amount: { color: themeColors.text, fontSize: 28, fontWeight: '700' },
});
