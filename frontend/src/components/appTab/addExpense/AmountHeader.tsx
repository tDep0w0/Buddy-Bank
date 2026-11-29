import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React from 'react';
import { View, Text, StyleSheet, TextInput } from 'react-native';

type Props = {
  value: string;
  onAmountChange: (v: string) => void;
  editable?: boolean;
};

export const AmountHeader: React.FC<Props> = ({ value, onAmountChange, editable = true }) => {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.container}>
      <Text style={styles.label}>TOTAL BILL</Text>
      <View style={styles.row}>
        <Text style={styles.currency}>$</Text>
        <TextInput
          value={value}
          editable={editable}
          onChangeText={(t) => {
            const normalized = t.replace(',', '.');
            onAmountChange(normalized);
          }}
          keyboardType="decimal-pad"
          placeholder="0.00"
          placeholderTextColor={themeColors.placeholder}
          style={styles.input}
        />

      </View>
    </View>
  );
};

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingTop: 14,
  },
  label: {
    color: themeColors.muted,
    letterSpacing: 1.4,
    marginBottom: 4,
    fontSize: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  currency: {
    fontSize: 30,
    fontWeight: '600',
    color: themeColors.muted,
  },
  input: {
    fontSize: 30,
    fontWeight: '800',
    minWidth: 140,
    color: themeColors.text,
    textAlign: 'center',
  },
});
