import { Ionicons } from "@expo/vector-icons";
import AccessiblePressable from "@/components/common/AccessiblePressable";

export default function AddExpensesButton({ onPress, disabled, label = "Add expense" }: { onPress: () => void; disabled?: boolean; label?: string }) {
  return <AccessiblePressable label={label} onPress={onPress} disabled={disabled} icon={AddIcon} />;
}

function AddIcon(color: string) {
  return <Ionicons name="add" size={20} color={color} />;
}
