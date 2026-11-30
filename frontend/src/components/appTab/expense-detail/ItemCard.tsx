import type { ThemeColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/themeContext";
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { formatCents } from '@/services/money';

export type DetailItem = {
  id: string;
  name: string;
  priceCents: number;
  sharedWith: string[];  // ids
  sharedTag?: 'SHARED';
  participantNames: string[];
  allocations: { userId: string; name: string; amountCents: number }[];
};

export default function ItemsCard({
  items, onPressItem,
  receiptPath,
  groupId,
}: {
  items: DetailItem[];
  onPressItem: (item: DetailItem) => void;
  receiptPath?: string | null;
  groupId?: string;
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <Text style={styles.title}>Items</Text>
        <Text style={styles.count}>{items.length} ITEMS</Text>
      </View>

      {items.map((it, idx) => (
        <TouchableOpacity
          key={it.id}
          style={[styles.row, idx !== items.length - 1 && { marginBottom: 10 }]}
          onPress={() => onPressItem(it)}
          activeOpacity={0.85}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.rowName}>{it.name}</Text>
            {it.sharedTag && <Text style={styles.sharedTag}>{it.sharedTag}</Text>}
          </View>

          <View style={styles.avas}>
            {it.participantNames.slice(0, 2).map((name) => <Text key={name} style={styles.participant}>{name}</Text>)}
          </View>

          <Text style={styles.price}>${formatCents(it.priceCents)}</Text>
          <Text style={styles.chev}>{'›'}</Text>
        </TouchableOpacity>
      ))}

      <TouchableOpacity
        onPress={() => {
          if (receiptPath) router.push({ pathname: '/otherTab/expense-detail/view-receipt', params: { receiptPath, groupId } });
        }}
        style={styles.viewReceipt}
      >
        <Text style={styles.receiptIcon}>🧾</Text>
        <Text style={styles.viewText}>{receiptPath ? 'View Original Receipt' : 'No receipt image'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  card: {
    backgroundColor: themeColors.surface, borderRadius: 16, padding: 14,
    borderWidth: 1, borderColor: themeColors.border, marginBottom: 14,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  title: { color: themeColors.text, fontWeight: '700' },
  count: { color: themeColors.muted, fontSize: 12 },
  row: {
    backgroundColor: themeColors.background, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 12,
    borderWidth: 1, borderColor: themeColors.border, flexDirection: 'row', alignItems: 'center',
  },
  rowName: { color: themeColors.text, fontSize: 16, fontWeight: '600' },
  sharedTag: {
    alignSelf: 'flex-start', marginTop: 6, paddingVertical: 2, paddingHorizontal: 8,
    borderRadius: 8, backgroundColor: themeColors.secondary, color: themeColors.positive, fontWeight: '700', fontSize: 12,
  },
  avas: { flexDirection: 'row', marginHorizontal: 10 },
  ava: { width: 18, height: 18, borderRadius: 9, marginRight: 4 },
  participant: { color: themeColors.muted, fontSize: 11, marginRight: 4 },
  price: { color: themeColors.text, fontWeight: '700' },
  chev: { color: themeColors.muted, fontSize: 26, marginLeft: 6, marginTop: -4 },
  viewReceipt: {
    marginTop: 12, alignSelf: 'flex-start',
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 10, paddingHorizontal: 12,
  },
  receiptIcon: { fontSize: 16, color: themeColors.text },
  viewText: { color: themeColors.positive, fontWeight: '700', marginLeft: 8 },
});
