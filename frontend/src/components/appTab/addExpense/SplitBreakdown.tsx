import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React from 'react';
import { View, Text, StyleSheet, TextInput, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Avatar } from '../common/Avatar';

export type Participant = {
  id: string;
  name: string;
  avatar?: string;
  included: boolean;
  amountText: string;
};

type SplitRowProps = {
  item: Participant;
  onToggle: (id: string) => void;
  onChangeAmount: (id: string, amount: string) => void;
  editableAmount: boolean;
  selectionEnabled: boolean;
};

const SplitRow: React.FC<SplitRowProps> = ({ item, onToggle, onChangeAmount, editableAmount, selectionEnabled }) => {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const rowBg = themeColors.surface;
  const rowBorder = themeColors.border;
  const pillBg = themeColors.secondary;


  return (
    <View style={[styles.row, { backgroundColor: rowBg, borderColor: rowBorder }]}>
      <Pressable disabled={!selectionEnabled} onPress={() => onToggle(item.id)} style={styles.radioWrap}>
        <Ionicons
          name={item.included ? 'radio-button-on' : 'radio-button-off'}
          size={24}
          color={item.included ? themeColors.primary : themeColors.muted}
        />
      </Pressable>

      <Avatar name={item.name} uri={item.avatar} />

      <View style={{ flex: 1 }}>
        <Text style={styles.name}>{item.name}</Text>
      </View>

      <View style={[styles.amountBox, { backgroundColor: pillBg, borderColor: rowBorder }]}>
        <Text style={styles.currency}>$</Text>
        <TextInput
          value={item.amountText}
          placeholder='0.00'
          onChangeText={(t) => {
            const normalized = t.replace(',', '.');
            onChangeAmount(item.id, normalized);
          }}
          onBlur={() => onChangeAmount(item.id, item.amountText.trim())}
          keyboardType="decimal-pad"
          editable={editableAmount && item.included}
          style={styles.amountInput}
        />
      </View>
    </View>
  );
};

type Props = {
  participants: Participant[];
  onToggle: (id: string) => void;
  onChangeAmount: (id: string, amount: string) => void;
  editableAmount?: boolean;
  selectionEnabled?: boolean;
};

export const SplitBreakdown: React.FC<Props> = ({ participants, onToggle, onChangeAmount, editableAmount = true, selectionEnabled = true }) => {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={{ gap: 12 }}>
      <Text style={styles.title}>Split Breakdown</Text>
      {participants.map((p) => (
        <SplitRow key={p.id} item={p} onToggle={onToggle} onChangeAmount={onChangeAmount} editableAmount={editableAmount} selectionEnabled={selectionEnabled} />
      ))}
    </View>
  );
};

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  title: {
    color: themeColors.text,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  radioWrap: {
    padding: 4
  },
  name: {
    color: themeColors.text,
    fontSize: 16,
    fontWeight: '600'
  },
  amountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  currency: {
    color: themeColors.muted,
    marginRight: 6,
    fontWeight: '700',
  },
  amountInput: {
    minWidth: 70,
    color: themeColors.text,
    fontWeight: '700',
    textAlign: 'right',
  },
});
