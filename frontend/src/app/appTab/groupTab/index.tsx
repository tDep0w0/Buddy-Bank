import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
// app/appTab/groupTab/index.tsx
import React, { useCallback, useRef, useState } from "react";
import { View, Text, TextInput, StyleSheet, ActivityIndicator, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { router } from "expo-router";

import AddGroupsButton from "@/components/appTab/AddGroupsButton";
import AccessiblePressable from "@/components/common/AccessiblePressable";
import GroupScreenExpanButton from "@/components/appTab/GroupScreenExpandButton";

import { getGroups } from "@/services/group";
import { createLatestRequest } from "@/services/latestRequest";
import { useReviewActor } from "@/services/reviewStore";
import { formatCents, parseStoredMoneyToCents } from "@/services/money";

type GroupListItem = {
  id: string;
  name: string;
  status: "You are owed" | "You owe" | "Settled up";
  amount?: string;
  type: "group";
  image_url?: string | null;
  archived_at: string | null;
};

export default function GroupTab() {
  const styles = useThemedStyles(createStyles);
  const actor = useReviewActor();
  if (!actor) return <View style={styles.container}><Pressable onPress={() => router.replace("/authTab/login")}><Text style={styles.retry}>Sign in to view groups</Text></Pressable></View>;
  return <GroupList key={actor} userId={actor} />;
}

function GroupList({ userId }: { userId: string }) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const hasLoadedRef = useRef(false);
  const [groups, setGroups] = useState<GroupListItem[]>([]);
  const [error, setError] = useState("");
  const [archived, setArchived] = useState(false);
  const latest = useRef(createLatestRequest()).current;

  const mapToUi = useCallback((rows: Awaited<ReturnType<typeof getGroups>>): GroupListItem[] => {
    return rows.map((r) => {
      const cents = parseStoredMoneyToCents(String(r.balance));
      return { ...r, status: cents > 0 ? "You are owed" : cents < 0 ? "You owe" : "Settled up", amount: formatCents(Math.abs(cents)), type: "group" };
    });
  }, []);

  const fetchGroups = useCallback(async (pull = false) => {
    if (!userId) return;
    const isLatest = latest.start();
    setError("");
    setLoading(!hasLoadedRef.current && !pull);
    setUpdating(hasLoadedRef.current && !pull);
    setRefreshing(pull);
    try {
      const rows = await getGroups(userId, search);
      if (!isLatest()) return;
      hasLoadedRef.current = true;
      setGroups(mapToUi(rows));
    } catch {
      if (isLatest()) setError("Unable to load groups. Check your connection and try again.");
    } finally {
      if (isLatest()) {
        setLoading(false);
        setUpdating(false);
        setRefreshing(false);
      }
    }
  }, [userId, search, mapToUi, latest]);

  // One loader for initial mount, query changes and refocus. Keeping the
  // existing rows visible on silent refreshes avoids the list flicker.
  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      const timer = setTimeout(() => void fetchGroups(), search ? 300 : 0);
      return () => { clearTimeout(timer); latest.invalidate(); };
    }, [userId, search, fetchGroups, latest])
  );
  const shown = groups.filter((group) => !!group.archived_at === archived);

  return (
    <View style={styles.container}>
      <View style={styles.searchField}>
        <Ionicons
          name="search"
          size={20}
          color={themeColors.muted}
        />
        <TextInput
          accessibilityLabel="Search groups"
          placeholder="Search groups"
          placeholderTextColor={themeColors.placeholder}
          style={styles.search}
          value={search}
          onChangeText={(text) => {
            if (text === search) return;
            latest.invalidate();
            setSearch(text);
            setUpdating(hasLoadedRef.current);
            setRefreshing(false);
          }}
          returnKeyType="search"
        />
      </View>
      <View style={styles.actions}>
        {[false, true].map((value) => <AccessiblePressable key={String(value)} label={value ? "Archived" : "Active"}
          variant="secondary" selected={archived === value} onPress={() => setArchived(value)} />)}
        <AccessiblePressable label="Invitations" variant="secondary" onPress={() => router.push("/otherTab/groupInvitations")} />
      </View>

      {loading ? (
        <ActivityIndicator size="small" color={themeColors.primary} style={{ marginTop: 16 }} />
      ) : (
        <>
          {updating ? <Text style={styles.updating}>Updating…</Text> : null}
          {error ? <Text accessibilityRole="alert" style={styles.updating}>{error}</Text> : null}
          {error && userId ? <Pressable onPress={() => void fetchGroups()}><Text style={styles.retry}>Retry</Text></Pressable> : null}
          {!error && !updating && !shown.length ? <Text style={styles.updating}>{search.trim() ? "No matching groups." : archived ? "No archived groups." : "No active groups."}</Text> : null}
          <GroupScreenExpanButton
            groups={shown}
            refreshing={refreshing}
            onRefresh={() => fetchGroups(true)}
          />
        </>
      )}

      <AddGroupsButton onPress={() => router.push("/otherTab/createGroup")} />
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: themeColors.background,
    padding: 16,
  },
  search: {
    flex: 1, minWidth: 0, minHeight: 44, paddingVertical: 8, fontSize: 15,
    color: themeColors.text,
  },
  searchField: { backgroundColor: themeColors.input, borderRadius: 12, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 },
  updating: {
    color: themeColors.muted,
    fontSize: 12,
    marginBottom: 6,
  },
  retry: { color: themeColors.primary, paddingVertical: 8 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
});
