import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import Storage from "expo-sqlite/kv-store";
import { tokensFor, type ThemeColors, type ThemeTokens } from "./tokens";
import { appearancePreference, isThemeMode, resolveTheme, type ColorScheme, type ThemeMode } from "./theme";

const preference = appearancePreference(Storage);

export type ThemeContextValue = {
  scheme: ColorScheme;
  mode: ThemeMode;
  tokens: ThemeTokens;
  setMode: (mode: ThemeMode) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode | null>(null);
  useEffect(() => {
    let mounted = true;
    void preference.read().then((next) => { if (mounted) setModeState(next); });
    return () => { mounted = false; };
  }, []);
  const setMode = useCallback((next: ThemeMode) => {
    if (!isThemeMode(next)) return;
    setModeState(next);
    void preference.write(next);
  }, []);
  const value = useMemo<ThemeContextValue>(() => {
    const scheme = resolveTheme(system, mode ?? "system");
    return { scheme, mode: mode ?? "system", tokens: tokensFor(scheme), setMode };
  }, [system, mode, setMode]);
  if (mode === null) return null;
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("Buddy-Bank theme provider is required");
  return value;
}

export function useThemedStyles<T>(create: (colors: ThemeColors) => T): T {
  const { tokens } = useTheme();
  return useMemo(() => create(tokens.colors), [create, tokens.colors]);
}

export { resolveTheme, isThemeMode };
export type { ThemeMode, ColorScheme };
