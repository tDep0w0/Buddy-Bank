import { supabase } from "@/services/supabase";
import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Colors } from "@/constants/colors";

export default function Index() {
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
          backgroundColor: Colors.background,
        }}
      >
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return (
    <Redirect href={hasSession ? "/appTab/groupTab" : "/authTab/login"} />
  );
}
