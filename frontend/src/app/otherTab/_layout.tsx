import { Colors } from "@/constants/colors";
import { Stack, router } from "expo-router";
import { Pressable, Text } from "react-native";

export default function Layout() {
  return (
    <Stack>
      <Stack.Screen
        name="createGroup"
        options={{
          headerShown: true,
          title: "Create Group",
          headerTitleAlign: "center",
          headerStyle: {
            backgroundColor: Colors.background,
          },
          headerTitleStyle: {
            color: "white",
            fontSize: 18,
            fontWeight: "600",
          },
          headerTintColor: Colors.primary,
          headerBackTitle: '',
          headerLeft: () => (
            <Pressable onPress={() => {
              router.back()
            }
            }>
              <Text style={{ color: Colors.primary, fontSize: 18, fontWeight: '600' }}>Back</Text>
            </Pressable>
          ),

        }}
      />

      <Stack.Screen
        name="groupDetail"
        options={{
          headerShown: true,
          title: "Group Details",
          headerTitleAlign: "center",
          headerStyle: {
            backgroundColor: Colors.background,
          },
          headerTitleStyle: {
            color: "white",
            fontSize: 18,
            fontWeight: "600",
          },
          headerTintColor: Colors.primary,

          headerBackTitle: '',
          headerLeft: () => (
            <Pressable onPress={() => {
              router.back()
            }
            }>
              <Text style={{ color: Colors.primary, fontSize: 18, fontWeight: '600' }}>Back</Text>
            </Pressable>
          ),

        }}
      />

      <Stack.Screen
        name="debtDetail"
        options={{
          headerShown: true,
          title: "Debt Detail",
          headerTitleAlign: "center",
          headerStyle: {
            backgroundColor: Colors.background,
          },
          headerTitleStyle: {
            color: "white",
            fontSize: 18,
            fontWeight: "600",
          },
          headerTintColor: Colors.primary,
        }}
      />

      <Stack.Screen
        name="friendDetail"
        options={{
          headerShown: true,
          title: "Friend Details",
          headerTitleAlign: "center",
          headerStyle: {
            backgroundColor: Colors.background,
          },
          headerTitleStyle: {
            color: "white",
            fontSize: 18,
            fontWeight: "600",
          },
          headerTintColor: Colors.primary,
        }}
      />

      <Stack.Screen
        name="paymentReports"
        options={{
          headerShown: true,
          title: "Payment Reports",
          headerTitleAlign: "center",
          headerStyle: {
            backgroundColor: Colors.background,
          },
          headerTitleStyle: {
            color: "white",
            fontSize: 18,
            fontWeight: "600",
          },
          headerTintColor: Colors.primary,
        }}
      />

      <Stack.Screen
        name="spending"
        options={{
          headerShown: true,
          title: "Spending",
          headerTitleAlign: "center",
          headerStyle: { backgroundColor: Colors.background },
          headerTitleStyle: { color: "white", fontSize: 18, fontWeight: "600" },
          headerTintColor: Colors.primary,
        }}
      />

      <Stack.Screen
        name="expense-detail/index"
        options={{
          headerShown: true,
          title: "Expense Detail",
          headerTitleAlign: "center",
          headerStyle: {
            backgroundColor: Colors.background,
          },
          headerTitleStyle: {
            color: "white",
            fontSize: 18,
            fontWeight: "600",
          },
          headerTintColor: Colors.primary,
        }}
      />

      <Stack.Screen
        name="expense-detail/view-receipt"
        options={{
          headerShown: true,
          title: "Expense Detail",
          headerTitleAlign: "center",
          headerStyle: {
            backgroundColor: Colors.background,
          },
          headerTitleStyle: {
            color: "white",
            fontSize: 18,
            fontWeight: "600",
          },
          headerTintColor: Colors.primary,
        }}
      />

      <Stack.Screen
        name="review-item/index"
        options={{
          headerShown: true,
          title: "Review Item",
          headerTitleAlign: "center",
          headerStyle: {
            backgroundColor: Colors.background,
          },
          headerTitleStyle: {
            color: "white",
            fontSize: 18,
            fontWeight: "600",
          },
          headerTintColor: Colors.primary,
        }}
      />

      <Stack.Screen
        name="review-item/view-receipt"
        options={{
          headerShown: true,
          title: "View Receipt",
          headerTitleAlign: "center",
          headerStyle: {
            backgroundColor: Colors.background,
          },
          headerTitleStyle: {
            color: "white",
            fontSize: 18,
            fontWeight: "600",
          },
          headerTintColor: Colors.primary,
        }}
      />

      <Stack.Screen
        name="review-item/add-missing-item"
        options={{
          headerShown: true,
          title: "Add Missing Item",
          headerTitleAlign: "center",
          headerStyle: {
            backgroundColor: Colors.background,
          },
          headerTitleStyle: {
            color: "white",
            fontSize: 18,
            fontWeight: "600",
          },
          headerTintColor: Colors.primary,
        }}
      />

      <Stack.Screen
        name="review-item/edit-item"
        options={{
          headerShown: true,
          title: "Edit Item",
          headerTitleAlign: "center",
          headerStyle: {
            backgroundColor: Colors.background,
          },
          headerTitleStyle: {
            color: "white",
            fontSize: 18,
            fontWeight: "600",
          },
          headerTintColor: Colors.primary,
        }}
      />

      <Stack.Screen
        name="addExpense"
        options={{
          headerShown: true,
          title: "Add Expense",
          headerTitleAlign: "center",
          headerStyle: {
            backgroundColor: Colors.background,
          },
          headerTitleStyle: {
            color: "white",
            fontSize: 18,
            fontWeight: "600",
          },
          headerTintColor: Colors.primary,
          headerBackTitle: '',
          headerLeft: () => (
            <Pressable onPress={() => {
              router.back()
            }
            }>
              <Text style={{ color: Colors.primary, fontSize: 18, fontWeight: '600' }}>Cancel</Text>
            </Pressable>
          ),
        }}
      />
    </Stack>
  );
}
