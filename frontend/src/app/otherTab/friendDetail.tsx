import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";
import ActivityList from "@/components/appTab/activity/ActivityList";
import type { ActivityRead } from "@/services/activity";
import {
  createDirectContext,
  getFriendDetail,
  getFriendshipStatus,
  removeFriend,
  type FriendDetail,
} from "@/services/friend";
import {
  getFriendActivity,
  getPaymentReports,
  pendingReportCents,
  type PaymentReportItem,
} from "@/services/finance";
import { createLatestRequest } from "@/services/latestRequest";
import { formatCents, parseStoredMoneyToCents } from "@/services/money";
import { reviewStore, useReviewActor } from "@/services/reviewStore";

export default function FriendDetailScreen() {
  const styles = useThemedStyles(createStyles);
  const { id } = useLocalSearchParams<{ id?: string }>();
  const actor = useReviewActor();
  if (!actor || typeof id !== "string") {
    return <View style={styles.centered}><Text style={styles.error}>Sign in and select a friend.</Text></View>;
  }
  return <FriendDetailView key={`${actor}:${id}`} friendId={id} actor={actor} />;
}

function FriendDetailView({ friendId, actor }: { friendId: string; actor: string }) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [detail, setDetail] = useState<FriendDetail | null>(null);
  const [activity, setActivity] = useState<ActivityRead[]>([]);
  const [reports, setReports] = useState<PaymentReportItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [activityError, setActivityError] = useState("");
  const [busy, setBusy] = useState(false);
  const latest = useRef(createLatestRequest()).current;

  const load = useCallback(async (pull = false) => {
    const current = latest.start();
    setError("");
    setActivityError("");
    if (pull) setRefreshing(true);
    else setLoading(true);
    try {
      const [result, events, incoming, outgoing] = await Promise.all([
        getFriendDetail(friendId, actor),
        getFriendActivity(friendId, actor, { limit: 20 }).catch((cause: unknown) => {
          if (current()) setActivityError(cause instanceof Error ? cause.message : "Unable to load activity.");
          return [] as ActivityRead[];
        }),
        getPaymentReports("incoming", actor).catch(() => null),
        getPaymentReports("outgoing", actor).catch(() => null),
      ]);
      if (!current() || reviewStore.getActor() !== actor) return;
      setDetail(result);
      setActivity(events);
      setReports(incoming && outgoing ? [...incoming, ...outgoing] : null);
    } catch (cause) {
      if (!current() || reviewStore.getActor() !== actor) return;
      const message = cause instanceof Error ? cause.message : "Unable to load this friend.";
      if (message.includes("not friends")) {
        void getFriendshipStatus(friendId, actor).then(({ friend }) => {
          if (current() && reviewStore.getActor() === actor) setError(`You are not friends with ${friend.realname || friend.username}.`);
        }).catch(() => {
          if (current() && reviewStore.getActor() === actor) setError("You are not friends with this user.");
        });
      } else {
        setError(message);
      }
    } finally {
      if (current()) { setLoading(false); setRefreshing(false); }
    }
  }, [actor, friendId, latest]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => latest.invalidate();
  }, [load, latest]));

  const startDirectExpense = () => {
    if (busy) return;
    setBusy(true);
    setError("");
    void createDirectContext(friendId, actor).then((context) => {
      router.push({
        pathname: "/otherTab/addExpense",
        params: { groupId: context.id, directContext: "1" },
      });
    }).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : "Unable to open a direct expense.");
    }).finally(() => setBusy(false));
  };

  const confirmRemove = () => {
    if (busy) return;
    Alert.alert(
      "Remove friend?",
      "Shared group history stays intact. This only ends the friendship.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => {
            setBusy(true);
            void removeFriend(friendId, actor).then(() => {
              router.back();
            }).catch((cause: unknown) => {
              setError(cause instanceof Error ? cause.message : "Unable to remove this friend.");
              setBusy(false);
            });
          },
        },
      ],
    );
  };

  if (loading) return <View style={styles.centered}><ActivityIndicator color={themeColors.primary} size="large" /></View>;
  if (error || !detail) return <View style={styles.centered}>
    <Text accessibilityRole="alert" style={styles.error}>{error || "Friend details are unavailable."}</Text>
    <TouchableOpacity accessibilityRole="button" style={styles.retryButton} onPress={() => void load()}>
      <Text style={styles.retryText}>Retry</Text>
    </TouchableOpacity>
  </View>;

  const person = detail.friend;
  const name = person.realname.trim() || person.username;
  const uri = person.image_url?.startsWith("https://") ? person.image_url : null;
  let netCents = 0;
  try { netCents = parseStoredMoneyToCents(detail.net); }
  catch { netCents = 0; }
  const netLabel = netCents === 0 ? "Settled up" : netCents > 0 ? `You are owed $${formatCents(netCents)}` : `You owe $${formatCents(Math.abs(netCents))}`;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={themeColors.primary} />}
    >
      <View style={styles.profile}>
        {uri ? <Image source={{ uri }} style={styles.avatar} /> : (
          <View style={styles.avatar}><Text style={styles.avatarText}>{name.charAt(0).toUpperCase()}</Text></View>
        )}
        <View style={styles.profileInfo}>
          <Text style={styles.title}>{name}</Text>
          <Text style={styles.muted}>@{person.username}</Text>
        </View>
      </View>

      <View style={styles.balanceCard}>
        <Text style={styles.sectionTitle}>Balances with {name}</Text>
        <Text style={styles.payable}>You owe ${detail.you_owe}</Text>
        <Text style={styles.receivable}>You are owed ${detail.owed_to_you}</Text>
        <Text style={styles.muted}>Informational net: {netLabel}. Balances are kept per group and are never netted across groups.</Text>
      </View>

      <View style={styles.actions}>
        <TouchableOpacity accessibilityRole="button" style={styles.primaryButton} disabled={busy} onPress={startDirectExpense}>
          <Text style={styles.primaryText}>{busy ? "Working…" : "Add direct expense"}</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" style={styles.removeButton} disabled={busy} onPress={confirmRemove}>
          <Text style={styles.removeText}>Remove friend</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.sectionTitle}>Shared groups</Text>
      {detail.groups.length === 0 ? <Text style={styles.muted}>You have no shared groups yet.</Text> : detail.groups.map((group) => {
        const debts = detail.debts.filter((debt) => debt.group_id === group.id);
        return (
          <TouchableOpacity
            key={group.id}
            style={styles.groupCard}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: "/otherTab/debtDetail", params: { id: group.id } })}
          >
            <Text style={styles.groupTitle}>{group.name}{group.direct ? " · Direct" : ""}{group.archived ? " · Archived" : ""}</Text>
            <Text style={styles.receivable}>You are owed ${group.owed_to_you}</Text>
            <Text style={styles.payable}>You owe ${group.you_owe}</Text>
            {debts.length ? debts.map((debt) => {
               const pendingCents = reports ? pendingReportCents(reports, group.id, debt.lender_id, debt.borrower_id) : null;
              return (
                <View style={styles.debtBlock} key={`${debt.borrower_id}:${debt.lender_id}`}>
                  <Text style={styles.debtLine}>
                    {debt.borrower_id === actor ? `You owe ${debt.lender_name}` : `${debt.borrower_name} owes you`} · ${formatCents(parseStoredMoneyToCents(debt.amount))} in this group
                  </Text>
                   {pendingCents === null ? <Text style={styles.pendingLine}>Pending reports unavailable</Text> : pendingCents > 0 ? <Text style={styles.pendingLine}>${formatCents(pendingCents)} pending confirmation · not applied to balances</Text> : null}
                  <Text style={styles.actionHint}>
                    {!group.archived && debt.can_record && debt.borrower_id === actor
                      ? "Report a payment in this group"
                      : "View group debt details"}
                  </Text>
                </View>
              );
            }) : <Text style={styles.muted}>No current debt in this group.</Text>}
          </TouchableOpacity>
        );
      })}

      <View style={styles.historySection}>
        <Text style={styles.sectionTitle}>Recent shared activity</Text>
        <ActivityList
          items={activity}
          loading={false}
          error={activityError}
          onRetry={() => void load()}
          emptyMessage="No recent shared activity."
        />
      </View>
    </ScrollView>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: themeColors.background },
  content: { padding: 16, paddingBottom: 36 },
  centered: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: themeColors.background, padding: 24 },
  error: { color: themeColors.danger, textAlign: "center", marginBottom: 16 },
  retryButton: { backgroundColor: themeColors.primary, borderRadius: 10, paddingHorizontal: 20, paddingVertical: 10 },
  retryText: { color: themeColors.onPrimary, fontWeight: "700" },
  profile: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 18 },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: themeColors.primary, alignItems: "center", justifyContent: "center" },
  avatarText: { color: themeColors.onPrimary, fontSize: 24, fontWeight: "700" },
  profileInfo: { flex: 1 },
  title: { color: themeColors.text, fontSize: 22, fontWeight: "700" },
  sectionTitle: { color: themeColors.text, fontSize: 18, fontWeight: "700", marginTop: 18, marginBottom: 10 },
  balanceCard: { backgroundColor: themeColors.surface, borderRadius: 14, padding: 16 },
  payable: { color: themeColors.danger, marginTop: 4 },
  receivable: { color: themeColors.primary, marginTop: 4 },
  muted: { color: themeColors.muted, fontSize: 13, lineHeight: 18, marginTop: 6 },
  actions: { flexDirection: "row", gap: 12, marginTop: 16 },
  primaryButton: { flex: 1, backgroundColor: themeColors.primary, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  primaryText: { color: themeColors.onPrimary, fontWeight: "700" },
  removeButton: { flex: 1, borderRadius: 12, borderWidth: 1, borderColor: themeColors.danger, paddingVertical: 12, alignItems: "center" },
  removeText: { color: themeColors.danger, fontWeight: "700" },
  groupCard: { backgroundColor: themeColors.surface, borderRadius: 12, padding: 14, marginBottom: 10 },
  groupTitle: { color: themeColors.text, fontWeight: "700", fontSize: 16 },
  debtBlock: { marginTop: 6 },
  debtLine: { color: themeColors.muted, fontSize: 13 },
  pendingLine: { color: themeColors.muted, fontSize: 12, marginTop: 3 },
  actionHint: { color: themeColors.primary, fontSize: 12, marginTop: 3 },
  historySection: { marginTop: 8 },
});
