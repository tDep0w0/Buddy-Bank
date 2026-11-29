import { Text, useWindowDimensions } from "react-native";
import { useTheme } from "@/theme/themeContext";
import { moneyDisplay, stackFinancialRow } from "@/services/financialPresentation";

export { moneyDisplay };

export function useStackedRows(amount?: string) {
  const { width, fontScale } = useWindowDimensions();
  return stackFinancialRow(width, fontScale, amount);
}

export default function FinancialAmount({ cents, size = "title", tone = "text", signed = false }: {
  cents: number; size?: "title" | "body" | "display"; tone?: "text" | "positive" | "danger"; signed?: boolean;
}) {
  const { tokens } = useTheme();
  return <Text style={{ color: tokens.colors[tone], fontSize: tokens.font[size], fontWeight: "600", fontVariant: ["tabular-nums"] }}>{moneyDisplay(cents, signed)}</Text>;
}
