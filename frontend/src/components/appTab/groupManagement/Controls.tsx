import { Alert, Pressable, StyleSheet, Text } from "react-native";
import { Colors } from "@/constants/colors";

export function Action({ label, onPress, disabled = false, danger = false }: {
  label: string; onPress: () => void; disabled?: boolean; danger?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={styles.button}>
    <Text style={[styles.label, danger && { color: Colors.red }, disabled && { opacity: 0.5 }]}>{label}</Text>
  </Pressable>;
}

export function confirmAction(title: string, details: string, action: string, run: () => void) {
  Alert.alert(title, details, [{ text: "Cancel", style: "cancel" }, { text: action, style: "destructive", onPress: run }]);
}

export const groupStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: 16, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  card: { backgroundColor: Colors.surface, borderRadius: 12, padding: 12, gap: 8 },
  title: { color: "white", fontWeight: "700", fontSize: 17 },
  text: { color: Colors.textGray },
  alert: { color: "#ff9f9f" },
  success: { color: Colors.primary },
  avatar: { height: 40, width: 40, borderRadius: 20 },
  input: { backgroundColor: Colors.surface, color: "white", padding: 12, borderRadius: 10 },
});

const styles = StyleSheet.create({ button: { paddingVertical: 10, paddingRight: 12 }, label: { color: Colors.primary, fontWeight: "700" } });
