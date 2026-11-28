// app/appTab/groupTab/index.tsx
import React, { useCallback, useRef, useState } from "react";
import { View, Text, TextInput, StyleSheet, ActivityIndicator, Pressable } from "react-native";
import { Colors } from "../../../constants/colors";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { router } from "expo-router";

import AddGroupsButton from "@/components/appTab/AddGroupsButton";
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
  const actor = useReviewActor();
  if (!actor) return <View style={styles.container}><Pressable onPress={() => router.replace("/authTab/login")}><Text style={styles.retry}>Sign in to view groups</Text></Pressable></View>;
  return <GroupList key={actor} userId={actor} />;
}

function GroupList({ userId }: { userId: string }) {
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
      <View style={{ position: "relative", width: "100%", height: 75 }}>
        <Ionicons
          name="search"
          size={24}
          color={Colors.textGray}
          style={{ position: "absolute", top: "22%", left: 16, zIndex: 1 }}
        />
        <TextInput
          placeholder="Search your group..."
          placeholderTextColor={Colors.textGray}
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
      <View style={styles.separatorLine} />
      <View style={styles.actions}>
        {[false, true].map((value) => <Pressable key={String(value)} accessibilityRole="button"
          accessibilityState={{ selected: archived === value }} onPress={() => setArchived(value)}>
          <Text style={archived === value ? styles.retry : styles.updating}>{value ? "Archived" : "Active"}</Text>
        </Pressable>)}
        <Pressable onPress={() => router.push("/otherTab/groupInvitations")}><Text style={styles.retry}>Invitations</Text></Pressable>
      </View>

      {loading ? (
        <ActivityIndicator size="small" color={Colors.primary} style={{ marginTop: 16 }} />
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

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    padding: 16,
  },
  search: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 16,
    fontSize: 16,
    fontWeight: "500",
    color: "white",
    marginBottom: 18,
    marginTop: 2,
    paddingLeft: "12%",
  },
  separatorLine: {
    width: "100%",
    height: 1,
    backgroundColor: Colors.textGray,
    marginBottom: 18,
  },
  updating: {
    color: Colors.textGray,
    fontSize: 12,
    marginBottom: 6,
  },
  retry: { color: Colors.primary, paddingVertical: 8 },
  actions: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
});
