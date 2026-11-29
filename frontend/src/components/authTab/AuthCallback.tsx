import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useAuthCallback } from "@/services/useAuthCallback";
import { ensureUserProfile } from "@/services/user";
import { callbackIsCurrent } from "@/services/auth";

export default function AuthCallback({ flow }: { flow: "oauth" | "confirm" }) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { session, failure } = useAuthCallback(flow);
  const [sessionChanged, setSessionChanged] = useState(false);
  useEffect(() => {
    if (!session) return;
    let active = true;
    void (async () => {
      if (!await callbackIsCurrent(session)) { if (active) setSessionChanged(true); return; }
      if (!active) return;
      await ensureUserProfile(session.actor).catch(() => {});
      if (await callbackIsCurrent(session)) { if (active) router.replace("/appTab/groupTab"); }
      else if (active) setSessionChanged(true);
    })().catch(() => { if (active) setSessionChanged(true); });
    return () => { active = false; };
  }, [session]);
  return <View style={styles.container}>
    {failure || sessionChanged ? <>
      <Text style={styles.text} accessibilityRole="alert">{failure ?? "The sign-in session changed. Please sign in again."}</Text>
      <Pressable onPress={() => router.replace("/authTab/login")}><Text style={styles.link}>Back to sign in</Text></Pressable>
    </> : <><ActivityIndicator color={themeColors.primary} /><Text style={styles.text}>Finishing sign-in…</Text></>}
  </View>;
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: themeColors.background, padding: 24, gap: 16 },
  text: { color: themeColors.text, textAlign: "center" }, link: { color: themeColors.primary, padding: 12 },
});
