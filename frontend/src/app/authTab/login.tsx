import React, { useState } from "react";
import { View, StyleSheet, Image, Alert, ActivityIndicator, Text, TouchableOpacity } from "react-native";
import { router } from "expo-router";
import { Colors } from "../../constants/colors";

import AuthHeader from "../../components/authTab/AuthHeader";
import AuthInput from "../../components/authTab/AuthInput";
import AuthButton from "../../components/authTab/AuthButton";
import GoogleAuthButton from "../../components/authTab/GoogleAuthButton";
import AuthFooter from "../../components/authTab/AuthFooter";

import { signInWithEmailPassword, signInWithGoogle } from '../../services/auth';
import { ensureUserProfile } from '../../services/user';
import { supabase } from '../../services/supabase';

export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async () => {
    try {
      setSubmitting(true);
      const res = await signInWithEmailPassword(email.trim(), password);
      if (!res.ok) {
        Alert.alert("Incorrect email or password", res.message);
        return;
      }
      // Repair legacy accounts that have an auth user but no public.user row.
      void ensureUserProfile().catch(() => {});
      router.replace("/appTab/groupTab");
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "An unknown error has occurred.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUp = () => {
    router.replace("/authTab/signup");
  };

  const handleGoogleLogin = async () => {
    try {
      setSubmitting(true);
      const res = await signInWithGoogle();
      if (!res.ok) {
        if (res.code !== "cancelled") Alert.alert("Google Sign-In", res.message);
        return;
      }
      if (!res.pendingRedirect) {
        await ensureUserProfile(res.actor).catch(() => {});
        const { data } = await supabase.auth.getSession();
        if (res.actor && data.session?.user.id === res.actor) router.replace("/appTab/groupTab");
      }
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "Cannot login with Google");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <Image
        source={require("../../../assets/images/icon.jpg")}
        style={{ width: 100, height: 100, alignSelf: "center", marginBottom: 15, borderRadius: 20 }}
      />

      <AuthHeader
        title="Welcome Back"
        subtitle="Sign in to track your group expenses"
      />

      <View style={{ marginBottom: 15 }}>
        <AuthInput
          name="Email"
          placeholder="name@example.com"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
        />
        <AuthInput
          name="Password"
          placeholder="Enter your password here"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
        />
      </View>

      <AuthButton title={submitting ? "Please wait..." : "Login"} onPress={handleLogin} disabled={submitting} />

      <TouchableOpacity onPress={() => router.push("/authTab/forgot-password")} disabled={submitting} style={{ paddingVertical: 12 }}>
        <Text style={styles.resetLink}>Forgot password?</Text>
      </TouchableOpacity>

      <GoogleAuthButton onPress={handleGoogleLogin} disabled={submitting} />

      {submitting ? <ActivityIndicator style={{ marginTop: 12 }} /> : null}

      <AuthFooter
        question="Don't have an account?"
        actionText="Sign Up"
        onActionPress={handleSignUp}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  resetLink: { color: Colors.primary, textAlign: "center", fontSize: 14 },
});
