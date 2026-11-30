import { Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Screen from "@/components/common/Screen";
import { useTheme } from "@/theme/themeContext";
import { tokensFor } from "@/theme/tokens";
import type { ColorScheme, ThemeMode } from "@/theme/theme";

function Preview({ scheme }: { scheme: ColorScheme }) {
  const { colors: c } = tokensFor(scheme);
  return <View style={{ flex: 1, gap: 6, borderRadius: 8, borderWidth: 1, borderColor: c.border, padding: 8, backgroundColor: c.background }}>
    <View style={{ height: 4, width: "42%", borderRadius: 3, backgroundColor: c.muted }} />
    <View style={{ backgroundColor: c.surface, borderRadius: 5, padding: 6, gap: 4 }}>
      <View style={{ height: 4, width: "66%", backgroundColor: c.primary, borderRadius: 2 }} />
      <View style={{ height: 3, width: "84%", backgroundColor: c.divider, borderRadius: 2 }} />
    </View>
  </View>;
}

const options: { id: ThemeMode; label: string; preview: ColorScheme[] }[] = [
  { id: "system", label: "System", preview: ["light", "dark"] },
  { id: "light", label: "Light", preview: ["light"] },
  { id: "dark", label: "Dark", preview: ["dark"] },
];

export default function Appearance() {
  const { mode, setMode, tokens: { colors: c, spacing, font } } = useTheme();
  return <Screen edges={["left", "right", "bottom"]}><ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}>
    <Text style={{ color: c.muted, fontSize: font.body }}>System follows the appearance of this device.</Text>
    {options.map(({ id, label, preview }) => <Pressable key={id} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: mode === id }} onPress={() => setMode(id)}
      style={{ padding: spacing.md, gap: spacing.sm, borderRadius: 12, borderWidth: 1, borderColor: mode === id ? c.primary : c.border, backgroundColor: mode === id ? c.selected : c.surface }}>
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ flexDirection: "row", gap: spacing.sm }}>{preview.map((scheme) => <Preview key={scheme} scheme={scheme} />)}</View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}><Text style={{ color: c.text, fontSize: font.title }}>{label}</Text><Ionicons name={mode === id ? "checkmark-circle" : "ellipse-outline"} size={22} color={mode === id ? c.primary : c.muted} /></View>
    </Pressable>)}
  </ScrollView></Screen>;
}
