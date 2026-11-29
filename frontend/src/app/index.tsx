import { useTheme } from "@/theme/themeContext";
import { supabase } from "@/services/supabase";
import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";

export default function Index() {
  const { tokens: { colors: themeColors } } = useTheme();
  const [hasSession, setHasSession] = useState<boolean | null>(null);

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data }) => {
        setHasSession(!!data.session);
      })
      .catch(() => {
        // A failed keychain read must not leave the splash screen spinning.
        setHasSession(false);
      });
  }, []);

  if (hasSession === null) {
    // Still checking the stored session.
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
          backgroundColor: themeColors.background,
        }}
      >
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return (
    <Redirect href={hasSession ? "/appTab/home" : "/authTab/login"} />
  );
}
