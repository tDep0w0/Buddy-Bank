import { Ionicons } from "@expo/vector-icons";
import AccessiblePressable from "@/components/common/AccessiblePressable";

export interface AuthButtonProps {
  title: string;
  onPress: () => void | Promise<void>;
  disabled?: boolean;
}

export default function AuthButton({ title, onPress, disabled }: AuthButtonProps) {
  return <AccessiblePressable label={title} onPress={onPress} disabled={disabled} icon={Arrow} />;
}

function Arrow(color: string) { return <Ionicons name="arrow-forward-outline" color={color} size={18} />; }
