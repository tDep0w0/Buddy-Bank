import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React from 'react';
import { TextInput, StyleSheet, View, Text } from 'react-native';

interface Props {
  value: string;
  onChange: (text: string) => void;
  editable?: boolean;
}

const GroupNameInput: React.FC<Props> = ({ value, onChange, editable = true }) => {
  const styles = useThemedStyles(createStyles);
  const { tokens: { colors } } = useTheme();
  return (
    <View style={styles.container}>
      <Text style={styles.label}>Group name</Text>
      <TextInput
        style={styles.input}
        placeholder="e.g. Summer Road Trip"
        placeholderTextColor={colors.placeholder}
        accessibilityLabel="Group name"
        editable={editable}
        value={value}
        onChangeText={onChange}
      />
    </View>
  );
};

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  container: {
    width: '100%',
  },
  label: {
    color: themeColors.muted,
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: themeColors.border,
    backgroundColor: themeColors.input,
    borderRadius: 12,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 16,
    color: themeColors.text,
  },
});

export default GroupNameInput;
