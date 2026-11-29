import type { ThemeColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/themeContext";
import React from 'react';
import { TextInput, StyleSheet, View, Text } from 'react-native';

interface Props {
  value: string;
  onChange: (text: string) => void;
}

const GroupNameInput: React.FC<Props> = ({ value, onChange }) => {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.container}>
      <Text style={styles.label}>GROUP NAME</Text>
      <TextInput
        style={styles.input}
        placeholder="e.g. Summer Road Trip"
        value={value}
        onChangeText={onChange}
      />
    </View>
  );
};

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  container: {
    width: '90%',
  },
  label: {
    color: themeColors.muted,
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 16,
  },
  input: {
    borderWidth: 1,
    borderColor: themeColors.muted,
    borderRadius: 8,
    padding: 16,
    fontSize: 18,
    color: themeColors.muted,
  },
});

export default GroupNameInput;
