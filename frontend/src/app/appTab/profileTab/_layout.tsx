import { Stack } from "expo-router";
import { useStackOptions } from "@/theme/navigation";

export default function Layout() {
  const options = useStackOptions();
  return (
    <Stack screenOptions={options}>
      <Stack.Screen name="index" options={{ title: "Profile" }} />
      <Stack.Screen name="editProfile" options={{ title: "Edit profile" }} />
    </Stack>
  );
}
