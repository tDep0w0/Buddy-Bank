import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import { ActivityIndicator, Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";

interface Props {
  name: string;
  image_url?: string | null;
  direction?: "incoming" | "outgoing";
  busy?: boolean;
  onAccept?: () => void;
  onDecline?: () => void;
  onCancel?: () => void;
}

export default function FriendRequestRow({
  name,
  image_url,
  direction = "incoming",
  busy,
  onAccept,
  onDecline,
  onCancel,
}: Props) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const displayName = name.trim() || "Buddy-Bank user";
  const uri = image_url?.startsWith("https://") ? image_url : null;
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        {uri ? <Image source={{ uri }} style={styles.avatar} /> : (
          <View style={styles.avatar}><Text style={styles.avatarText}>{displayName.charAt(0).toUpperCase()}</Text></View>
        )}
        <View style={styles.info}>
          <Text style={styles.name}>{displayName}</Text>
          <Text style={styles.status}>{direction === "incoming" ? "Wants to be friends" : "Friend request sent"}</Text>
        </View>
      </View>
      <View style={styles.actions}>
        {direction === "incoming" ? <>
          <TouchableOpacity style={styles.decline} accessibilityRole="button" disabled={busy} onPress={onDecline}>
            <Text style={styles.declineText}>Decline</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.accept} accessibilityRole="button" disabled={busy} onPress={onAccept}>
            {busy ? <ActivityIndicator color={themeColors.onPrimary} /> : <Text style={styles.acceptText}>Accept</Text>}
          </TouchableOpacity>
        </> : (
          <TouchableOpacity style={styles.decline} accessibilityRole="button" disabled={busy} onPress={onCancel}>
            <Text style={styles.declineText}>{busy ? "Cancelling…" : "Cancel request"}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  card: { backgroundColor: themeColors.surface, borderRadius: 14, padding: 14, marginBottom: 14 },
  header: { flexDirection: "row", alignItems: "center", marginBottom: 12 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: themeColors.primary, alignItems: "center", justifyContent: "center", marginRight: 12 },
  avatarText: { color: themeColors.text, fontWeight: "700" },
  info: { flex: 1 },
  name: { color: themeColors.text, fontSize: 16, fontWeight: "600" },
  status: { color: themeColors.muted, fontSize: 13, marginTop: 2 },
  actions: { flexDirection: "row", justifyContent: "space-between" },
  decline: { borderWidth: 1, borderColor: themeColors.danger, paddingVertical: 12, paddingHorizontal: 24, borderRadius: 12 },
  declineText: { color: themeColors.danger, fontWeight: "600" },
  accept: { backgroundColor: themeColors.primary, paddingVertical: 12, paddingHorizontal: 24, borderRadius: 12 },
  acceptText: { color: themeColors.onPrimary, fontWeight: "600" },
});
