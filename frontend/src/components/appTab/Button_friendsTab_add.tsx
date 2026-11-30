import type { ReactNode } from "react";
import { Text } from "react-native";
import AccessiblePressable from "@/components/common/AccessiblePressable";
import { useTheme } from "@/theme/themeContext";

type ButtonType = "Add" | "Sent" | "Friends" | "Unsend";

export default function ActionButton({ type, onPress, symbol, title, disabled }: {
  type: ButtonType; onPress: () => void; symbol?: ReactNode; title?: string; disabled?: boolean;
}) {
  const { tokens } = useTheme();
  const label = title || type;
  const variant = type === "Add" ? "primary" : type === "Unsend" ? "danger" : "secondary";
  return <AccessiblePressable label={label} onPress={onPress} variant={variant} disabled={disabled}>
    {symbol}
    <Text style={{ color: disabled ? tokens.colors.muted : variant === "primary" ? tokens.colors.onPrimary : variant === "danger" ? tokens.colors.danger : tokens.colors.text, fontWeight: "600", flexShrink: 1 }}>{label}</Text>
  </AccessiblePressable>;
}
