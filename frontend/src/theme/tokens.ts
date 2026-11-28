import { Colors } from "../constants/colors";

/** Semantic tokens derived from the existing Buddy-Bank palette. */
export const Tokens = {
  colors: {
    primary: Colors.primary,
    background: Colors.background,
    surface: Colors.surface,
    text: "#FFFFFF",
    muted: Colors.textGray,
    danger: Colors.red,
    border: Colors.border,
  },
  spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 },
  radius: { sm: 8, md: 12, lg: 16 },
  font: { caption: 12, body: 14, title: 16, heading: 20 },
  minHit: 44,
} as const;

export type StatusTone = "positive" | "negative" | "neutral" | "danger" | "warning";

export function statusColor(tone: StatusTone): string {
  switch (tone) {
    case "positive": return Tokens.colors.primary;
    case "negative":
    case "danger": return Tokens.colors.danger;
    case "warning": return Tokens.colors.muted;
    case "neutral":
    default: return Tokens.colors.muted;
  }
}

export type ThemeTokens = typeof Tokens;
