import React from 'react';
import { View, Text, StyleSheet, TextInput } from 'react-native';
import { Colors } from '@/constants/colors';

type Props = {
  value: string;
  onAmountChange: (v: string) => void;
  editable?: boolean;
};

export const AmountHeader: React.FC<Props> = ({ value, onAmountChange, editable = true }) => {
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
          placeholderTextColor={Colors.textGray}
          style={styles.input}
        />

      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingTop: 14,
  },
  label: {
    color: Colors.textGray,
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
    fontSize: 56,
    fontWeight: '600',
    color: Colors.textGray,
  },
  input: {
    fontSize: 56,
    fontWeight: '800',
    minWidth: 140,
    color: 'white',
    textAlign: 'center',
  },
});
