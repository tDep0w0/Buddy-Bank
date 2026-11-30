import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React from 'react';
import { View, TextInput, StyleSheet, Text } from 'react-native';

interface ProfileInfoProps {
  title: string;
  value: string;
  symbol: React.ReactNode;
  editable?: boolean;
  onChangeText?: (text: string) => void;
}

const ProfileInfoTF: React.FC<ProfileInfoProps> = ({
  title,
  value,
  symbol,
  editable = false,
  onChangeText,
}) => {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={{ width: '90%', marginBottom: 16 }}>
      <Text style={styles.key}>{title}</Text>

      <View style={styles.inputContainer}>
        {symbol}
        {editable ? (
          <TextInput
            accessibilityLabel={title}
            value={value}
            onChangeText={onChangeText}
            style={styles.textInput}
            placeholderTextColor={themeColors.placeholder}
          />
        ) : (
          <Text style={styles.text}>{value}</Text>
        )}
      </View>
    </View>
  );
};

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  key: {
    color: themeColors.muted,
    fontWeight: '400',
    marginBottom: 8,
    paddingLeft: 8,
    fontSize: 16,
  },
  inputContainer: {
    width: "100%",
    backgroundColor: themeColors.surface,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  text: {
    flexShrink: 1,
    color: themeColors.text,
    fontSize: 16,
    fontWeight: "500",
  },
  textInput: {
    color: themeColors.text,
    fontSize: 16,
    fontWeight: "500",
    flex: 1,
  },
});

export default ProfileInfoTF;
