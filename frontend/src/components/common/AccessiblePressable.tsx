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
  icon,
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
  icon?: (color: string) => React.ReactNode;
}) {
  const { tokens } = useTheme();
  const a11y = pressableA11y(label);
  const c = tokens.colors;
  const color = disabled ? c.muted : variant === "danger" ? c.danger : selected ? c.text : variant === "primary" ? c.onPrimary : c.text;
  const fill = disabled ? c.disabled : selected ? c.selected : variant === "primary" ? c.primary : c.secondary;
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
        { minHeight: tokens.minHit, minWidth: tokens.minHit, backgroundColor: fill },
        pressed && styles.pressed,
        style,
      ]}
    >
      {children ?? <>{icon?.(color)}<Text style={[{ color, fontSize: tokens.font.body, fontWeight: "600", textAlign: "center", flexShrink: 1 }, textStyle]}>{label}</Text></>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressable: { alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  pressed: { opacity: 0.7 },
});
