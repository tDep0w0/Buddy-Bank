import { Stack, useRouter } from "expo-router";
import { useCallback, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { Colors } from "../../../constants/colors";
import { friendBadgeStore, refreshFriendBadge, useFriendBadge } from "@/services/friend";
import { createLatestRequest } from "@/services/latestRequest";
import { useReviewActor } from "@/services/reviewStore";

export default function Layout() {
  const router = useRouter();
  const actor = useReviewActor();
  const badge = useFriendBadge(actor);
  const latest = useRef(createLatestRequest()).current;

  useFocusEffect(useCallback(() => {
    if (!actor) { friendBadgeStore.clear(); return; }
    void refreshFriendBadge(actor);
    return () => latest.invalidate();
  }, [actor, latest]));

  return (
    <Stack>
      <Stack.Screen
        name="index"
        options={{
          headerShown: true,
          title: "Friends",
          headerTitleAlign: "center",
          headerStyle: { backgroundColor: Colors.background },
          headerTitleStyle: { color: "white", fontSize: 18, fontWeight: "600" },
          headerRight: () => (
            <View style={styles.actions}>
              <Pressable
                accessibilityLabel={`Friend requests${badge ? `, ${badge} pending` : ""}`}
                onPress={() => router.push("/appTab/friendsTab/requests")}
              >
                <Ionicons name="notifications-outline" size={22} color={Colors.primary} />
                {badge > 0 ? <View style={styles.badge}><Text style={styles.badgeText}>{badge > 9 ? "9+" : badge}</Text></View> : null}
              </Pressable>
              <Pressable accessibilityLabel="Add a friend" onPress={() => router.push("/appTab/friendsTab/add")}>
                <Ionicons name="person-add-outline" size={22} color={Colors.primary} />
              </Pressable>
            </View>
          ),
        }}
      />
      <Stack.Screen name="requests" options={{ title: "Friend Requests", headerTitleAlign: "center", headerStyle: { backgroundColor: Colors.background }, headerTitleStyle: { color: "white", fontSize: 18, fontWeight: "600" }, headerTintColor: Colors.primary }} />
      <Stack.Screen name="add" options={{ title: "Add Friends", headerTitleAlign: "center", headerStyle: { backgroundColor: Colors.background }, headerTitleStyle: { color: "white", fontSize: 18, fontWeight: "600" }, headerTintColor: Colors.primary }} />
    </Stack>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", gap: 16, marginRight: 4 },
  badge: { position: "absolute", top: -6, right: -8, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: Colors.red, alignItems: "center", justifyContent: "center" },
  badgeText: { color: "white", fontSize: 11, fontWeight: "700" },
});
