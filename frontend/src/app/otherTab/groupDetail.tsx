import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React, { useCallback, useEffect, useLayoutEffect, useState, useRef } from "react";
import {
  View,
  Alert,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  TextInput, ScrollView, useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import AccessiblePressable from "@/components/common/AccessiblePressable";
import { router, useLocalSearchParams } from "expo-router";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import FriendScreenExpanButton, {
  GroupBalance,
} from "@/components/appTab/FriendScreenExpandButton";
import HeaderExpenses from "@/components/appTab/HeaderExpenses";
import ExpensesContent, {
  GroupExpense,
} from "@/components/appTab/ExpensesContent";
import AddExpensesButton from "@/components/appTab/AddExpenses";
import { getGroupInfo, getGroupMembers } from "@/services/group";
import { getBalances } from "@/services/balance";
import { getDebts, type OutstandingDebt } from "@/services/debt";
import {
  getPaymentReports,
  pendingReportCents,
  type PaymentReportItem,
} from "@/services/finance";
import { canReportPayment } from "@/services/settlement";
import { searchExpenses, type ExpenseFilters } from "@/services/expense";
import { DEFAULT_CATEGORIES } from "@/constants/categories";
import { formatCents, parseStoredMoneyToCents } from "@/services/money";
import { reviewStore, useReviewActor } from "@/services/reviewStore";
import { getManagement, groupAction, groupPermissions } from "@/services/groupManagement";
import { createLatestRequest } from "@/services/latestRequest";
import OccurrenceDatePicker from "@/components/appTab/addExpense/OccurrenceDatePicker";

type GroupInfo = {
  id: string;
  name: string;
  image_url: string | null;
  archived_at: string | null;
};

export default function GroupDetail() {
  const styles = useThemedStyles(createStyles);
  const { id } = useLocalSearchParams<{ id?: string }>();
  const actorId = useReviewActor();
  if (!actorId || typeof id !== "string") return <View style={styles.centered}><Text style={styles.errorText}>Sign in and select a group.</Text></View>;
  return <Detail key={`${actorId}:${id}`} groupId={id} actorId={actorId} />;
}

function Detail({ groupId, actorId }: { groupId: string; actorId: string }) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { fontScale } = useWindowDimensions();
  const navigation = useNavigation();
  const latest = useRef(createLatestRequest()).current;
  const [activeTab, setActiveTab] = useState<"expenses" | "balances" | "debts">(
    "expenses",
  );

  const [group, setGroup] = useState<GroupInfo | null>(null);
  const [userExpenseCents, setUserExpenseCents] = useState(0);
  const [totalExpenseCents, setTotalExpenseCents] = useState(0);
  const [expenses, setExpenses] = useState<GroupExpense[]>([]);
  const [members, setMembers] = useState<{id: string; name: string}[]>([]);
  const [balances, setBalances] = useState<GroupBalance[]>([]);
  const [debts, setDebts] = useState<OutstandingDebt[]>([]);
  const [debtState, setDebtState] = useState<"loading" | "ready" | "error">("loading");
  const retryDebts = useRef<() => void>(() => {});
  const [reports, setReports] = useState<PaymentReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<ExpenseFilters>({});
  const [filterPanel, setFilterPanel] = useState(false);
  const [searching, setSearching] = useState(true);
  const [searchError, setSearchError] = useState("");
  const [pages, setPages] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const filtered = Object.values(filters).some(Boolean);
  const setFilter = <K extends keyof ExpenseFilters>(key: K, value: ExpenseFilters[K]) => {
    setPages(1);
    setFilters((old) => ({ ...old, [key]: value }));
  };
  const authorized = !!group && !loading && !error;
  useEffect(() => {
    if (!authorized || activeTab !== "expenses") return;
    const controller = new AbortController();
    setSearching(true);
    setSearchError("");
    const timer = setTimeout(() => void (async () => {
      try {
        const results: GroupExpense[] = [];
        let offset: number | null = 0;
        for (let page = 0; page < pages && offset !== null; page++) {
          const result = await searchExpenses(groupId, actorId, filters, offset, controller.signal);
          if (controller.signal.aborted) return;
          results.push(...result.items);
          offset = result.next_offset;
        }
        setExpenses([...new Map(results.map((expense) => [expense.id, expense])).values()]);
        setHasMore(offset !== null);
      } catch (cause) {
        if (!controller.signal.aborted) setSearchError(cause instanceof Error ? cause.message : "Unable to load expenses.");
      } finally { if (!controller.signal.aborted) setSearching(false); }
    })(), 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [activeTab, actorId, authorized, filters, groupId, pages]);
  const archived = !!group?.archived_at;
  const pendingCents = pendingReportCents(reports, groupId);
  const menuBusy = useRef(false);

  const fetchData = useCallback(async () => {
    const current = latest.start();
    try {
      setError(null);
      const [info, balanceRows, members] = await Promise.all([
        getGroupInfo(groupId, actorId),
        getBalances(groupId, actorId),
        getGroupMembers(groupId, true),
      ]);
      if (!current()) return;
      setGroup(info.group);
      setMembers(members);
      setUserExpenseCents(info.userExpenseCents);
      setTotalExpenseCents(info.totalExpenseCents);
      setBalances(balanceRows as GroupBalance[]);
    } catch (e: any) {
      if (current()) {
        setGroup(null);
        setDebts([]);
        setReports([]);
        setError(e?.message ?? "Unable to load group.");
      }
    } finally {
      if (current()) setLoading(false);
    }
  }, [groupId, actorId, latest]);

  const openMenu = useCallback(async () => {
    if (menuBusy.current) return;
    menuBusy.current = true;
    const members = (edit = false) => router.push({ pathname: "/otherTab/groupMembers", params: { id: groupId, ...(edit ? { edit: "1" } : {}) } });
    const confirm = (action: "archive" | "restore" | "leave", label: string, message: string) => {
      Alert.alert(`${label}?`, message, [{ text: "Cancel", style: "cancel" }, { text: label, style: action === "restore" ? "default" : "destructive", onPress: async () => {
        if (menuBusy.current || reviewStore.getActor() !== actorId) return;
        menuBusy.current = true;
        try {
          await groupAction(actorId, groupId, action);
          if (reviewStore.getActor() !== actorId) return;
          if (action === "leave") router.dismissTo("/appTab/groupTab");
          else await fetchData();
        } catch (cause) {
          if (reviewStore.getActor() === actorId) Alert.alert(`Could not ${label.toLowerCase()}`, cause instanceof Error ? cause.message : "Refresh the group before trying again.");
        } finally { menuBusy.current = false; }
      } }]);
    };
    try {
      const management = await getManagement(actorId, groupId);
      if (reviewStore.getActor() !== actorId || !navigation.isFocused()) return;
      const archived = !!management.archived_at;
      const p = groupPermissions(management.role, archived);
      const buttons = [{ text: "View members", onPress: () => members() }];
      if (p.manage) buttons.push({ text: "Edit group", onPress: () => members(true) });
      if (p.archive) buttons.push(archived
        ? { text: "Restore group", onPress: () => confirm("restore", "Restore group", "Members can resume activity. Cancelled invitations are not restored.") }
        : { text: "Archive group", onPress: () => confirm("archive", "Archive group", "Outstanding balances and pending financial operations must be resolved first. History stays readable, and pending invitations are cancelled.") });
      if (p.leave) buttons.push({ text: "Leave group", onPress: () => confirm("leave", "Leave group", "You will lose access to the group. Its financial history remains.") });
      Alert.alert("Group actions", undefined, [...buttons, { text: "Cancel", style: "cancel" }]);
    } catch (cause) {
      if (reviewStore.getActor() === actorId && navigation.isFocused()) Alert.alert("Group actions unavailable", cause instanceof Error ? cause.message : "Open the menu to retry.");
    } finally { menuBusy.current = false; }
  }, [actorId, fetchData, groupId, navigation]);

  useLayoutEffect(() => {
    navigation.setOptions({ title: group?.name ?? "Group Details", headerRight: () => group ? <TouchableOpacity style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Group actions" onPress={openMenu}>
      <Ionicons name="ellipsis-horizontal" size={24} color={themeColors.primary} />
    </TouchableOpacity> : null });
  }, [navigation, group, openMenu, styles.iconButton, themeColors.primary]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void fetchData();
      return () => latest.invalidate();
    }, [fetchData, latest]),
  );

  useFocusEffect(useCallback(() => {
    if (activeTab !== "debts" || !authorized) return;
    let current = true;
    retryDebts.current = () => {
      setDebtState("loading");
      void Promise.all([getDebts(groupId, actorId), getPaymentReports("incoming", actorId), getPaymentReports("outgoing", actorId)])
        .then(([open, incoming, outgoing]) => {
          if (!current) return;
          setDebts(open);
          setReports([...incoming, ...outgoing]);
          setDebtState("ready");
        }).catch(() => { if (current) setDebtState("error"); });
    };
    retryDebts.current();
    return () => { current = false; retryDebts.current = () => {}; };
  }, [activeTab, actorId, authorized, groupId]));

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={themeColors.primary} size="large" />
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>{error}</Text>
        <TouchableOpacity
          onPress={() => {
            setLoading(true);
            fetchData();
          }}
          style={styles.retryButton}
        >
          <Text style={styles.retryText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={styles.container}>
      {archived ? <Text style={styles.tabText}>Archived · Read-only history</Text> : null}
      <View style={[styles.tabContainer, fontScale >= 1.45 && { flexDirection: "column" }]}>
        {(["expenses", "balances", "debts"] as const).map((tab) => (
          <AccessiblePressable key={tab} label={tab[0].toUpperCase() + tab.slice(1)} variant="secondary" selected={activeTab === tab} style={fontScale >= 1.45 ? undefined : styles.tab} onPress={() => setActiveTab(tab)} />
        ))}
      </View>

      <View style={styles.wrapper}>
        {activeTab === "expenses" ? (
          <ScrollView style={styles.expense} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.expenseContent}>
            <HeaderExpenses
              expense={{ myCents: userExpenseCents, totalCents: totalExpenseCents }}
            />
            <TextInput accessibilityLabel="Search expenses" style={styles.search} placeholder="Search description or merchant" placeholderTextColor={themeColors.placeholder} maxLength={160} value={filters.q ?? ""} onChangeText={(q) => setFilter("q", q)} />
            <View style={styles.controls}>
              <TouchableOpacity onPress={() => setFilterPanel(!filterPanel)}><Text style={styles.retryText}>{filterPanel ? "Hide filters" : filtered ? "Filters active" : "Filters & sort"}</Text></TouchableOpacity>
              {filtered ? <TouchableOpacity onPress={() => { setFilters({}); setPages(1); }}><Text style={styles.retryText}>Clear all</Text></TouchableOpacity> : null}
            </View>
            {filterPanel ? <ScrollView style={styles.filters} keyboardShouldPersistTaps="handled">
              <OccurrenceDatePicker label="From (inclusive)" value={filters.start ?? null} onChange={(date) => setFilter("start", date ?? undefined)} />
              <OccurrenceDatePicker label="Through (inclusive)" value={filters.end ?? null} onChange={(date) => setFilter("end", date ?? undefined)} />
              <Text style={styles.tabText}>Unknown purchase dates use the UTC recorded date.</Text>
              <FilterChoices label="Category" value={filters.category} choices={DEFAULT_CATEGORIES.map((c) => [c.id === "food" ? "fd" : c.id, c.name])} select={(v) => setFilter("category", v)} />
              <FilterChoices label="Payer" value={filters.payer} choices={members.map((m) => [m.id, m.name])} select={(v) => setFilter("payer", v)} />
              <FilterChoices label="Participant" value={filters.participant} choices={members.map((m) => [m.id, m.name])} select={(v) => setFilter("participant", v)} />
              <FilterChoices label="Order" value={filters.sort ?? "newest"} choices={[["newest", "Newest"], ["oldest", "Oldest"], ["highest", "Highest"], ["lowest", "Lowest"]]} select={(v) => setFilter("sort", v as ExpenseFilters["sort"])} />
            </ScrollView> : null}
            {searching ? <ActivityIndicator color={themeColors.primary} /> : searchError ? <TouchableOpacity onPress={() => setFilters({ ...filters })}><Text style={styles.errorText}>{searchError} · Retry</Text></TouchableOpacity> : <>
              {filtered && expenses.length ? <Text style={styles.tabText}>Loaded matches (original spending): ${formatCents(expenses.reduce((sum, expense) => sum + parseStoredMoneyToCents(expense.amount), 0))}</Text> : null}
              <ExpensesContent expenses={expenses} emptyMessage={filtered ? "No expenses match these filters." : undefined} actorId={archived ? null : actorId}
                onPressExpense={(id) => router.push({ pathname: "/otherTab/expense-detail", params: { id } })} />
              {hasMore ? <TouchableOpacity onPress={() => setPages(pages + 1)}><Text style={styles.retryText}>Load more</Text></TouchableOpacity> : null}
            </>}
          </ScrollView>
        ) : activeTab === "balances" ? (
          <View style={styles.balance}>
            <FriendScreenExpanButton groupId={groupId} actorId={actorId} balances={balances} />
          </View>
        ) : (
          <ScrollView style={styles.balance} contentContainerStyle={styles.expenseContent}>
            <TouchableOpacity accessibilityRole="button" onPress={() => router.push("/otherTab/paymentReports")}>
              <Text style={styles.retryText}>All payment reports</Text>
            </TouchableOpacity>
            {debtState === "loading" ? <ActivityIndicator color={themeColors.primary} /> : debtState === "error" ? <AccessiblePressable label="Debt data unavailable. Retry" variant="secondary" onPress={() => retryDebts.current()} /> : <>
            <Text style={styles.tabText}>
              {pendingCents > 0
                ? `$${formatCents(pendingCents)} reported in this group, awaiting confirmation.`
                : "No pending payment reports in this group."}
            </Text>
            {debts.length === 0 ? <Text style={styles.tabText}>No outstanding debts in this group.</Text> : debts.map((debt) => {
              const pairPending = pendingReportCents(reports, groupId, debt.lender_id, debt.borrower_id);
              const nameOf = (id: string, fallback: string) => members.find((member) => member.id === id)?.name || fallback || "Group member";
              const canReport = !archived && canReportPayment(debt, actorId);
              return (
                <TouchableOpacity
                  key={`${debt.group_id}:${debt.borrower_id}:${debt.lender_id}`}
                  style={styles.debtRow}
                  accessibilityRole="button"
                  accessibilityLabel={`View debt between ${nameOf(debt.borrower_id, debt.borrower_name)} and ${nameOf(debt.lender_id, debt.lender_name)}`}
                  onPress={() => router.push({ pathname: "/otherTab/debtDetail", params: { id: groupId } })}
                >
                  <Text style={styles.tabText}>
                    {debt.borrower_id === actorId
                      ? `You owe ${nameOf(debt.lender_id, debt.lender_name)}`
                      : debt.lender_id === actorId
                        ? `${nameOf(debt.borrower_id, debt.borrower_name)} owes you`
                        : `${nameOf(debt.borrower_id, debt.borrower_name)} owes ${nameOf(debt.lender_id, debt.lender_name)}`}
                  </Text>
                  <Text style={styles.debtAmount}>${formatCents(parseStoredMoneyToCents(debt.amount))}</Text>
                  {pairPending > 0 ? <Text style={styles.pendingText}>${formatCents(pairPending)} pending confirmation · not applied to balances</Text> : null}
                  <Text style={styles.retryText}>{canReport ? "Report or review payment" : "View debt details"}</Text>
                </TouchableOpacity>
              );
            })}
            </>}
          </ScrollView>
        )}
      </View>
      {!archived && activeTab === "expenses" && <View style={styles.footer}><AddExpensesButton onPress={() => router.push({ pathname: "/otherTab/addExpense", params: { groupId } })} /></View>}
    </SafeAreaView>
  );
}

function FilterChoices({ label, value, choices, select }: { label: string; value?: string; choices: string[][]; select: (value?: string) => void }) {
  const styles = useThemedStyles(createStyles);
  return <View><Text style={styles.tabText}>{label}</Text><ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={styles.controls}>
    {[["", "Any"], ...choices].map(([id, name]) => <TouchableOpacity key={id} accessibilityState={{ selected: (value ?? "") === id }} onPress={() => select(id || undefined)}>
      <Text style={(value ?? "") === id ? styles.retryText : styles.tabText}>{name}</Text>
    </TouchableOpacity>)}
  </ScrollView></View>;
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  search: { color: themeColors.text, backgroundColor: themeColors.surface, padding: 12, borderRadius: 8 },
  controls: { flexDirection: "row", gap: 15, paddingVertical: 9 },
  filters: { flexGrow: 0, maxHeight: 230 },
  container: {
    flex: 1,
    paddingHorizontal: 16,
    backgroundColor: themeColors.background,
  },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: themeColors.background,
    paddingHorizontal: 24,
  },
  errorText: {
    color: themeColors.danger,
    textAlign: "center",
    marginBottom: 16,
  },
  retryButton: {
    backgroundColor: themeColors.primary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
  },
  retryText: {
    color: themeColors.primary,
    fontWeight: "600",
  },
  iconButton: { minWidth: 44, minHeight: 44, justifyContent: "center", alignItems: "center" },
  footer: { paddingTop: 8, paddingBottom: 8 },
  expenseContent: { paddingBottom: 12 },
  tabContainer: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 10,
    borderColor: themeColors.surface,
    backgroundColor: themeColors.surface,
    marginTop: 6,
  },
  tab: { flex: 1, minWidth: 0, paddingHorizontal: 4 },
  tabText: {
    color: themeColors.muted,
    fontWeight: "600",
    fontSize: 16,
  },
  wrapper: {
    flex: 1,
  },
  expense: {
    flex: 1,
  },
  balance: {
    flex: 1,
    paddingVertical: 16,
  },
  debtRow: {
    backgroundColor: themeColors.surface,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
  },
  debtAmount: {
    color: themeColors.primary,
    fontSize: 20,
    fontWeight: "700",
    marginTop: 4,
  },
  pendingText: {
    color: themeColors.muted,
    fontSize: 12,
    marginTop: 6,
  },
});
