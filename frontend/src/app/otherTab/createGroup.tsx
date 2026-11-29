import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  TextInput,
  StyleSheet,
  Text,
  Pressable,
  ActivityIndicator,
  Alert,
} from "react-native";
import { Stack, router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import GroupNameInput from "@/components/appTab/GroupNameInput";
import FriendsSelector, {
  SelectableFriend,
} from "@/components/appTab/FriendsSelector";
import { getFriends } from "@/services/friend";
import { createGroup } from "@/services/groupManagement";
import { useReviewActor, reviewStore } from "@/services/reviewStore";

export default function CreateGroup() {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const actor = useReviewActor();
  if (!actor) return <View style={styles.container}><Text style={{ color: themeColors.text }}>Sign in to create a group.</Text></View>;
  return <CreateGroupForm key={actor} userId={actor} />;
}

const CreateGroupForm = ({ userId }: { userId: string }) => {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [groupName, setGroupName] = useState<string>("");
  const [friends, setFriends] = useState<SelectableFriend[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [loadingFriends, setLoadingFriends] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let mounted = true;
    (async () => {
      try {
        setLoadingFriends(true);
        const rows = await getFriends(userId);
        if (!mounted) return;
        const mapped: SelectableFriend[] = rows.map((f: any) => ({
          id: f.id,
          name: f.realname?.trim() ? f.realname : f.username,
          image_url: f.image_url ?? null,
        }));
        setFriends(mapped);
      } catch (e: any) {
        Alert.alert(
          "Unable to load friends",
          e?.message ?? "An error has occurred.",
        );
      } finally {
        if (mounted) setLoadingFriends(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [userId]);

  const filteredFriends = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return friends;
    return friends.filter((f) => f.name.toLowerCase().includes(q));
  }, [friends, search]);

  const toggleFriend = useCallback((id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }, []);

  const handleCreate = useCallback(async () => {
    if (!userId || submitting) return;
    if (!groupName.trim()) {
      Alert.alert("Group name required", "Please enter a group name.");
      return;
    }

    setSubmitting(true);
    try {
      const { id: groupId } = await createGroup(userId, groupName.trim(), selectedIds);
      if (reviewStore.getActor() !== userId) return;
      router.replace({
        pathname: "/otherTab/groupDetail",
        params: { id: String(groupId) },
      });
    } catch (e: any) {
      Alert.alert(
        "Unable to create group",
        e?.message ?? "An error has occurred.",
      );
      setSubmitting(false);
    }
  }, [userId, submitting, groupName, selectedIds]);

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={handleCreate} disabled={submitting}>
              <Text
                style={{
                  color: submitting ? themeColors.muted : themeColors.primary,
                  fontSize: 18,
                  fontWeight: "600",
                }}
              >
                {submitting ? "Creating..." : "Create"}
              </Text>
            </Pressable>
          ),
        }}
      />

      <View style={styles.header}>
        <GroupNameInput value={groupName} onChange={setGroupName} />
      </View>
      <Text style={{ color: themeColors.muted, padding: 12 }}>Selected friends will receive invitations. Only you join immediately.</Text>

      <View style={{ position: "relative", width: "90%", height: 75 }}>
        <Ionicons
          name="search"
          size={24}
          color={themeColors.muted}
          style={{ position: "absolute", top: "22%", left: 16, zIndex: 1 }}
        />
        <TextInput
          placeholder="Search friend by name"
          placeholderTextColor={themeColors.placeholder}
          style={styles.search}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {loadingFriends ? (
        <ActivityIndicator color={themeColors.primary} style={{ marginTop: 16 }} />
      ) : (
        <FriendsSelector
          friends={filteredFriends}
          selectedIds={selectedIds}
          onToggle={toggleFriend}
          loading={loadingFriends}
        />
      )}
    </View>
  );
};

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: themeColors.background,
    flexDirection: "column",
    alignItems: "center",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 18,
    width: "95%",
    justifyContent: "center",
  },
  search: {
    borderWidth: 1,
    borderColor: themeColors.muted,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 18,
    fontSize: 18,
    fontWeight: "400",
    color: themeColors.text,
    paddingLeft: "13%",
  },
});
