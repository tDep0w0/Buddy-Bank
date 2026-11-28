import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import FriendRequestRow from "@/components/appTab/FriendRequestRow";
import { Colors } from "@/constants/colors";
import { supabase } from "@/services/supabase";
import {
  declineFriendRequest,
  getFriendRequests,
  postFriend,
} from "@/services/friend";
import { useFocusEffect } from "@react-navigation/native";

type RequestUI = {
  user_id: string;
  username: string;
  image_url: string | null;
};

export default function FriendRequestsScreen() {
  const [userId, setUserId] = useState<string | null>(null);
  const [requests, setRequests] = useState<RequestUI[]>([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const hasLoadedRef = useRef(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setUserId(data.user?.id ?? null);
    });
  }, []);

  const fetchRequests = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!userId) return;
      try {
        if (opts?.silent) setUpdating(true);
        else setLoading(true);
        const rows = await getFriendRequests(userId);
        setRequests(rows as RequestUI[]);
      } catch (e: any) {
        Alert.alert(
          "Unable to load requests",
          e?.message ?? "An error has occurred.",
        );
      } finally {
        if (opts?.silent) setUpdating(false);
        else setLoading(false);
      }
    },
    [userId],
  );

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      fetchRequests({ silent: hasLoadedRef.current });
      hasLoadedRef.current = true;
    }, [userId, fetchRequests]),
  );

  const onRefresh = useCallback(async () => {
    if (!userId) return;
    setRefreshing(true);
    await fetchRequests({ silent: true });
    setRefreshing(false);
  }, [userId, fetchRequests]);

  const handleAccept = async (item: RequestUI) => {
    if (!userId) return;
    try {
      await postFriend(userId, item.user_id);
      setRequests((prev) => prev.filter((r) => r.user_id !== item.user_id));
    } catch (e: any) {
      Alert.alert("Unable to accept request", e?.message ?? "Please try again.");
    }
  };

  const handleDecline = async (item: RequestUI) => {
    if (!userId) return;
    try {
      await declineFriendRequest(userId, item.user_id);
      setRequests((prev) => prev.filter((r) => r.user_id !== item.user_id));
    } catch (e: any) {
      Alert.alert(
        "Unable to decline request",
        e?.message ?? "Please try again.",
      );
    }
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator color={Colors.primary} style={{ marginTop: 16 }} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {updating ? <Text style={styles.updating}>Updating…</Text> : null}
      <FlatList
        data={requests}
        keyExtractor={(item) => item.user_id}
        renderItem={({ item }) => (
          <FriendRequestRow
            name={item.username}
            onAccept={() => handleAccept(item)}
            onDecline={() => handleDecline(item)}
          />
        )}
        contentContainerStyle={{ paddingBottom: 24, flexGrow: 1 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.primary}
          />
        }
        ListEmptyComponent={
          <Text style={styles.empty}>You have no pending friend requests.</Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    padding: 16,
  },
  empty: {
    color: Colors.textGray,
    textAlign: "center",
    paddingTop: 24,
  },
  updating: {
    color: Colors.textGray,
    fontSize: 12,
    marginBottom: 6,
  },
});
