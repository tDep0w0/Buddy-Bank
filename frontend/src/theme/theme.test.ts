import { describe, expect, it } from "vitest";
import { resolveTheme, isThemeMode } from "./theme";
import { Tokens, statusColor } from "./tokens";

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

  it("reuses existing palette values and semantic status colors", () => {
    expect(Tokens.colors.primary).toBe("#00C853");
    expect(statusColor("positive")).toBe(Tokens.colors.primary);
    expect(statusColor("danger")).toBe(Tokens.colors.danger);
    expect(statusColor("neutral")).toBe(Tokens.colors.muted);
  });

  it("keeps minimum touch target at 44", () => {
    expect(Tokens.minHit).toBe(44);
  });
});
