import React from "react";
import { Pressable, StyleSheet, Text, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { useTheme } from "@/theme/themeContext";
import { pressableA11y } from "@/state/a11y";

export default function AccessiblePressable({
  label,
  onPress,
  children,
  variant = "primary",
  disabled,
  selected,
  hint,
  style,
  textStyle,
}: {
  label: string;
  onPress: () => void;
  children?: React.ReactNode;
  variant?: "primary" | "secondary" | "danger";
  disabled?: boolean;
  selected?: boolean;
  hint?: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}) {
  const { tokens } = useTheme();
  const a11y = pressableA11y(label);
  const color = variant === "danger"
    ? tokens.colors.danger
    : variant === "secondary"
      ? tokens.colors.muted
      : tokens.colors.primary;
  return (
    <Pressable
      accessible={a11y.accessible}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!disabled, selected: !!selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pressable,
        { minHeight: tokens.minHit, borderColor: color },
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      {children ?? <Text style={[{ color, fontWeight: "700" }, textStyle]}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressable: { alignItems: "center", justifyContent: "center", paddingHorizontal: 12, borderRadius: 10, borderWidth: 1 },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
});
