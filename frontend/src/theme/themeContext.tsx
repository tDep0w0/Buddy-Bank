import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import { Tokens, type ThemeTokens } from "./tokens";
import { isThemeMode, resolveTheme, type ColorScheme, type ThemeMode } from "./theme";

export type ThemeContextValue = {
  scheme: ColorScheme;
  mode: ThemeMode;
  tokens: ThemeTokens;
  setMode: (mode: ThemeMode) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>("system");
  const setMode = useCallback((next: ThemeMode) => {
    setModeState(isThemeMode(next) ? next : "system");
  }, []);
  const value = useMemo<ThemeContextValue>(() => ({
    scheme: resolveTheme(system, mode),
    mode,
    tokens: Tokens,
    setMode,
  }), [system, mode, setMode]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) return { scheme: "dark" as ColorScheme, mode: "system" as ThemeMode, tokens: Tokens, setMode: () => undefined };
  return value;
}

export { resolveTheme, isThemeMode };
export type { ThemeMode, ColorScheme };
