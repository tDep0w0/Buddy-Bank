import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import { View, Text, StyleSheet, TouchableOpacity, Image } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { memberBalance } from "@/services/financialPresentation";

type Group = {
  id: string;
  name: string;
  status: string;
  amount?: number | string;
  image_url?: string | null;
  archived_at?: string | null;
  type: "group" | "friend";
  presentation?: ReturnType<typeof memberBalance>;
};

export default function GroupRow({ group, onPress, }: { group: Group; onPress: () => void; }) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const positive = group.status === "You are owed";
  const negative = group.status === "You owe";
  const { label: statusText, tone } = group.presentation ?? memberBalance(positive ? group.amount ?? 0 : negative ? `-${group.amount ?? 0}` : 0, true);
  const statusColor = tone === "positive" ? themeColors.primary : tone === "danger" ? themeColors.danger : themeColors.muted;

  const avatarRadius = group.type === "group" ? 10 : 30;
  const avatarSource = group.type === "group"
    ? require("../../../assets/images/place.jpg")
    : require("../../../assets/images/default_ava.jpg");

  return (
    <TouchableOpacity accessibilityRole="button" onPress={onPress} style={styles.card}>
      <Image
        style={[styles.avatar, { borderRadius: avatarRadius }]}
        source={group.image_url && /^https?:\/\//.test(group.image_url) ? { uri: group.image_url } : avatarSource}
      />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={2} style={styles.name}>{group.name}</Text>
        {group.archived_at ? <Text style={styles.status}>Archived</Text> : null}
        <Text style={[{ color: statusColor }, styles.status]}>{statusText}</Text>
      </View>

      <Ionicons name="chevron-forward" size={16} color={themeColors.muted} />
    </TouchableOpacity>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: themeColors.surface,
    padding: 12,
    borderRadius: 12,
    marginBottom: 8,
    minHeight: 56,
  },
  avatar: {
    width: 40,
    height: 40,
    backgroundColor: themeColors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
    marginLeft: 4,
  },
  name: {
    color: themeColors.text,
    fontSize: 17,
    fontWeight: "600",
    paddingBottom: 6,
  },
  status: {
    fontSize: 14,
  },
});
