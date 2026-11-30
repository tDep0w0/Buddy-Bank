import { Ionicons } from "@expo/vector-icons";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AccessiblePressable from "@/components/common/AccessiblePressable";
import { useTheme } from "@/theme/themeContext";

export default function FooterPrimaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { bottom } = useSafeAreaInsets();
  const { tokens } = useTheme();
  return <View style={{ padding: tokens.spacing.md, paddingBottom: Math.max(bottom, tokens.spacing.md), backgroundColor: tokens.colors.background }}>
    <AccessiblePressable label={label} onPress={onPress} icon={Check} />
  </View>;
}

function Check(color: string) { return <Ionicons name="checkmark" color={color} size={18} />; }
