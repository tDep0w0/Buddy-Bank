import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { router } from "expo-router";
import FriendRow from "@/components/appTab/FriendRow";
import { getFriendFinancialSummary, type FriendFinancialSummary } from "@/services/friend";
import { createLatestRequest } from "@/services/latestRequest";
import { useReviewActor } from "@/services/reviewStore";

export default function FriendsScreen() {
  const styles = useThemedStyles(createStyles);
  const actor = useReviewActor();
  if (!actor) return <View style={styles.container}><Text style={styles.message}>Sign in to view your friends.</Text></View>;
  return <FriendsList key={actor} actor={actor} />;
}

function FriendsList({ actor }: { actor: string }) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [search, setSearch] = useState("");
  const [friends, setFriends] = useState<FriendFinancialSummary[]>();
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const latest = useRef(createLatestRequest()).current;
  const load = useCallback(async (pull = false) => {
    const current = latest.start();
    setRefreshing(pull);
    setError("");
    try {
      const results = await getFriendFinancialSummary(actor);
      if (current()) setFriends(results);
    } catch (cause) {
      if (current()) setError(cause instanceof Error ? cause.message : "Unable to load friends.");
    } finally {
      if (current()) setRefreshing(false);
    }
  }, [actor, latest]);
  useFocusEffect(useCallback(() => {
    void load();
    return () => latest.invalidate();
  }, [load, latest]));

  const query = search.trim().toLowerCase();
  const filtered = useMemo(() => (friends ?? []).filter((friend) =>
    friend.realname.toLowerCase().includes(query) || friend.username.toLowerCase().includes(query)), [friends, query]);

  return <View style={styles.container}>
    <TextInput value={search} onChangeText={setSearch} accessibilityLabel="Search friends"
      placeholder="Search by name or username" placeholderTextColor={themeColors.placeholder} style={styles.search} returnKeyType="search" />
    {error ? <View><Text accessibilityRole="alert" style={styles.message}>{error}</Text>
      <Pressable accessibilityRole="button" onPress={() => void load()}><Text style={styles.retry}>Retry</Text></Pressable></View> : null}
    {friends ? <FlatList
      data={filtered} keyExtractor={(friend) => friend.id}
      renderItem={({ item }) => <FriendRow
        friend={item}
        onPress={() => router.push({ pathname: "/otherTab/friendDetail", params: { id: item.id } })}
      />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={themeColors.primary} />}
      ListEmptyComponent={<Text style={styles.message}>{query ? "No matching friends." : "No friends yet. Add a friend to see balances from shared groups."}</Text>}
    /> : !error ? <ActivityIndicator color={themeColors.primary} /> : null}
  </View>;
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: themeColors.background, padding: 16 },
  search: { backgroundColor: themeColors.surface, padding: 16, borderRadius: 12, color: themeColors.text, marginBottom: 16, fontSize: 16 },
  message: { color: themeColors.muted, textAlign: "center", padding: 12 },
  retry: { color: themeColors.primary, fontWeight: "700", textAlign: "center", padding: 12 },
});
