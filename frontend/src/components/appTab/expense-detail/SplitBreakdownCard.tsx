import type { ThemeColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/themeContext";
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { formatCents } from '@/services/money';

export type SplitRow = { id: string; name: string; amountCents: number; isPayer?: boolean };

export default function SplitBreakdownCard({ rows }: { rows: SplitRow[] }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Split Breakdown</Text>

      {rows.map((r, idx) => (
        <View key={r.id} style={[styles.row, idx !== rows.length - 1 && { marginBottom: 10 }]}>
          <View style={styles.ava}><Text style={styles.avatarText}>{r.name.slice(0, 1).toUpperCase()}</Text></View>
          <Text style={styles.name}>{r.name}</Text>

          {r.isPayer && <Text style={styles.paidPill}>PAYER</Text>}

          <Text style={styles.amount}>${formatCents(r.amountCents)}</Text>
        </View>
      ))}
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  card: {
    backgroundColor: themeColors.surface, borderRadius: 16, padding: 14,
    borderWidth: 1, borderColor: themeColors.border,
  },
  title: { color: themeColors.text, fontWeight: '700', marginBottom: 8 },
  row: {
    backgroundColor: themeColors.background, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 12,
    borderWidth: 1, borderColor: themeColors.border, flexDirection: 'row', alignItems: 'center',
  },
  ava: { width: 24, height: 24, borderRadius: 12, marginRight: 10, backgroundColor: themeColors.selected, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: themeColors.text, fontSize: 11, fontWeight: '700' },
  name: { color: themeColors.text, fontWeight: '600', flex: 1 },
  paidPill: {
    backgroundColor: themeColors.secondary, color: themeColors.positive, fontWeight: '700', fontSize: 12,
    paddingVertical: 2, paddingHorizontal: 8, borderRadius: 8, marginRight: 8,
  },
  amount: { color: themeColors.text, fontWeight: '700' },
});
