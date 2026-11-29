import type { ThemeColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/themeContext";
import React from 'react';
import { View, Text, StyleSheet, Image, ScrollView } from 'react-native';
import { formatCents } from '@/services/money';

export type SplitChip = { id: string; name: string; amountCents: number; isMe?: boolean };

export default function SplitChips({ chips }: { chips: SplitChip[] }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingRight: 8 }}>
        {chips.map((c) => (
          <View key={c.id} style={[styles.chip, c.isMe && styles.meChip]}>
            <View style={styles.left}>
              {/* Default Avatar */}
              <Image source={require('../../../../assets/images/default_ava.jpg')} style={styles.ava} />
              <Text style={[styles.name, c.isMe && styles.meName]} numberOfLines={1}>
                {c.isMe ? 'ME' : c.name}
              </Text>
            </View>
            <Text style={styles.amount}>${formatCents(c.amountCents)}</Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  chip: {
    backgroundColor: themeColors.surface,
    borderRadius: 14,
    marginRight: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1, borderColor: themeColors.border,
    flexDirection: 'row', alignItems: 'center',
  },
  meChip: {
    backgroundColor: themeColors.selected
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: 120
  },
  ava: {
    width: 22,
    height: 22,
    borderRadius: 11,
    marginRight: 8
  },
  name: {
    color: themeColors.text,
    fontWeight: '600'
  },
  meName: {
    color: themeColors.positive
  },
  amount: {
    color: themeColors.text,
    fontWeight: '700',
    marginLeft: 12
  },
});
