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
import EditNDeleteModal from "@/components/appTab/EditNDeleteModal";
import FriendScreenExpanButton, {
  GroupBalance,
} from "@/components/appTab/FriendScreenExpandButton";
import HeaderExpenses from "@/components/appTab/HeaderExpenses";
import ExpensesContent, {
  GroupExpense,
} from "@/components/appTab/ExpensesContent";
import AddExpensesButton from "@/components/appTab/AddExpenses";
import { supabase } from "@/services/supabase";
import { getGroupInfo } from "@/services/group";
import { getBalances } from "@/services/balance";
import { deleteExpense } from "@/services/expense";
import { useReviewActor } from "@/services/reviewStore";

type GroupInfo = {
  id: string;
  name: string;
  image_url: string | null;
};

export default function GroupDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = String(id);
  const navigation = useNavigation();
  const actorId = useReviewActor();
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  const [modalVisible, setModalVisible] = useState(false);
  const [modalPosition, setModalPosition] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const buttonRef = useRef<View>(null);
  const [activeTab, setActiveTab] = useState<"expenses" | "balances">(
    "expenses",
  );

  const [group, setGroup] = useState<GroupInfo | null>(null);
  const [userExpenseCents, setUserExpenseCents] = useState(0);
  const [totalExpenseCents, setTotalExpenseCents] = useState(0);
  const [expenses, setExpenses] = useState<GroupExpense[]>([]);
  const [balances, setBalances] = useState<GroupBalance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: group?.name ?? "Group Details",
      headerRight: () => (
        <View ref={buttonRef}>
          <TouchableOpacity onPress={handleButtonPress}>
            <Ionicons
              name="ellipsis-vertical"
              size={24}
              color={Colors.primary}
            />
          </TouchableOpacity>
        </View>
      ),
    });
  }, [navigation, group?.name]);

  const handleButtonPress = () => {
    buttonRef.current?.measure((fx, fy, width, height, px, py) => {
      setModalPosition({ x: px - 130, y: py + height });
    });
    setModalVisible(true);
  };

  const fetchData = useCallback(async () => {
    if (!groupId) return;
    try {
      setError(null);
      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id ?? null;
      if (!uid) {
        setError("You are not signed in.");
        return;
      }

      const [info, balanceRows] = await Promise.all([
        getGroupInfo(groupId, uid),
        getBalances(groupId, uid),
      ]);

      setGroup(info.group as GroupInfo);
      setUserExpenseCents(info.userExpenseCents);
      setTotalExpenseCents(info.totalExpenseCents);
      setExpenses((info.expenses ?? []) as GroupExpense[]);
      setLoadedFor(uid);
      setBalances(balanceRows as GroupBalance[]);
    } catch (e: any) {
      setError(e?.message ?? "Unable to load group.");
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  const handleDeleteExpense = useCallback(
    async (expenseId: string) => {
      try {
        await deleteExpense(expenseId);
        await fetchData();
      } catch (e: any) {
        Alert.alert("Không thể xóa chi phí", e?.message ?? "Vui lòng thử lại.");
      }
    },
    [fetchData],
  );

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      fetchData();
    }, [fetchData]),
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
            <ExpensesContent
              expenses={expenses}
              actorId={actorId === loadedFor ? actorId : null}
              onEditExpense={(expenseId) => router.push({ pathname: "/otherTab/addExpense", params: { expenseId } })}
              onPressExpense={(expenseId) => {
                const expense = expenses.find((e) => e.id === expenseId);
                router.push({
                  pathname: "/otherTab/expense-detail",
                  params: {
                    id: expenseId,
                    name: expense?.description ?? "",
                    amount: String(expense?.amount ?? ""),
                    payer: expense?.payer?.username ?? "",
                  },
                });
              }}
              onDeleteExpense={handleDeleteExpense}
            />
            <AddExpensesButton
              onPress={() =>
                router.push({
                  pathname: "/otherTab/addExpense",
                  params: { groupId },
                })
              }
            />
          </View>
        ) : (
          <View style={styles.balance}>
            <FriendScreenExpanButton groupId={groupId} balances={balances} />
          </View>
        )}
      </View>

      <EditNDeleteModal
        isVisible={modalVisible}
        onClose={() => setModalVisible(false)}
        onEdit={() => {
          setModalVisible(false);
          Alert.alert("Coming soon", "Editing groups is not available yet.");
        }}
        onDelete={() => {
          setModalVisible(false);
          Alert.alert(
            "Group deletion disabled",
            "Groups may contain financial history. Deletion stays disabled until a safe archival flow is available.",
          );
        }}
        position={modalPosition}
      />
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
