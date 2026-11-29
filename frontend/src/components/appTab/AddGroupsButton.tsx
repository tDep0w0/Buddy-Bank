import AddExpensesButton from "./AddExpenses";

export default function AddGroupsButton({ onPress }: { onPress: () => void }) {
  return <AddExpensesButton label="Create group" onPress={onPress} />;
}
