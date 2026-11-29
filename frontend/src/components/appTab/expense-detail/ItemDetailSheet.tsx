import type { ThemeColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/themeContext";
import React from 'react';
import { Modal, View, Text, StyleSheet, Image } from 'react-native';
import type { DetailItem } from './ItemCard';
import { formatCents } from '@/services/money';

export default function ItemDetailSheet({
  visible, item, onClose,
}: { visible: boolean; item?: DetailItem; onClose: () => void }) {
  const styles = useThemedStyles(createStyles);
  if (!item) return null;


  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay} onTouchEnd={onClose}>
        <View style={styles.sheet} onTouchEnd={(e) => e.stopPropagation()}>
          <View style={styles.grabber} />
          <Text style={styles.name}>{item.name}</Text>
          <Text style={styles.amount}>${formatCents(item.priceCents)}</Text>
          <Text style={styles.sharedPill}>SHARED</Text>

          <View style={{ height: 12 }} />
          {item.allocations.map((allocation) => (
            <View key={allocation.userId} style={styles.row}>
              <Image source={require('../../../../assets/images/default_ava.jpg')} style={styles.ava} />
              <Text style={styles.person}>{allocation.name}</Text>
              <Text style={styles.right}>${formatCents(allocation.amountCents)}</Text>
            </View>
          ))}
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: themeColors.overlay, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: themeColors.secondary, borderTopLeftRadius: 20, borderTopRightRadius: 20,
    paddingHorizontal: 16, paddingTop: 8, paddingBottom: 22,
    borderTopWidth: 1, borderColor: themeColors.border,
  },
  grabber: { alignSelf: 'center', width: 48, height: 4, borderRadius: 2, backgroundColor: themeColors.secondary, marginBottom: 10 },
  name: { color: themeColors.text, fontWeight: '700', fontSize: 18, textAlign: 'center' },
  amount: { color: themeColors.primary, fontWeight: '800', fontSize: 24, textAlign: 'center', marginTop: 6 },
  sharedPill: {
    alignSelf: 'center', marginTop: 6, paddingVertical: 2, paddingHorizontal: 10, borderRadius: 8,
    backgroundColor: themeColors.secondary, color: themeColors.positive, fontWeight: '700', fontSize: 12,
  },
  row: {
    backgroundColor: themeColors.background, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 12,
    borderWidth: 1, borderColor: themeColors.border, flexDirection: 'row', alignItems: 'center',
    marginBottom: 10,
  },
  ava: { width: 24, height: 24, borderRadius: 12, marginRight: 10 },
  person: { color: themeColors.text, fontWeight: '600', flex: 1 },
  right: { color: themeColors.text, fontWeight: '700' },
});
