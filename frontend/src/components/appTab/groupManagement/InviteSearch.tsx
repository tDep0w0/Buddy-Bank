import { useTheme, useThemedStyles } from "@/theme/themeContext";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, TextInput, View } from "react-native";
import { inviteGroupMember, searchInvitees, type GroupProfile } from "@/services/groupManagement";
import { Action, createGroupStyles } from "./Controls";
import { createLatestRequest } from "@/services/latestRequest";

export default function InviteSearch({ group, actor, onInvited, disabled }: {
  group: string; actor: string; onInvited: () => void; disabled: boolean;
}) {
  const styles = useThemedStyles(createGroupStyles);
  const { tokens: { colors: themeColors } } = useTheme();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GroupProfile[]>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(createLatestRequest()).current;
  useEffect(() => {
    const current = latest.start();
    setResults(undefined);
    setError("");
    setLoading(query.trim().length >= 2);
    if (query.trim().length < 2) return;
    const timer = setTimeout(() => void searchInvitees(actor, group, query.trim()).then((profiles) => {
      if (current()) setResults(profiles);
    }).catch((cause: unknown) => {
      if (current()) setError(cause instanceof Error ? cause.message : "Could not search members.");
    }).finally(() => { if (current()) setLoading(false); }), 300);
    return () => { clearTimeout(timer); latest.invalidate(); };
  }, [actor, group, query, attempt, latest]);

  const invite = async (id: string) => {
    setSending(true);
    setError("");
    try {
      await inviteGroupMember(actor, group, id);
      setResults((previous) => previous?.filter((row) => row.id !== id));
      onInvited();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not send invitation."); }
    finally { setSending(false); }
  };
  return <View style={styles.card}>
    <Text style={styles.title}>Invite people</Text>
    <TextInput style={styles.input} placeholder="Name or username (2+ characters)" placeholderTextColor={themeColors.placeholder} value={query}
      editable={!sending && !disabled} autoCapitalize="none" onChangeText={(value) => { latest.invalidate(); setResults(undefined); setQuery(value); }} />
    {loading ? <ActivityIndicator color={themeColors.primary} /> : null}
    {error ? <><Text style={styles.alert}>{error}</Text><Action label="Refresh search" onPress={() => setAttempt((value) => value + 1)} /></> : null}
    {!error && results?.length === 0 ? <Text style={styles.text}>No eligible users found.</Text> : null}
    {results?.map((result) => <View key={result.id} style={styles.row}>
      <Text style={styles.text}>{result.realname} (@{result.username})</Text>
      <Action label="Invite" disabled={sending || disabled} onPress={() => void invite(result.id)} />
    </View>)}
  </View>;
}
