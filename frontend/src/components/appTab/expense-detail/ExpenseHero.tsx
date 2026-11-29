import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatCents } from '@/services/money';

export default function ExpenseHero({
  title, payer, dateStr, amountCents, category,
}: { title: string; payer: string; dateStr: string; amountCents: number; category: string }) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.card}>
      <View style={styles.iconWrap}>
        <Ionicons name="cart" size={28} color={themeColors.primary} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.sub}>
        Paid by <Text style={{ color: themeColors.text }}>{payer}</Text>  ·  {dateStr} · {category}
      </Text>
      <Text style={styles.amount}>${formatCents(amountCents)}</Text>
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  card: {
    backgroundColor: themeColors.surface, borderRadius: 16,
    padding: 16, borderWidth: 1, borderColor: themeColors.border, alignItems: 'center',
    marginBottom: 14,
  },
  iconWrap: {
    width: 48, height: 48, borderRadius: 24, backgroundColor: themeColors.background,
    alignItems: 'center', justifyContent: 'center', marginBottom: 8,
  },
  title: { color: themeColors.text, fontSize: 20, fontWeight: '700', marginTop: 2 },
  sub: { color: themeColors.muted, marginTop: 6 },
  amount: { color: themeColors.primary, fontSize: 28, fontWeight: '800', marginTop: 8 },
});
