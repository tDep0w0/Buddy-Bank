import { Alert, StyleSheet, View, Text, TouchableOpacity } from "react-native";
import { Ionicons } from '@expo/vector-icons';
import React, { useState, useRef } from 'react';
import EditNDeleteModal from '@/components/appTab/EditNDeleteModal';
import { useTheme } from '@/theme/themeContext';
import { moneyDisplay, useStackedRows } from '@/components/common/FinancialAmount';
import { parseStoredMoneyToCents } from '@/services/money';

export type ExpenseInfo = {
  name: string;
  amount: string;
  time: string;
  payer: string;
  category: string;
};

type Props = {
  expenseInfo: ExpenseInfo;
  onPress?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
};

export default function ExpensesRow({ expenseInfo, onPress, onEdit, onDelete }: Props) {
  const { tokens: { colors: c, font } } = useTheme();
  const amount = moneyDisplay(parseStoredMoneyToCents(expenseInfo.amount));
  const stacked = useStackedRows(amount);
  const icons = { transport: 'car-outline', food: 'restaurant-outline', fd: 'restaurant-outline', shopping: 'bag-outline', entertainment: 'ticket-outline' } as const;
  const icon = icons[expenseInfo.category as keyof typeof icons] ?? 'receipt-outline';
  const [modalVisible, setModalVisible] = useState(false);
  const [modalPosition, setModalPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const buttonRef = useRef<View>(null);

  const handleButtonPress = () => {
    buttonRef.current?.measureInWindow((x, y, width, height) => {
      setModalPosition({ x: x + width, y: y + height });
    });
    setModalVisible(true);
  };

  const handleEdit = () => {
    onEdit?.();
  };

  const handleDelete = () => {
    if (!onDelete) return;
    Alert.alert("Delete expense?", "This reverses the expense from group balances and cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: onDelete },
    ]);
  };

  return (
    <View style={[styles.container, { backgroundColor: c.surface }]}>
      <TouchableOpacity style={styles.leftArea} activeOpacity={0.75} onPress={onPress} accessibilityRole="button"
        accessibilityLabel={`${expenseInfo.name}. ${amount}. Paid by ${expenseInfo.payer}. ${expenseInfo.time}`}>
        <View style={[styles.circle, { backgroundColor: c.secondary }]}><Ionicons name={icon} size={20} color={c.primary} /></View>
        <View style={styles.main}>
          <View style={[styles.heading, stacked && styles.stack]}>
            <Text numberOfLines={2} style={[styles.name, { color: c.text, fontSize: font.title }]}>{expenseInfo.name}</Text>
            <Text style={[styles.money, stacked && styles.moneyStacked, { color: c.text, fontSize: font.title }]}>{amount}</Text>
          </View>
          <Text numberOfLines={2} style={{ color: c.muted, fontSize: font.secondary }}>Paid by {expenseInfo.payer}</Text>
          <Text style={{ color: c.muted, fontSize: font.caption }}>{expenseInfo.time}</Text>
        </View>
      </TouchableOpacity>

      {onEdit && onDelete ? <TouchableOpacity style={styles.menu} accessibilityRole="button" accessibilityLabel="Expense actions" onPress={handleButtonPress} ref={buttonRef}>
        <Ionicons name="ellipsis-vertical" size={20} color={c.muted} />
      </TouchableOpacity> : null}

      <EditNDeleteModal
        isVisible={modalVisible && !!onEdit && !!onDelete}
        onClose={() => setModalVisible(false)}
        onEdit={handleEdit}
        onDelete={handleDelete}
        position={modalPosition}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  leftArea: {
    flex: 1,
    flexDirection: 'row',
    minWidth: 0,
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 12,
    minHeight: 44,
  },
  circle: {
    width: 40,
    height: 40,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  main: { flex: 1, minWidth: 0, gap: 4 },
  heading: { flexDirection: 'row', gap: 8 },
  stack: { flexDirection: 'column', gap: 4 },
  name: { flexShrink: 1, flexGrow: 1, minWidth: 0, fontWeight: '600' },
  money: { fontWeight: '600', fontVariant: ['tabular-nums'], textAlign: 'right' },
  moneyStacked: { textAlign: 'left' },
  menu: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
