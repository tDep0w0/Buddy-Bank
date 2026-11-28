import { ActivityIndicator, Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Colors } from "@/constants/colors";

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
            {busy ? <ActivityIndicator color={Colors.background} /> : <Text style={styles.acceptText}>Accept</Text>}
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

const styles = StyleSheet.create({
  card: { backgroundColor: Colors.surface, borderRadius: 14, padding: 14, marginBottom: 14 },
  header: { flexDirection: "row", alignItems: "center", marginBottom: 12 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center", marginRight: 12 },
  avatarText: { color: "white", fontWeight: "700" },
  info: { flex: 1 },
  name: { color: "white", fontSize: 16, fontWeight: "600" },
  status: { color: Colors.textGray, fontSize: 13, marginTop: 2 },
  actions: { flexDirection: "row", justifyContent: "space-between" },
  decline: { borderWidth: 1, borderColor: Colors.red, paddingVertical: 12, paddingHorizontal: 24, borderRadius: 12 },
  declineText: { color: Colors.red, fontWeight: "600" },
  accept: { backgroundColor: Colors.primary, paddingVertical: 12, paddingHorizontal: 24, borderRadius: 12 },
  acceptText: { color: Colors.background, fontWeight: "600" },
});
