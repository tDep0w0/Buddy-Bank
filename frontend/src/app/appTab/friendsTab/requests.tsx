import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import FriendRequestRow from "@/components/appTab/FriendRequestRow";
import {
  acceptFriendRequest,
  cancelFriendRequest,
  declineFriendRequest,
  getFriendRequests,
  refreshFriendBadge,
  type FriendRequestRead,
} from "@/services/friend";
import { createLatestRequest } from "@/services/latestRequest";
import { useReviewActor } from "@/services/reviewStore";

type Direction = "incoming" | "outgoing";

export default function FriendRequestsScreen() {
  const styles = useThemedStyles(createStyles);
  const actor = useReviewActor();
  if (!actor) return <View style={styles.container}><Text style={styles.message}>Sign in to view friend requests.</Text></View>;
  return <Requests key={actor} actor={actor} />;
}

function Requests({ actor }: { actor: string }) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [direction, setDirection] = useState<Direction>("incoming");
  const [requests, setRequests] = useState<FriendRequestRead[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const latest = useRef(createLatestRequest()).current;

  const load = useCallback(async (pull = false) => {
    const current = latest.start();
    setError("");
    if (pull) setRefreshing(true);
    else setLoading(true);
    try {
      const rows = await getFriendRequests(actor, direction);
      if (current()) setRequests(rows);
    } catch (cause) {
      if (current()) setError(cause instanceof Error ? cause.message : "Unable to load friend requests.");
    } finally {
      if (current()) { setLoading(false); setRefreshing(false); }
    }
  }, [actor, direction, latest]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => latest.invalidate();
  }, [load, latest]));

  const resolve = async (request: FriendRequestRead, action: "accept" | "decline" | "cancel") => {
    if (busyId) return;
    setBusyId(request.id);
    setError("");
    try {
      if (action === "accept") await acceptFriendRequest(request.id, actor);
      else if (action === "decline") await declineFriendRequest(request.id, actor);
      else await cancelFriendRequest(request.id, actor);
      setRequests((current) => current.filter((row) => row.id !== request.id));
      void refreshFriendBadge(actor);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update this request.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.tabs}>
        {(["incoming", "outgoing"] as const).map((option) => (
          <TouchableOpacity
            key={option}
            accessibilityRole="button"
            accessibilityState={{ selected: direction === option }}
            style={[styles.tab, direction === option && styles.activeTab]}
            onPress={() => { setDirection(option); setLoading(true); }}
          >
            <Text style={[styles.tabText, direction === option && styles.activeTabText]}>
              {option === "incoming" ? "Incoming" : "Sent"}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      {error ? <View><Text accessibilityRole="alert" style={styles.message}>{error}</Text>
        <TouchableOpacity accessibilityRole="button" onPress={() => void load()}><Text style={styles.retry}>Retry</Text></TouchableOpacity>
      </View> : null}
      {loading ? <ActivityIndicator color={themeColors.primary} style={styles.spinner} /> : (
        <FlatList
          data={requests}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <FriendRequestRow
              name={item.sender.realname.trim() || item.sender.username}
              image_url={item.sender.image_url}
              direction={direction}
              busy={busyId === item.id}
              onAccept={() => void resolve(item, "accept")}
              onDecline={() => void resolve(item, "decline")}
              onCancel={() => void resolve(item, "cancel")}
            />
          )}
          contentContainerStyle={{ paddingBottom: 24, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={themeColors.primary} />}
          ListEmptyComponent={<Text style={styles.message}>
            {direction === "incoming" ? "You have no pending friend requests." : "You have no sent friend requests."}
          </Text>}
        />
      )}
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: themeColors.background, padding: 16 },
  tabs: { flexDirection: "row", backgroundColor: themeColors.surface, borderRadius: 10, marginBottom: 12 },
  tab: { flex: 1, paddingVertical: 12, alignItems: "center", borderRadius: 10, margin: 5 },
  activeTab: { backgroundColor: themeColors.primary },
  tabText: { color: themeColors.muted, fontWeight: "600" },
  activeTabText: { color: themeColors.onPrimary, fontWeight: "700" },
  message: { color: themeColors.muted, textAlign: "center", paddingTop: 24 },
  retry: { color: themeColors.primary, fontWeight: "700", textAlign: "center", padding: 10 },
  spinner: { marginTop: 24 },
});
