// app/appTab/groupTab/index.tsx
import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, TextInput, StyleSheet, ActivityIndicator, Pressable } from "react-native";
import { Colors } from "../../../constants/colors";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { router } from "expo-router";

import AddGroupsButton from "@/components/appTab/AddGroupsButton";
import GroupScreenExpanButton from "@/components/appTab/GroupScreenExpandButton";

import { supabase } from '@/services/supabase';
import { getGroups } from "@/services/group";
import { createLatestRequest } from "@/services/latestRequest";

type GroupListItem = {
  id: string;
  name: string;
  status: "You are owed" | "You owe" | "Settled up";
  amount?: number;
  type: "group";
  image_url?: string | null;
};

export default function GroupTab() {
  const [userId, setUserId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const hasLoadedRef = useRef(false);
  const [groups, setGroups] = useState<GroupListItem[]>([]);
  const [error, setError] = useState("");
  const latest = useRef(createLatestRequest()).current;

  useEffect(() => {
    let mounted = true;
    (async () => {
      const { data, error } = await supabase.auth.getUser();
      if (!mounted) return;
      if (error) {
        if (!data.user) { router.replace("/authTab/login"); return; }
        setError("Unable to check your session. Please sign in again.");
        setLoading(false);
        return;
      }

      const uid = data.user?.id ?? null;
      setUserId(uid);

      if (!uid) {
        // If not logged in (no session), redirect to login (or let the global listener handle it)
        router.replace("/authTab/login");
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const mapToUi = useCallback((rows: { id: string; name: string; image_url?: string | null; balance: number }[]): GroupListItem[] => {
    return rows.map((r) => {
      if (r.balance > 0) {
        return { id: r.id, name: r.name, image_url: r.image_url ?? null, status: "You are owed", amount: r.balance, type: "group" };
      }
      if (r.balance < 0) {
        return { id: r.id, name: r.name, image_url: r.image_url ?? null, status: "You owe", amount: Math.abs(r.balance), type: "group" };
      }
      return { id: r.id, name: r.name, image_url: r.image_url ?? null, status: "Settled up", type: "group" };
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

      {loading ? (
        <ActivityIndicator size="small" color={Colors.primary} style={{ marginTop: 16 }} />
      ) : (
        <>
          {updating ? <Text style={styles.updating}>Updating…</Text> : null}
          {error ? <Text accessibilityRole="alert" style={styles.updating}>{error}</Text> : null}
          {error && userId ? <Pressable onPress={() => void fetchGroups()}><Text style={styles.retry}>Retry</Text></Pressable> : null}
          {!error && !updating && search.trim() && !groups.length ? <Text style={styles.updating}>No matching groups.</Text> : null}
          <GroupScreenExpanButton
            groups={groups}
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
});
