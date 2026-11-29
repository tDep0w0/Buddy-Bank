import { useTheme, useThemedStyles } from "@/theme/themeContext";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, Text, View } from "react-native";
import { router, Stack, useFocusEffect } from "expo-router";
import { Action, confirmAction, createGroupStyles } from "@/components/appTab/groupManagement/Controls";
import { getIncomingInvites, resolveInvitation, type Invitation } from "@/services/groupManagement";
import { createLatestRequest } from "@/services/latestRequest";
import { reviewStore, useReviewActor } from "@/services/reviewStore";

export default function GroupInvitations() {
  const styles = useThemedStyles(createGroupStyles);
  const actor = useReviewActor();
  if (!actor) return <View style={[styles.screen, styles.content]}><Text style={styles.text}>Sign in to view invitations.</Text></View>;
  return <Inbox key={actor} actor={actor} />;
}

function Inbox({ actor }: { actor: string }) {
  const styles = useThemedStyles(createGroupStyles);
  const { tokens: { colors: themeColors } } = useTheme();
  const [invitations, setInvitations] = useState<Invitation[]>();
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const latest = useRef(createLatestRequest()).current;
  const load = useCallback(async (pull = false) => {
    const current = latest.start();
    setRefreshing(pull);
    setError("");
    try {
      const inbox = await getIncomingInvites(actor);
      if (current()) setInvitations(inbox);
    } catch (cause) {
      if (current()) setError(cause instanceof Error ? cause.message : "Could not load invitations.");
    } finally { if (current()) setRefreshing(false); }
  }, [actor, latest]);
  useFocusEffect(useCallback(() => { void load(); return () => latest.invalidate(); }, [load, latest]));

  const decide = async (invite: Invitation, action: "accept" | "decline") => {
    setBusy(true);
    setError("");
    try {
      await resolveInvitation(actor, invite, action);
      if (reviewStore.getActor() !== actor) return;
      setInvitations((list) => list?.filter((item) => item.id !== invite.id));
      if (action === "accept") router.replace({ pathname: "/otherTab/groupDetail", params: { id: invite.group_id } });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update invitation."); }
    finally { setBusy(false); }
  };
  return <ScrollView style={styles.screen} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={themeColors.primary} />}>
    <Stack.Screen options={{ title: "Group Invitations", headerShown: true, headerTintColor: themeColors.primary, headerStyle: { backgroundColor: themeColors.background } }} />
    {error ? <><Text style={styles.alert} accessibilityRole="alert">{error}</Text><Action label="Refresh invitations" onPress={() => void load()} /></> : null}
    {!error && !invitations ? <ActivityIndicator color={themeColors.primary} /> : null}
    {invitations?.length === 0 ? <Text style={styles.text}>No pending invitations.</Text> : null}
    {invitations?.map((invite) => <View key={invite.id} style={styles.card}>
      <Text style={styles.title}>{invite.group_name}</Text>
      <Text style={styles.text}>Invited by {invite.inviter_name}</Text>
      <View style={styles.row}>
        <Action label="Accept" disabled={busy} onPress={() => void decide(invite, "accept")} />
        <Action label="Decline" disabled={busy} onPress={() => confirmAction("Decline invitation?", "You can join later if invited again.", "Decline", () => void decide(invite, "decline"))} />
      </View>
    </View>)}
  </ScrollView>;
}
