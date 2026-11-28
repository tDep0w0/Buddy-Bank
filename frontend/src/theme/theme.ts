export type ThemeMode = "system" | "light" | "dark";
export type ColorScheme = "light" | "dark";

/** Manual override wins; an invalid persisted value falls back to system. */
export function resolveTheme(system: ColorScheme | null | undefined, manual: ThemeMode): ColorScheme {
  if (manual === "light" || manual === "dark") return manual;
  return system ?? "light";
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === "system" || value === "light" || value === "dark";
}
