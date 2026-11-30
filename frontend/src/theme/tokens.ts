import type { ColorScheme } from "./theme";

const palette = {
  light: {
    background: "#F6F8F7", surface: "#FFFFFF", elevated: "#FFFFFF", secondary: "#EDF2EF",
    text: "#14231B", muted: "#526355", placeholder: "#526355", primary: "#00723F",
    onPrimary: "#FFFFFF", positive: "#00723F", danger: "#AD2828", warning: "#805309",
    border: "#DDE5DF", selected: "#D8EEE1", disabled: "#E4EAE6", overlay: "rgba(12,23,17,0.55)",
    skeleton: "#DDE5DF", input: "#EDF2EF",
  },
  dark: {
    background: "#111714", surface: "#1E2822", elevated: "#26332B", secondary: "#26332B",
    text: "#F1F5F3", muted: "#A4B0A9", placeholder: "#A4B0A9", primary: "#36D98B",
    onPrimary: "#102219", positive: "#68E5A5", danger: "#FF827F", warning: "#FFD080",
    border: "#34443A", selected: "#1D4432", disabled: "#303B33", overlay: "rgba(0,0,0,0.65)",
    skeleton: "#34443A", input: "#26332B",
  },
} satisfies Record<ColorScheme, Record<string, string>>;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, section: 20, xl: 24, xxl: 32 } as const;
export const font = { tab: 11, caption: 12, secondary: 14, body: 15, title: 16, nav: 17, heading: 19, screen: 25, display: 30 } as const;
export const radius = { sm: 8, md: 12, lg: 16 } as const;

export function tokensFor(scheme: ColorScheme) {
  const c = palette[scheme];
  return { colors: { ...c, divider: c.border, navigation: c.surface, navigationActive: c.primary, navigationInactive: c.muted }, spacing, radius, font, minHit: 44 };
}

export type ThemeTokens = ReturnType<typeof tokensFor>;
export type ThemeColors = ThemeTokens["colors"];
