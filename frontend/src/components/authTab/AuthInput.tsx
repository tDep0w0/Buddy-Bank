import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React, { useRef, useState } from 'react';
import { View, TextInput, StyleSheet, TextInputProps, Text, Pressable, type NativeSyntheticEvent, type TextInputSelectionChangeEventData } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

interface AuthInputProps extends TextInputProps {
  name: string;
  placeholder: string;
  secureTextEntry?: boolean;
}

export function PasswordInput(props: Omit<AuthInputProps, 'secureTextEntry'>) {
  return <AuthInput {...props} secureTextEntry />;
}

const AuthInput: React.FC<AuthInputProps> = ({ name, placeholder, secureTextEntry, onSelectionChange, ...rest }) => {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [visible, setVisible] = useState(false);
  const input = useRef<TextInput>(null);
  const selection = useRef({ start: 0, end: 0 });
  const trackSelection = (event: NativeSyntheticEvent<TextInputSelectionChangeEventData>) => {
    selection.current = event.nativeEvent.selection;
    onSelectionChange?.(event);
  };
  const toggle = () => {
    const cursor = selection.current;
    setVisible((value) => !value);
    requestAnimationFrame(() => {
      if (input.current?.isFocused()) input.current.setSelection(cursor.start, cursor.end);
    });
  };
  return (
    <View>
      <Text style={styles.name}>{name}</Text>
      <View style={styles.row}>
        <TextInput
          ref={input}
          style={styles.input}
          accessibilityLabel={name}
          placeholder={placeholder}
          placeholderTextColor={themeColors.placeholder}
          secureTextEntry={secureTextEntry && !visible}
          {...rest}
          onSelectionChange={secureTextEntry ? trackSelection : onSelectionChange}
        />
        {secureTextEntry && <Pressable style={styles.eye} accessibilityRole="button" accessibilityLabel={visible ? `Hide ${name.toLowerCase()}` : `Show ${name.toLowerCase()}`} onPress={toggle}>
          <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={22} color={themeColors.muted} />
        </Pressable>}
      </View>
    </View>
  );
};

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 16, backgroundColor: themeColors.input, borderRadius: 12 },
  eye: { width: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center', marginRight: 4 },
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
