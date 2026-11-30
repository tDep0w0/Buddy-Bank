import AuthScreen from "@/components/authTab/AuthScreen";
import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React, { useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity } from "react-native";
import { router } from "expo-router";
import AuthHeader from "../../components/authTab/AuthHeader";
import AuthInput from "../../components/authTab/AuthInput";
import AuthButton from "../../components/authTab/AuthButton";
import { requestPasswordReset } from "../../services/auth";

export default function ForgotPasswordScreen() {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const send = async () => {
    if (sending) return;
    setSending(true);
    try {
      await requestPasswordReset(email);
      Alert.alert("Check your email", "If an account uses this address, a password reset link has been sent.");
    } catch (error) {
      Alert.alert("Could not send reset link", error instanceof Error ? error.message : "Please try again.");
    } finally {
      setSending(false);
    }
  };
  return <AuthScreen>
    <AuthHeader title="Reset password" subtitle="We will email you a secure reset link." />
    <AuthInput name="Email" placeholder="name@example.com" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
    <AuthButton title={sending ? "Sending..." : "Send reset link"} onPress={send} disabled={sending} />
    {sending ? <ActivityIndicator color={themeColors.primary} /> : null}
    <TouchableOpacity onPress={() => router.replace("/authTab/login")}><Text style={styles.link}>Back to login</Text></TouchableOpacity>
  </AuthScreen>;
}
const createStyles = (themeColors: ThemeColors) => StyleSheet.create({ container: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: themeColors.background }, link: { color: themeColors.primary, textAlign: "center", marginTop: 24 } });
