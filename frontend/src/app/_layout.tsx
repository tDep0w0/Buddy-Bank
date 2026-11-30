import { Stack, router } from "expo-router";
import { useEffect } from "react";
import { DarkTheme, DefaultTheme, ThemeProvider as NavigationThemeProvider } from "@react-navigation/native";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ThemeProvider, useTheme } from "@/theme/themeContext";
import { ToastProvider } from "@/components/common/ToastHost";
import { supabase } from "@/services/supabase";
import { cancelApiReads } from "@/services/apiClient";

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

function Navigation() {
  const { scheme, tokens: { colors: c } } = useTheme();
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  useEffect(() => { void SplashScreen.hideAsync().catch(() => undefined); }, []);
  return (
    <NavigationThemeProvider value={{ ...base, colors: { primary: c.primary, background: c.background, card: c.navigation, text: c.text, border: c.border, notification: c.danger } }}>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.background } }} />
    </NavigationThemeProvider>
  );
}

export default function RootLayout() {
  useEffect(() => {
    let actor: string | null = null;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      const next = session?.user.id ?? null;
      if (event === "SIGNED_OUT" || (actor !== null && actor !== next)) cancelApiReads();
      actor = next;
      if (event === "SIGNED_OUT") {
        router.replace("/authTab/login");
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <ToastProvider>
          <Navigation />
        </ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
