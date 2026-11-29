import { Stack } from "expo-router";
import { useStackOptions } from "@/theme/navigation";

export default function Layout() {
  const options = useStackOptions();
  return (
    <Stack screenOptions={options}>
      <Stack.Screen name="createGroup" options={{ title: "Create group" }} />
      <Stack.Screen name="groupDetail" options={{ title: "Group details" }} />
      <Stack.Screen name="debtDetail" options={{ title: "Debts" }} />
      <Stack.Screen name="friendDetail" options={{ title: "Friend details" }} />
      <Stack.Screen name="groupInvitations" options={{ title: "Group invitations" }} />
      <Stack.Screen name="groupMembers" options={{ title: "Group members" }} />
      <Stack.Screen name="paymentReports" options={{ title: "Payments" }} />
      <Stack.Screen name="spending" options={{ title: "Spending" }} />
      <Stack.Screen name="expense-detail/index" options={{ title: "Expense details" }} />
      <Stack.Screen name="expense-detail/view-receipt" options={{ title: "Receipt" }} />
      <Stack.Screen name="review-item/index" options={{ title: "Review receipt" }} />
      <Stack.Screen name="review-item/view-receipt" options={{ title: "Receipt" }} />
      <Stack.Screen name="review-item/add-missing-item" options={{ title: "Add missing item" }} />
      <Stack.Screen name="review-item/edit-item" options={{ title: "Edit item" }} />
      <Stack.Screen name="addExpense" options={{ title: "Add expense" }} />
    </Stack>
  );
}
