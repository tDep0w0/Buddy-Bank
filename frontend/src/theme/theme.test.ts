import { describe, expect, it } from "vitest";
import { resolveTheme, isThemeMode, appearancePreference } from "./theme";
import { tokensFor } from "./tokens";

function luminance(hex: string) {
  const values = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
}

function contrast(first: string, second: string) {
  const [a, b] = [luminance(first), luminance(second)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

describe("theme helpers", () => {
  it("lets manual override win over system", () => {
    expect(resolveTheme("light", "dark")).toBe("dark");
    expect(resolveTheme("dark", "light")).toBe("light");
  });

  it("falls back to system then light", () => {
    expect(resolveTheme("dark", "system")).toBe("dark");
    expect(resolveTheme(null, "system")).toBe("light");
  });

  it("rejects invalid persisted modes", () => {
    expect(isThemeMode("auto")).toBe(false);
    expect(isThemeMode("dark")).toBe(true);
  });

  it.each(["light", "dark"] as const)("keeps semantic foreground/background pairs readable in %s", (scheme) => {
    const { colors: c } = tokensFor(scheme);
    for (const bg of [c.background, c.surface, c.secondary, c.selected, c.input]) {
      for (const fg of [c.text, c.muted, c.primary, c.danger, c.positive, c.warning]) {
        expect(contrast(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(contrast(c.placeholder, c.input)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.onPrimary, c.primary)).toBeGreaterThanOrEqual(4.5);
  });

  it("restores the latest preference in a new instance and rejects unknown modes", async () => {
    let value = "auto";
    const storage = { getItem: async () => value, setItem: async (_: string, next: string) => { value = next; } };
    const store = appearancePreference(storage);
    expect(await store.read()).toBe("system");
    await Promise.all([store.write("light"), store.write("dark")]);
    expect(await appearancePreference(storage).read()).toBe("dark");
  });

  it("keeps minimum touch target at 44", () => {
    expect(tokensFor("light").minHit).toBe(44);
  });
});
