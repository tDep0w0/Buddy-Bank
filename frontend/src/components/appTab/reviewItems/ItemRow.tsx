import type { ThemeColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/themeContext";
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native';
import type { Item } from '@/types/reviewItem';
import { formatCents } from '@/services/money';
import { useStackedRows } from '@/components/common/FinancialAmount';

type Props = {
  item: Item;
  onEdit: () => void;
};

export default function ItemRow({ item, onEdit }: Props) {
  const styles = useThemedStyles(createStyles);
  const price = `$${formatCents(item.priceCents)}`;
  const stacked = useStackedRows(price);
  const sharedAvas = item.sharedWith.slice(0, 3).map((id) => (
    <Image
      key={id}
      source={require('../../../../assets/images/default_ava.jpg')}
      style={styles.ava}
    />
  ));
  const moreCount = Math.max(0, item.sharedWith.length - 3);

  return (
    <TouchableOpacity
      onPress={onEdit}
      style={[styles.row, stacked && styles.stacked]}
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${price}, ${item.sharedWith.length} participants`}
      activeOpacity={0.8}
    >
      <View style={stacked ? undefined : styles.main}>
        <Text style={styles.name} numberOfLines={2}>{item.name}</Text>
        <View style={styles.sharedWrap}>
          {sharedAvas}
          {moreCount > 0 && <Text style={styles.more}>+{moreCount}</Text>}
        </View>
      </View>

      <Text style={styles.price}>{price}</Text>
    </TouchableOpacity>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  row: {
    backgroundColor: themeColors.surface,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row', alignItems: 'center',
    borderWidth: 1, borderColor: themeColors.border,
    marginBottom: 10,
    minHeight: 44,
    gap: 8,
  },
  stacked: { flexDirection: 'column', alignItems: 'flex-start' },
  main: { flex: 1, minWidth: 0 },
  name: { color: themeColors.text, fontSize: 16, fontWeight: '600' },
  sharedWrap: { flexDirection: 'row', marginTop: 6, alignItems: 'center' },
  ava: { width: 18, height: 18, borderRadius: 9, marginRight: 6 },
  more: { color: themeColors.muted, fontSize: 12 },
  price: { color: themeColors.text, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
