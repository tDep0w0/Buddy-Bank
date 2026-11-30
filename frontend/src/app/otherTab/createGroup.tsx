import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, Text, TextInput, View } from "react-native";
import { Stack, router } from "expo-router";
import { useNavigation, usePreventRemove } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import Screen from "@/components/common/Screen";
import AccessiblePressable from "@/components/common/AccessiblePressable";
import GroupNameInput from "@/components/appTab/GroupNameInput";
import FriendsSelector from "@/components/appTab/FriendsSelector";
import { useTheme } from "@/theme/themeContext";
import { getFriends } from "@/services/friend";
import { createGroup } from "@/services/groupManagement";
import { isApiError } from "@/services/apiClient";
import { groupInviteSelection } from "@/services/groupInviteSelection";
import { useReviewActor, reviewStore } from "@/services/reviewStore";

export default function CreateGroup() {
  const actor = useReviewActor();
  return <Screen edges={["left", "right", "bottom"]}>{actor ? <CreateGroupForm key={actor} userId={actor} /> : null}</Screen>;
}

function CreateGroupForm({ userId }: { userId: string }) {
  const { tokens: { colors: c, spacing, font, minHit } } = useTheme();
  const navigation = useNavigation();
  const [groupName, setGroupName] = useState("");
  const [friends, setFriends] = useState<Awaited<ReturnType<typeof getFriends>>>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [friendError, setFriendError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState<string>();
  const [submitError, setSubmitError] = useState("");
  const gate = useRef(false);
  const refresh = useRef<() => void>(() => {});

  useEffect(() => {
    let active = true;
    refresh.current = () => {
      setLoading(true);
      setFriendError(false);
      void getFriends(userId).then((rows) => { if (active) setFriends(rows); })
        .catch(() => { if (active) setFriendError(true); })
        .finally(() => { if (active) setLoading(false); });
    };
    refresh.current();
    return () => { active = false; refresh.current = () => {}; };
  }, [userId]);

  usePreventRemove(!created && (submitting || !!groupName.trim() || selectedIds.length > 0), ({ data }) => {
    if (!gate.current) Alert.alert("Discard this group?", "No group or invitations will be created.", [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => navigation.dispatch(data.action) },
    ]);
  });
  useEffect(() => {
    if (created && reviewStore.getActor() === userId) router.replace({ pathname: "/otherTab/groupDetail", params: { id: created } });
  }, [created, userId]);

  const { selected, available } = useMemo(() => groupInviteSelection(friends, selectedIds, search), [friends, selectedIds, search]);
  const toggleFriend = useCallback((id: string) => {
    if (!gate.current) setSelectedIds((ids) => ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id]);
  }, []);
  const name = groupName.trim();
  const canCreate = name.length > 0 && name.length <= 80 && !submitting && !created;
  const handleCreate = async () => {
    if (!canCreate || gate.current || reviewStore.getActor() !== userId) return;
    gate.current = true;
    setSubmitting(true);
    setSubmitError("");
    try {
      const { id } = await createGroup(userId, name, selectedIds);
      if (reviewStore.getActor() === userId) setCreated(id);
    } catch (error) {
      if (reviewStore.getActor() === userId) {
        setSubmitError(isApiError(error) && (error.status === 0 || error.status >= 500)
          ? "Could not confirm creation. Check Groups before trying again to avoid duplicates."
          : error instanceof Error ? error.message : "Unable to create group. Try again.");
      }
      gate.current = false;
      setSubmitting(false);
    }
  };
  return <>
    <Stack.Screen options={{ headerBackVisible: false, headerLeft: () => <Pressable accessibilityRole="button" accessibilityLabel="Cancel creation" disabled={submitting} onPress={() => router.dismissTo("/appTab/groupTab")} style={{ minWidth: minHit, minHeight: minHit, justifyContent: "center" }}><Text style={{ color: submitting ? c.muted : c.primary, fontSize: font.body }}>Cancel</Text></Pressable>, headerRight: () => <Pressable accessibilityRole="button" accessibilityLabel={submitting ? "Creating group" : "Create group"} accessibilityState={{ disabled: !canCreate, busy: submitting }} disabled={!canCreate} onPress={handleCreate} style={{ minWidth: minHit, minHeight: minHit, justifyContent: "center" }}><Text style={{ color: canCreate ? c.primary : c.muted, fontSize: font.body, fontWeight: "600" }}>{submitting ? "Creating…" : "Create"}</Text></Pressable> }} />
    <FriendsSelector friends={available} selected={selected} onToggle={toggleFriend} disabled={submitting}
      emptyLabel={loading ? "Loading friends…" : friendError ? "Friends unavailable." : search.trim() ? "No matching friends." : "No friends to invite yet."}
      header={<View style={{ gap: spacing.sm, marginBottom: spacing.md }}>
        <GroupNameInput value={groupName} onChange={setGroupName} editable={!submitting} />
        {name.length > 80 ? <Text accessibilityRole="alert" style={{ color: c.danger }}>Use 80 characters or fewer.</Text> : null}
        {submitError ? <Text accessibilityRole="alert" style={{ color: c.danger }}>{submitError}</Text> : null}
        <Text style={{ color: c.muted, fontSize: font.secondary }}>Only you join immediately. Selected friends receive invitations.</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md, borderRadius: 12, backgroundColor: c.input }}>
          <Ionicons name="search-outline" size={19} color={c.muted} />
          <TextInput accessibilityLabel="Search friends" placeholder="Search friends" placeholderTextColor={c.placeholder} value={search} onChangeText={setSearch} returnKeyType="search" style={{ flex: 1, minHeight: minHit, color: c.text, fontSize: font.body }} />
        </View>
        {friendError ? <AccessiblePressable label="Retry friends" variant="secondary" disabled={submitting} onPress={() => refresh.current()} /> : null}
      </View>} />
  </>;
}
