import React, { useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { supabase } from "../../services/supabase";
import { useAuthCallback } from "@/services/useAuthCallback";
import { callbackIsCurrent, saveRecoveredPassword } from "@/services/auth";
import { useReviewActor } from "@/services/reviewStore";
import { Colors } from "../../constants/colors";

export default function ResetPasswordScreen() {
  const { session, failure } = useAuthCallback("recovery");
  const actor = session?.actor;
  const currentActor = useReviewActor();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (saving || !session || currentActor !== session.actor) return;
    if (password.length < 8) { Alert.alert("Invalid password", "Use at least 8 characters."); return; }
    if (password !== confirm) { Alert.alert("Passwords do not match", "Enter the same password twice."); return; }
    setSaving(true);
    try {
      await saveRecoveredPassword(session, password);
      if (!await callbackIsCurrent(session)) return;
      await supabase.auth.signOut({ scope: "local" });
      Alert.alert("Password updated", "Log in with your new password.");
      router.replace("/authTab/login");
    }
    catch (error) { Alert.alert("Could not update password", error instanceof Error ? error.message : "Please request a new reset link."); }
    finally { setSaving(false); }
  };
  if (failure || (actor && currentActor !== actor)) return <View style={styles.container}>
    <Text style={styles.title}>{failure ?? "The session changed. Request a new reset link."}</Text>
    <TouchableOpacity style={styles.button} onPress={() => router.replace("/authTab/forgot-password")}><Text style={styles.buttonText}>Request a new link</Text></TouchableOpacity>
  </View>;
  if (!actor) return <View style={styles.container}><ActivityIndicator color={Colors.primary} /></View>;
  return <View style={styles.container}><Text style={styles.title}>Choose a new password</Text>
    <TextInput style={styles.input} placeholder="New password (8+ characters)" placeholderTextColor="#aaa" secureTextEntry value={password} onChangeText={setPassword} />
    <TextInput style={styles.input} placeholder="Confirm password" placeholderTextColor="#aaa" secureTextEntry value={confirm} onChangeText={setConfirm} />
    <TouchableOpacity style={styles.button} disabled={saving} onPress={save}><Text style={styles.buttonText}>{saving ? "Saving..." : "Update password"}</Text></TouchableOpacity>
  </View>;
}
const styles = StyleSheet.create({ container: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: Colors.background }, title: { color: "white", textAlign: "center", fontSize: 22, fontWeight: "700", marginBottom: 24 }, input: { backgroundColor: Colors.surface, color: "white", padding: 16, borderRadius: 10, marginBottom: 14 }, button: { backgroundColor: Colors.primary, padding: 16, borderRadius: 10, alignItems: "center" }, buttonText: { color: Colors.background, fontWeight: "700" } });
