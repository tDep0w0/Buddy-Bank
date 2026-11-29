import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React, { useState } from 'react';
import { View, TextInput, StyleSheet, TextInputProps, Text } from 'react-native';
import AccessiblePressable from '@/components/common/AccessiblePressable';

interface AuthInputProps extends TextInputProps {
  name: string;
  placeholder: string;
  secureTextEntry?: boolean;
}

const AuthInput: React.FC<AuthInputProps> = ({ name, placeholder, secureTextEntry, ...rest }) => {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [visible, setVisible] = useState(false);
  return (
    <View>
      <Text style={styles.name}>{name}</Text>
      <View style={styles.row}>
        <TextInput
          style={styles.input}
          accessibilityLabel={name}
          placeholder={placeholder}
          placeholderTextColor={themeColors.placeholder}
          secureTextEntry={secureTextEntry && !visible}
          {...rest}
        />
        {secureTextEntry && <AccessiblePressable label={visible ? 'Hide' : 'Show'} hint={`${name} visibility`} variant="secondary" onPress={() => setVisible(!visible)} />}
      </View>
    </View>
  );
};

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 },
  name: {
    color: themeColors.text,
    fontWeight: '500',
    marginBottom: 8,
    fontSize: 16,
  },
  input: {
    backgroundColor: themeColors.input,
    color: themeColors.text,
    padding: 16,
    borderRadius: 8,
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    fontSize: 16,
  },
});

export default AuthInput;
