import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import { Stack, useRouter } from "expo-router";
import { useCallback, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useStackOptions } from "@/theme/navigation";
import { friendBadgeStore, refreshFriendBadge, useFriendBadge } from "@/services/friend";
import { createLatestRequest } from "@/services/latestRequest";
import { useReviewActor } from "@/services/reviewStore";

export default function Layout() {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const options = useStackOptions();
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
    <Stack screenOptions={options}>
      <Stack.Screen
        name="index"
        options={{
          headerShown: true,
          title: "Friends",
          headerRight: () => (
            <View style={styles.actions}>
              <Pressable
                style={styles.iconButton}
                accessibilityRole="button"
                accessibilityLabel={`Friend requests${badge ? `, ${badge} pending` : ""}`}
                onPress={() => router.push("/appTab/friendsTab/requests")}
              >
                <Ionicons name="notifications-outline" size={22} color={themeColors.primary} />
                {badge > 0 ? <View style={styles.badge}><Text style={styles.badgeText}>{badge > 9 ? "9+" : badge}</Text></View> : null}
              </Pressable>
              <Pressable style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Add a friend" onPress={() => router.push("/appTab/friendsTab/add")}>
                <Ionicons name="person-add-outline" size={22} color={themeColors.primary} />
              </Pressable>
            </View>
          ),
        }}
      />
      <Stack.Screen name="requests" options={{ title: "Friend Requests" }} />
      <Stack.Screen name="add" options={{ title: "Add Friends" }} />
    </Stack>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  actions: { flexDirection: "row", gap: 0 },
  iconButton: { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: 1, right: 0, minWidth: 18, minHeight: 18, paddingHorizontal: 3, borderRadius: 9, backgroundColor: themeColors.secondary, alignItems: "center", justifyContent: "center" },
  badgeText: { color: themeColors.danger, fontSize: 11, fontWeight: "700" },
});
