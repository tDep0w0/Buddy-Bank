import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import { Alert, Pressable, StyleSheet, Text } from "react-native";

export function Action({ label, onPress, disabled = false, danger = false }: {
  label: string; onPress: () => void; disabled?: boolean; danger?: boolean;
}) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={styles.button}>
    <Text style={[styles.label, danger && { color: themeColors.danger }, disabled && { opacity: 0.5 }]}>{label}</Text>
  </Pressable>;
}

export function confirmAction(title: string, details: string, action: string, run: () => void) {
  Alert.alert(title, details, [{ text: "Cancel", style: "cancel" }, { text: action, style: "destructive", onPress: run }]);
}

export const createGroupStyles = (themeColors: ThemeColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: themeColors.background },
  content: { padding: 16, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  card: { backgroundColor: themeColors.surface, borderRadius: 12, padding: 12, gap: 8 },
  title: { color: themeColors.text, fontWeight: "700", fontSize: 17 },
  text: { color: themeColors.muted },
  alert: { color: themeColors.danger },
  success: { color: themeColors.primary },
  avatar: { height: 40, width: 40, borderRadius: 20 },
  input: { backgroundColor: themeColors.surface, color: themeColors.text, padding: 12, borderRadius: 10 },
});

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({ button: { paddingVertical: 10, paddingRight: 12 }, label: { color: themeColors.primary, fontWeight: "700" } });
