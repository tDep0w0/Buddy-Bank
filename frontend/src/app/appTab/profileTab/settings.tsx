import Constants from "expo-constants";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import Card from "@/components/common/Card";
import Screen from "@/components/common/Screen";
import { signOut } from "@/services/auth";
import { useTheme } from "@/theme/themeContext";

function Row({ icon, label, value, onPress, danger, disabled }: { icon: keyof typeof Ionicons.glyphMap; label: string; value?: string; onPress?: () => void; danger?: boolean; disabled?: boolean }) {
  const { tokens: { colors: c, font, minHit } } = useTheme();
  const children = <><Ionicons name={icon} color={danger ? c.danger : c.primary} size={22} /><View style={{ flex: 1, minWidth: 0 }}><Text style={{ color: danger ? c.danger : c.text, fontSize: font.body }}>{label}</Text>{value && <Text style={{ color: c.muted, fontSize: font.secondary }}>{value}</Text>}</View>{onPress && !danger ? <Ionicons name="chevron-forward" color={c.muted} size={16} /> : null}</>;
  const style = { flexDirection: "row" as const, alignItems: "center" as const, gap: 12, minHeight: minHit, paddingVertical: 8, paddingHorizontal: 4 };
  return onPress ? <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [style, pressed && { backgroundColor: c.selected }]}>{children}</Pressable> : <View style={style}>{children}</View>;
}

export default function Settings() {
  const { mode, tokens: { colors: c, spacing, font } } = useTheme();
  const [signingOut, setSigningOut] = useState(false);
  const logout = () => Alert.alert("Log out?", "You will need to sign in again on this device.", [
    { text: "Cancel", style: "cancel" },
    { text: "Log out", style: "destructive", onPress: async () => {
      setSigningOut(true);
      try { await signOut(); router.replace("/authTab/login"); }
      catch { Alert.alert("Could not log out", "Check your connection and try again."); }
      finally { setSigningOut(false); }
    } },
  ]);
  const title = (label: string) => <Text accessibilityRole="header" style={{ color: c.muted, fontSize: font.secondary, marginBottom: spacing.xs }}>{label}</Text>;
  return <Screen edges={["left", "right", "bottom"]}><ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}>
    <View>{title("Preferences")}<Card><Row icon="contrast-outline" label="Appearance" value={{ system: "System", light: "Light", dark: "Dark" }[mode]} onPress={() => router.push("/appTab/profileTab/appearance")} /></Card></View>
    <View>{title("Security")}<Card><Row icon="lock-closed-outline" label="Change password" onPress={() => router.push("/appTab/profileTab/changePassword")} /></Card></View>
    <View>{title("About")}<Card><Row icon="information-circle-outline" label="Buddy-Bank" value={Constants.expoConfig?.version ? `Version ${Constants.expoConfig.version}` : "Expense sharing and group balances"} /></Card></View>
    <View>{title("Session")}<Card><Row icon="log-out-outline" label={signingOut ? "Logging out…" : "Log out"} danger disabled={signingOut} onPress={logout} /></Card></View>
  </ScrollView></Screen>;
}
