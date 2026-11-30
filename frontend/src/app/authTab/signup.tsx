import AuthScreen from "@/components/authTab/AuthScreen";
import type { ThemeColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/themeContext";
import React, { useState } from "react";
import { Alert, StyleSheet, Image, View } from "react-native";
import { router } from "expo-router";
import { supabase } from "../../services/supabase";
import { getAuthRedirectUrl, signInWithGoogle } from "../../services/auth";
import { ensureUserProfile } from "../../services/user";

import AuthHeader from "../../components/authTab/AuthHeader";
import AuthInput, { PasswordInput } from "../../components/authTab/AuthInput";
import AuthButton from "../../components/authTab/AuthButton";
import GoogleAuthButton from "../../components/authTab/GoogleAuthButton";
import AuthFooter from "../../components/authTab/AuthFooter";

export default function SignupScreen() {
  const styles = useThemedStyles(createStyles);
  const [name, setName] = useState("");
  const [userName, setUserName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSignUp = async () => {
    if (!name.trim() || !userName.trim() || !email.trim() || !password || !confirmPassword) {
      Alert.alert("Missing information", "Please fill in all fields.");
      return;
    }
    if (password.length < 8) {
      Alert.alert("Weak password", "Password must be at least 8 characters.");
      return;
    }
    const usernameTrim = userName.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(usernameTrim)) {
      Alert.alert("Invalid username", "Use 3–24 letters, numbers or underscores.");
      return;
    }
    if (password !== confirmPassword) {
      Alert.alert("Passwords do not match", "Please re-type your password.");
      return;
    }

    if (submitting) return;
    setSubmitting(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: name.trim(),
            username: usernameTrim,
          },
          emailRedirectTo: getAuthRedirectUrl("confirm"),
        },
      });

      if (error) {
        Alert.alert("Sign-up failed", error.message);
        return;
      }
      if (data.session) {
        try {
          await ensureUserProfile();
        } catch (profileError) {
          Alert.alert(
            "Profile pending",
            profileError instanceof Error
              ? `Account created, but profile setup failed: ${profileError.message}`
              : "Account created, but profile setup failed. It will retry on next login.",
          );
        }
        router.replace("/appTab/groupTab");
      } else {
        Alert.alert("Check your email", "Open the confirmation link on this device, then sign in.");
        router.replace("/authTab/login");
      }
    } catch (error) {
      Alert.alert("Sign-up failed", error instanceof Error ? error.message : "Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogIn = () => {
    router.replace("/authTab/login");
  };

  const handleGoogleSignUp = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const result = await signInWithGoogle();
      if (!result.ok) {
        if (result.code !== "cancelled") Alert.alert("Google Sign-In", result.message);
      } else if (!result.pendingRedirect) {
        await ensureUserProfile(result.actor).catch(() => {});
        const { data } = await supabase.auth.getSession();
        if (result.actor && data.session?.user.id === result.actor) router.replace("/appTab/groupTab");
      }
    } finally { setSubmitting(false); }
  };

  return (
    <AuthScreen>
      <View style={styles.container}>
        <Image
          source={require("../../../assets/images/icon.jpg")}
          style={{ width: 85, height: 85, alignSelf: "center", marginBottom: 15, borderRadius: 20 }}
        />

        <AuthHeader
          title="Create Account"
          subtitle="Start splitting expenses easily today"
        />

        <View style={{ marginBottom: 15 }}>
          <AuthInput
            name="Name"
            placeholder="Enter your full name"
            value={name}
            onChangeText={setName}
            keyboardType="default"
          />
          <AuthInput
            name="Username"
            placeholder="Choose a username"
            value={userName}
            onChangeText={setUserName}
            keyboardType="default"
          />
          <AuthInput
            name="Email"
            placeholder="name@example.com"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
          />
          <PasswordInput
            name="Password"
            placeholder="Create a password here"
            value={password}
            onChangeText={setPassword}
            autoComplete="new-password"
          />
          <PasswordInput
            name="Confirm Password"
            placeholder="Confirm your password here"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            autoComplete="new-password"
          />
        </View>

        <AuthButton
          title={submitting ? "Signing up..." : "Sign Up"}
          onPress={handleSignUp}
          disabled={submitting}
        />

        <GoogleAuthButton onPress={handleGoogleSignUp} disabled={submitting} />

        <AuthFooter
          question="Already have an account?"
          actionText="Log In"
          onActionPress={handleLogIn}
        />
      </View>
    </AuthScreen>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: themeColors.background,
    paddingTop: 80,
    paddingBottom: 80,
    paddingHorizontal: 24,
  },
});
