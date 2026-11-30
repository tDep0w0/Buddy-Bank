import { useTheme, useThemedStyles } from "@/theme/themeContext";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Image, RefreshControl, ScrollView, Text, View } from "react-native";
import { router, Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Action, confirmAction, createGroupStyles } from "@/components/appTab/groupManagement/Controls";
import SettingsEditor from "@/components/appTab/groupManagement/SettingsEditor";
import InviteSearch from "@/components/appTab/groupManagement/InviteSearch";
import { changeGroupRole, getManagement, groupAction, groupPermissions, removeGroupMember, resolveInvitation, type GroupManagement } from "@/services/groupManagement";
import { createLatestRequest } from "@/services/latestRequest";
import { reviewStore, useReviewActor } from "@/services/reviewStore";

export default function GroupMembersScreen() {
  const styles = useThemedStyles(createGroupStyles);
  const { id, edit } = useLocalSearchParams<{ id?: string; edit?: string }>();
  const actor = useReviewActor();
  if (!actor || typeof id !== "string") return <View style={[styles.screen, styles.content]}><Text style={styles.text}>Sign in and select a group.</Text></View>;
  return <GroupMembers key={`${actor}:${id}`} actor={actor} id={id} startEditing={edit === "1"} />;
}

function GroupMembers({ actor, id, startEditing }: { actor: string; id: string; startEditing: boolean }) {
  const styles = useThemedStyles(createGroupStyles);
  const { tokens: { colors: themeColors } } = useTheme();
  const [group, setGroup] = useState<GroupManagement>();
  const [editing, setEditing] = useState(startEditing);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const gate = useRef(false);
  const latest = useRef(createLatestRequest()).current;
  const load = useCallback(async (pull = false) => {
    const current = latest.start();
    setRefreshing(pull);
    setError("");
    try {
      const state = await getManagement(actor, id);
      if (current()) {
        setGroup(state);
        if (!groupPermissions(state.role, !!state.archived_at).manage) setEditing(false);
      }
      return state;
    } catch (cause) {
      if (current()) {
        setGroup(undefined);
        setEditing(false);
        setError(cause instanceof Error ? cause.message : "Unable to load group members.");
      }
    } finally { if (current()) setRefreshing(false); }
  }, [actor, id, latest]);
  useFocusEffect(useCallback(() => {
    void load();
    return () => latest.invalidate();
  }, [load, latest]));

  const run = async (action: () => Promise<void>, success: string, leave = false) => {
    if (gate.current || reviewStore.getActor() !== actor) return;
    gate.current = true;
    setBusy(true);
    setError("");
    setInfo("");
    try {
      await action();
      if (reviewStore.getActor() !== actor) return;
      if (leave) { router.dismissTo("/appTab/groupTab"); return; }
      setInfo(success);
      await load();
    } catch (cause) {
      await load();
      setError(cause instanceof Error ? cause.message : "Unable to complete the action.");
    } finally { gate.current = false; setBusy(false); }
  };
  const confirm = (title: string, body: string, label: string, action: () => Promise<void>, success: string, leave?: boolean) =>
    confirmAction(title, body, label, () => void run(action, success, leave));
  const archived = !!group?.archived_at;
  const p = group ? groupPermissions(group.role, archived) : null;
  return <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={themeColors.primary} />}>
    <Stack.Screen options={{ title: "Group Members", headerShown: true, headerTintColor: themeColors.primary, headerStyle: { backgroundColor: themeColors.background } }} />
    {error ? <View style={styles.card}><Text accessibilityRole="alert" style={styles.alert}>{error}</Text><Action label="Refresh group" onPress={() => void load()} /></View> : null}
    {info ? <Text accessibilityLiveRegion="polite" style={styles.success}>{info}</Text> : null}
    {!group && !error ? <ActivityIndicator color={themeColors.primary} /> : null}
    {group && p ? <>
      <Text style={styles.title}>{group.name} · {archived ? "Archived" : "Active"}</Text>
      {!group.owner_id ? <Text style={styles.text}>Legacy ownership is unresolved. Owner actions are unavailable until verified by support.</Text> : null}
      <View style={styles.row}>
        {p.manage && !editing ? <Action label="Edit group settings" disabled={busy} onPress={() => setEditing(true)} /> : null}
        {p.leave ? <Action label="Leave group" disabled={busy || editing} danger onPress={() => confirm("Leave group?", "You will lose group access. Your financial history will remain in the group.", "Leave", () => groupAction(actor, id, "leave"), "Left group", true)} /> : null}
        {p.archive ? <Action label={archived ? "Restore group" : "Archive group"} disabled={busy || editing} onPress={() => confirm(
          archived ? "Restore group?" : "Archive group?", archived ? "Members can resume ordinary activity. Cancelled invitations are not restored."
            : "All obligations must be settled. History remains readable and pending invitations are cancelled.",
          archived ? "Restore" : "Archive", () => groupAction(actor, id, archived ? "restore" : "archive"), archived ? "Group restored." : "Group archived.",
        )} /> : null}
      </View>
      {editing ? <SettingsEditor group={group} actor={actor} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); setInfo("Group settings saved."); void load(); }} /> : null}
      <Text style={styles.title}>Members</Text>
      {group.members.length === 0 ? <Text style={styles.text}>No members to display.</Text> : null}
      {group.members.map((member) => {
        const name = member.realname.trim() || member.username;
        const canChange = p.assign && member.active && member.id !== actor && member.role !== "owner";
        return <View key={member.id} style={styles.card}>
          <View style={styles.row}>
            <Image accessibilityLabel={`${name} avatar`} style={styles.avatar} source={member.image_url && /^https?:\/\//.test(member.image_url)
              ? { uri: member.image_url } : require("../../../assets/images/default_ava.jpg")} />
            <View><Text style={styles.title}>{name}{member.id === actor ? " (you)" : ""}</Text>
              <Text style={styles.text}>{member.role.toUpperCase()} · {member.active ? "Active" : "Inactive"} · Balance USD {member.balance}</Text></View>
          </View>
          {member.id !== actor ? <View style={styles.row}>
            {canChange ? <>
              <Action disabled={busy || editing} label={member.role === "admin" ? "Make member" : "Make admin"} onPress={() => confirm(
                `Change ${name}'s role?`, member.role === "admin" ? "Their pending invitations will be cancelled." : "This grants access to settings and ordinary membership management.", "Change role",
                () => changeGroupRole(actor, id, member.id, member.role === "admin" ? "member" : "admin"), "Member role updated.",
              )} />
              <Action disabled={busy || editing} label="Transfer ownership" onPress={() => confirm("Transfer ownership?", `${name} becomes the only owner. You become an admin.`, "Transfer", () => groupAction(actor, id, "transfer-ownership", member.id), "Ownership transferred.")} />
            </> : null}
            {p.canRemove(member.role, member.active) ? <Action disabled={busy || editing} danger label="Remove" onPress={() => confirm("Remove member?", `${name} loses group access. Historical expenses and payments are preserved.`, "Remove", () => removeGroupMember(actor, id, member.id), "Member removed.")} /> : null}
          </View> : null}
        </View>;
      })}
      {p.manage ? <InviteSearch actor={actor} group={id} disabled={busy || editing} onInvited={() => { setInfo("Invitation sent."); void load(); }} /> : null}
      {group.role !== "member" ? <>
        <Text style={styles.title}>Outgoing invitations</Text>
        {!group.invitations.length ? <Text style={styles.text}>No invitations sent.</Text> : null}
        {group.invitations.map((invite) => <View key={invite.id} style={styles.card}>
          <Text style={styles.title}>{invite.invitee_name}</Text>
          <Text style={styles.text}>{invite.status.toUpperCase()} · Invited by {invite.inviter_name}</Text>
          {p.manage && invite.status === "pending" ? <Action disabled={busy || editing} label="Cancel invitation" onPress={() => confirm("Cancel invitation?", "The recipient will no longer be able to join using this invitation.", "Cancel invitation", () => resolveInvitation(actor, invite, "cancel"), "Invitation cancelled.")} /> : null}
        </View>)}
      </> : null}
    </> : null}
  </ScrollView>;
}
