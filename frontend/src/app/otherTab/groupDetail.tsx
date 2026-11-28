import React, { useCallback, useLayoutEffect, useState, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from "react-native";
import { Colors } from "@/constants/colors";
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
import { deleteExpense } from "@/services/expense";
import { useReviewActor } from "@/services/reviewStore";
import { createLatestRequest } from "@/services/latestRequest";
import OccurrenceDatePicker from "@/components/appTab/addExpense/OccurrenceDatePicker";

type GroupInfo = {
  id: string;
  name: string;
  image_url: string | null;
  archived_at: string | null;
};

export default function GroupDetail() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const actorId = useReviewActor();
  if (!actorId || typeof id !== "string") return <View style={styles.centered}><Text style={styles.errorText}>Sign in and select a group.</Text></View>;
  return <Detail key={`${actorId}:${id}`} groupId={id} actorId={actorId} />;
}

function Detail({ groupId, actorId }: { groupId: string; actorId: string }) {
  const navigation = useNavigation();
  const latest = useRef(createLatestRequest()).current;
  const [activeTab, setActiveTab] = useState<"expenses" | "balances">(
    "expenses",
  );

  const [group, setGroup] = useState<GroupInfo | null>(null);
  const [userExpenseCents, setUserExpenseCents] = useState(0);
  const [totalExpenseCents, setTotalExpenseCents] = useState(0);
  const [expenses, setExpenses] = useState<GroupExpense[]>([]);
  const [activeIds, setActiveIds] = useState<ReadonlySet<string>>(new Set());
  const [balances, setBalances] = useState<GroupBalance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const archived = !!group?.archived_at;

  useLayoutEffect(() => {
    navigation.setOptions({
      title: group?.name ?? "Group Details",
      headerRight: () => group ? <TouchableOpacity accessibilityLabel="Group members and settings" onPress={() => router.push({ pathname: "/otherTab/groupMembers", params: { id: groupId } })}>
        <Ionicons name="people-outline" size={24} color={Colors.primary} />
      </TouchableOpacity> : null,
    });
  }, [navigation, group, groupId]);

  const fetchData = useCallback(async () => {
    const current = latest.start();
    try {
      setError(null);
      const [info, balanceRows, members] = await Promise.all([
        getGroupInfo(groupId, actorId),
        getBalances(groupId, actorId),
        getGroupMembers(groupId),
      ]);
      if (!current()) return;
      setGroup(info.group);
      setActiveIds(new Set(members.map((member) => member.id)));
      setUserExpenseCents(info.userExpenseCents);
      setTotalExpenseCents(info.totalExpenseCents);
      setExpenses((info.expenses ?? []) as GroupExpense[]);
      setBalances(balanceRows as GroupBalance[]);
    } catch (e: any) {
      if (current()) { setGroup(null); setError(e?.message ?? "Unable to load group."); }
    } finally {
      if (current()) setLoading(false);
    }
  }, [groupId, actorId, latest]);

  const handleDeleteExpense = useCallback(
    async (expenseId: string) => {
      try {
        await deleteExpense(expenseId, actorId);
        await fetchData();
      } catch (e: any) {
        Alert.alert("Could not delete expense", e?.message ?? "Please try again.");
      }
    },
    [fetchData, actorId],
  );

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void fetchData();
      return () => latest.invalidate();
    }, [fetchData, latest]),
  );

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={Colors.primary} size="large" />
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
    <View style={styles.container}>
      {archived ? <Text style={styles.tabText}>Archived · Read-only history</Text> : null}
      <View style={styles.tabContainer}>
        <TouchableOpacity
          style={[styles.tab, activeTab === "expenses" && styles.activeTab]}
          onPress={() => setActiveTab("expenses")}
        >
          <Text
            style={[
              styles.tabText,
              activeTab === "expenses" && styles.activeTabText,
            ]}
          >
            Expenses
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tab, activeTab === "balances" && styles.activeTab]}
          onPress={() => setActiveTab("balances")}
        >
          <Text
            style={[
              styles.tabText,
              activeTab === "balances" && styles.activeTabText,
            ]}
          >
            Balances
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.wrapper}>
        {activeTab === "expenses" ? (
          <View style={styles.expense}>
            <HeaderExpenses
              expense={{ myCents: userExpenseCents, totalCents: totalExpenseCents }}
            />
            <OccurrenceDatePicker label="Filter by purchase date" value={date} onChange={setDate} />
            <ExpensesContent
              expenses={date ? expenses.filter((expense) => expense.occurred_on === date) : expenses}
              emptyMessage={date ? "No expenses on this purchase date." : undefined}
              actorId={archived ? null : actorId}
              isEditable={(expense) => activeIds.has(expense.payer_id) && expense.expense_split.every((split) => activeIds.has(split.user_id))}
              onEditExpense={(expenseId) => router.push({ pathname: "/otherTab/addExpense", params: { expenseId } })}
              onPressExpense={(expenseId) => {
                router.push({
                  pathname: "/otherTab/expense-detail",
                  params: { id: expenseId },
                });
              }}
              onDeleteExpense={handleDeleteExpense}
            />
            {!archived ? <AddExpensesButton
              onPress={() =>
                router.push({
                  pathname: "/otherTab/addExpense",
                  params: { groupId },
                })
              }
            /> : null}
          </View>
        ) : (
          <View style={styles.balance}>
            <FriendScreenExpanButton groupId={groupId} balances={balances} />
          </View>
        )}
      </View>

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 16,
    backgroundColor: Colors.background,
  },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: Colors.background,
    paddingHorizontal: 24,
  },
  errorText: {
    color: Colors.red,
    textAlign: "center",
    marginBottom: 16,
  },
  retryButton: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
  },
  retryText: {
    color: Colors.background,
    fontWeight: "700",
  },
  tabContainer: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 10,
    borderColor: Colors.surface,
    backgroundColor: Colors.surface,
    marginTop: 6,
  },
  tab: {
    flex: 1,
    paddingVertical: 18,
    alignItems: "center",
    borderRadius: 10,
    margin: 6,
  },
  activeTab: {
    backgroundColor: Colors.primary,
  },
  tabText: {
    color: Colors.textGray,
    fontWeight: "600",
    fontSize: 16,
  },
  activeTabText: {
    color: "white",
    fontWeight: "600",
    fontSize: 16,
  },
  wrapper: {
    flex: 1,
  },
  expense: {
    height: "100%",
  },
  balance: {
    flex: 1,
    paddingVertical: 16,
  },
});
