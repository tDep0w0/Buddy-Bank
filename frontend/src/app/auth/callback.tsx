import React, { useEffect, useRef } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import { Colors } from "@/constants/colors";
import { supabase } from "@/services/supabase";
import { ensureUserProfile } from "@/services/user";

/**
 * Target for Supabase email-confirmation / OAuth redirects.
 * Supabase verifies the token before redirecting here; this screen only needs
 * to adopt the resulting session (or send the user back to login).
 */
export default function AuthCallbackScreen() {
  const params = useLocalSearchParams<{ code?: string; error?: string }>();
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;

    (async () => {
      try {
        if (params.error) throw new Error(params.error);

        if (params.code) {
          const { error } = await supabase.auth.exchangeCodeForSession(params.code);
          if (error) throw error;
        }

        const { data } = await supabase.auth.getSession();
        if (!data.session) {
          Alert.alert("Email confirmed", "Please log in to continue.");
          router.replace("/authTab/login");
          return;
        }

        // Covers accounts created before the profile bootstrap was added.
        await ensureUserProfile().catch(() => {});
        router.replace("/appTab/groupTab");
      } catch (e: any) {
        Alert.alert(
          "Confirmation failed",
          e?.message ?? "This confirmation link could not be processed.",
        );
        router.replace("/authTab/login");
      }
    })();
  }, [params.code, params.error]);

  return (
    <View style={styles.container}>
      <ActivityIndicator color={Colors.primary} size="large" />
      <Text style={styles.text}>Finishing sign-in…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.background,
    gap: 16,
  },
  text: {
    color: "white",
    fontSize: 16,
  },
});
