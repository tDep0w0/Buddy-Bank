import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import {
  activityDescription,
  activityIsAvailable,
  activityLabel,
  activityTimestamp,
  type ActivityRead,
} from "@/services/activity";
import { formatCents, parseStoredMoneyToCents } from "@/services/money";

type Props = {
  items: ActivityRead[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyMessage?: string;
  showGroupName?: boolean;
};

export function ActivityRow({ event, showGroupName }: { event: ActivityRead; showGroupName?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const available = activityIsAvailable(event);
  let amount = "";
  if (available && event.amount) {
    try { amount = `$${formatCents(parseStoredMoneyToCents(event.amount))}`; }
    catch { amount = ""; }
  }
  return (
    <View style={styles.row} accessibilityRole="text">
      <View style={styles.rowTop}>
        <Text style={[styles.title, !available && styles.unavailable]}>{activityLabel(event.event_type)}</Text>
        {amount ? <Text style={styles.amount}>{amount}</Text> : null}
      </View>
      <Text style={styles.description}>{activityDescription(event)}</Text>
      {showGroupName && event.group_name ? <Text style={styles.meta}>{event.group_name}</Text> : null}
      <Text style={styles.meta}>{event.occurred_on ? `On ${event.occurred_on} · ` : ""}{activityTimestamp(event)}</Text>
    </View>
  );
}

export default function ActivityList({
  items, loading, error, onRetry, emptyMessage = "No recent activity.", showGroupName,
}: Props) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  if (loading) return <ActivityIndicator color={themeColors.primary} style={styles.spinner} />;
  if (error) return <View>
    <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
    {onRetry ? <TouchableOpacity onPress={onRetry}><Text style={styles.action}>Retry activity</Text></TouchableOpacity> : null}
  </View>;
  if (items.length === 0) return <Text style={styles.empty}>{emptyMessage}</Text>;
  return <View>{items.map((event) => (
    <ActivityRow key={event.id} event={event} showGroupName={showGroupName} />
  ))}</View>;
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  row: { backgroundColor: themeColors.surface, borderRadius: 12, padding: 14, marginBottom: 8 },
  rowTop: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  title: { color: themeColors.text, fontWeight: "600", fontSize: 15, flexShrink: 1 },
  unavailable: { color: themeColors.muted },
  amount: { color: themeColors.primary, fontWeight: "700" },
  description: { color: themeColors.text, marginTop: 5, fontSize: 14 },
  meta: { color: themeColors.muted, fontSize: 12, marginTop: 4 },
  empty: { color: themeColors.muted, paddingVertical: 12 },
  error: { color: themeColors.danger, paddingVertical: 8 },
  action: { color: themeColors.primary, paddingVertical: 8, fontWeight: "700" },
  spinner: { marginVertical: 18 },
});
