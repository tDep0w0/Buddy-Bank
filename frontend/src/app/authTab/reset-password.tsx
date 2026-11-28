import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { supabase } from "../../services/supabase";
import { changePassword } from "../../services/user";
import { Colors } from "../../constants/colors";

export default function ResetPasswordScreen() {
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let alive = true;
    const acceptLink = async (url: string) => {
      try {
        const parsed = Linking.parse(url);
        const fragment = new URLSearchParams(url.split("#")[1] ?? "");
        const code = String(parsed.queryParams?.code ?? "");
        const tokenHash = String(parsed.queryParams?.token_hash ?? "");
        const accessToken = String(parsed.queryParams?.access_token ?? fragment.get("access_token") ?? "");
        const refreshToken = String(parsed.queryParams?.refresh_token ?? fragment.get("refresh_token") ?? "");
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
        } else if (tokenHash) {
          const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "recovery" });
          if (error) throw error;
        } else if (accessToken && refreshToken) {
          const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
          if (error) throw error;
        }
        const { data, error } = await supabase.auth.getSession();
        if (error || !data.session) throw error ?? new Error("This reset link is invalid or expired. Request a new one.");
      } catch (error) {
        Alert.alert("Reset link unavailable", error instanceof Error ? error.message : "Request a new password reset link.");
      } finally { if (alive) setReady(true); }
    };
    Linking.getInitialURL().then((url) => { if (url) return acceptLink(url); return acceptLink("frontend://authTab/reset-password"); });
    const subscription = Linking.addEventListener("url", ({ url }) => { void acceptLink(url); });
    return () => { alive = false; subscription.remove(); };
  }, []);
  const save = async () => {
    if (saving) return;
    if (password.length < 8) { Alert.alert("Invalid password", "Use at least 8 characters."); return; }
    if (password !== confirm) { Alert.alert("Passwords do not match", "Enter the same password twice."); return; }
    setSaving(true);
    try { await changePassword(password); await supabase.auth.signOut({ scope: "global" }); Alert.alert("Password updated", "Log in with your new password."); router.replace("/authTab/login"); }
    catch (error) { Alert.alert("Could not update password", error instanceof Error ? error.message : "Please request a new reset link."); }
    finally { setSaving(false); }
  };
  if (!ready) return <View style={styles.container}><ActivityIndicator color={Colors.primary} /></View>;
  return <View style={styles.container}><Text style={styles.title}>Choose a new password</Text>
    <TextInput style={styles.input} placeholder="New password (8+ characters)" placeholderTextColor="#aaa" secureTextEntry value={password} onChangeText={setPassword} />
    <TextInput style={styles.input} placeholder="Confirm password" placeholderTextColor="#aaa" secureTextEntry value={confirm} onChangeText={setConfirm} />
    <TouchableOpacity style={styles.button} disabled={saving} onPress={save}><Text style={styles.buttonText}>{saving ? "Saving..." : "Update password"}</Text></TouchableOpacity>
  </View>;
}
const styles = StyleSheet.create({ container: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: Colors.background }, title: { color: "white", textAlign: "center", fontSize: 22, fontWeight: "700", marginBottom: 24 }, input: { backgroundColor: Colors.surface, color: "white", padding: 16, borderRadius: 10, marginBottom: 14 }, button: { backgroundColor: Colors.primary, padding: 16, borderRadius: 10, alignItems: "center" }, buttonText: { color: Colors.background, fontWeight: "700" } });
