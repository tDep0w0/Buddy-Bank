import { View, Text, StyleSheet, ScrollView } from "react-native";
import ExpensesRow from "./ExpensesRow";
import { Colors } from "@/constants/colors";
import { formatCents, parseStoredMoneyToCents } from "@/services/money";
import { canManageExpense } from "@/services/expenseFormState";
import { expenseDay } from "@/services/expenseDate";

export type GroupExpense = {
  id: string;
  created_at: string;
  occurred_on: string | null;
  created_by: string | null;
  description: string;
  amount: string;
  category: string;
  payer: { id: string; username: string } | null;
  payer_id: string;
  payer_ids: string[];
};

type Props = {
  expenses: GroupExpense[];
  onPressExpense: (expenseId: string) => void;
  actorId: string | null;
  onEditExpense?: (expenseId: string) => void;
  onDeleteExpense?: (expenseId: string) => void;
  emptyMessage?: string;
  isEditable?: (expense: GroupExpense) => boolean;
};

function groupByDate(expenses: GroupExpense[]) {
  const groups: { label: string; items: GroupExpense[] }[] = [];

  for (const expense of expenses) {
    const label = expenseDay(expense);
    const last = groups[groups.length - 1];
    if (last && last.label === label) {
      last.items.push(expense);
    } else {
      groups.push({ label, items: [expense] });
    }
  }

  return groups;
}

export default function ExpensesContent({ expenses, actorId, onPressExpense, onEditExpense, onDeleteExpense, emptyMessage, isEditable }: Props) {
  const groups = groupByDate(expenses);

  if (expenses.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.empty}>{emptyMessage ?? "No expenses yet."}</Text>
        {actorId && !emptyMessage ? <Text style={styles.emptyHint}>
          {"Tap \"Add Expense\" to start splitting bills."}
        </Text> : null}
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      showsVerticalScrollIndicator={false}
    >
      {groups.map((group) => (
        <View style={styles.ele} key={group.items[0].id}>
          <Text style={styles.date}>{group.label}</Text>

          <View style={styles.separatorLine} />

          {group.items.map((expense, index) => (
            <View key={expense.id}>
              <ExpensesRow
                expenseInfo={{
                  name: expense.description || "(no description)",
                  amount: formatCents(parseStoredMoneyToCents(String(expense.amount))),
                  time: expense.occurred_on ? "Purchase date" : "Recorded date · purchase date unknown",
                  payer: expense.payer_ids.length > 1 ? `${expense.payer_ids.length} payers` : expense.payer?.username ?? "Unknown",
                }}
                onPress={() => onPressExpense(expense.id)}
                onEdit={canManageExpense(expense.created_by, actorId) && isEditable?.(expense) && onEditExpense ? () => onEditExpense(expense.id) : undefined}
                onDelete={canManageExpense(expense.created_by, actorId) && isEditable?.(expense) && onDeleteExpense ? () => onDeleteExpense(expense.id) : undefined}
              />
              {index < group.items.length - 1 && (
                <View style={styles.separatorLine} />
              )}
            </View>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    marginTop: 14,
  },
  contentContainer: {
    paddingBottom: 10,
  },
  ele: {
    marginBottom: 22,
  },
  date: {
    color: Colors.textGray,
    fontSize: 16,
    fontWeight: "500",
    marginBottom: 6,
  },
  separatorLine: {
    width: "100%",
    height: 1,
    backgroundColor: Colors.textGray,
    marginVertical: 2,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingBottom: 60,
  },
  empty: {
    color: "white",
    fontSize: 18,
    fontWeight: "600",
  },
  emptyHint: {
    color: Colors.textGray,
    fontSize: 14,
    textAlign: "center",
    marginTop: 8,
  },
});
