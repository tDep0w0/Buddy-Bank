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

const appearanceSlot = "buddy-bank.appearance.v1";
type AppearanceStorage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<unknown> };

export function appearancePreference(storage: AppearanceStorage) {
  let pending = Promise.resolve();
  return {
    async read(): Promise<ThemeMode> {
      try {
        const value = await storage.getItem(appearanceSlot);
        return isThemeMode(value) ? value : "system";
      } catch { return "system"; }
    },
    write(mode: ThemeMode) {
      pending = pending.then(async () => { await storage.setItem(appearanceSlot, mode); }).catch(() => undefined);
      return pending;
    },
  };
}
