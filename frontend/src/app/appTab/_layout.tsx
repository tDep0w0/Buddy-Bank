import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/themeContext";

export default function AppLayout() {
  const { tokens: { colors: c, font } } = useTheme();
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: c.navigationActive,
      tabBarInactiveTintColor: c.navigationInactive, tabBarLabelStyle: { fontSize: font.tab },
      tabBarStyle: { backgroundColor: c.navigation, borderTopColor: c.divider } }}>
      <Tabs.Screen name="home" options={{ title: "Home", tabBarIcon: ({ color, size }) => <Ionicons name="home-outline" color={color} size={size} /> }} />
      <Tabs.Screen name="groupTab" options={{ title: "Groups", tabBarIcon: ({ color, size }) => <Ionicons name="people-outline" color={color} size={size} /> }} />
      <Tabs.Screen name="friendsTab" options={{ title: "Friends", tabBarIcon: ({ color, size }) => <Ionicons name="person-add-outline" color={color} size={size} /> }} />
      <Tabs.Screen name="profileTab" options={{ title: "Profile", tabBarIcon: ({ color, size }) => <Ionicons name="person-circle-outline" color={color} size={size} /> }} />
    </Tabs>
  );
}
