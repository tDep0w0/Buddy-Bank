import { useTheme } from "./themeContext";

export function useStackOptions() {
  const { tokens: { colors: c, font } } = useTheme();
  return {
    headerStyle: { backgroundColor: c.navigation },
    headerTitleStyle: { color: c.text, fontSize: font.nav, fontWeight: "600" as const },
    headerTintColor: c.primary,
    headerShadowVisible: false,
    headerBackButtonDisplayMode: "minimal" as const,
    contentStyle: { backgroundColor: c.background },
  };
}
