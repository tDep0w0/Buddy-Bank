import React from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Avatar } from "./common/Avatar";
import { useTheme } from "@/theme/themeContext";
import type { SelectableFriend } from "@/services/groupInviteSelection";

export default function FriendsSelector({ friends, selected, onToggle, header, emptyLabel, disabled }: {
  friends: SelectableFriend[]; selected: SelectableFriend[]; onToggle: (id: string) => void;
  header: React.ReactElement; emptyLabel: string; disabled: boolean;
}) {
  const { tokens: { colors: c, font, spacing, minHit } } = useTheme();
  const ids = new Set(selected.map((friend) => friend.id));
  const row = (friend: SelectableFriend, removal = false) => {
    const checked = ids.has(friend.id);
    return <Pressable key={friend.id} onPress={() => onToggle(friend.id)} disabled={disabled} accessibilityRole="button"
      accessibilityLabel={removal ? `Remove ${friend.name}` : friend.name} accessibilityState={{ disabled, selected: checked }}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: minHit, opacity: pressed ? 0.7 : 1,
        padding: spacing.sm, borderRadius: 12, backgroundColor: checked ? c.selected : c.surface, marginBottom: spacing.xs })}>
      <Avatar uri={friend.image_url} name={friend.name} size={36} />
      <Text style={{ flex: 1, minWidth: 0, color: c.text, fontSize: font.body }}>{friend.name}</Text>
      <Ionicons name={removal ? "close-outline" : checked ? "checkmark-circle" : "ellipse-outline"} size={22} color={checked ? c.primary : c.muted} />
    </Pressable>;
  };
  const heading = (text: string) => <Text accessibilityRole="header" style={{ color: c.text, fontSize: font.title, fontWeight: "600", marginBottom: spacing.xs }}>{text}</Text>;
  return <FlatList data={friends} extraData={selected} keyExtractor={(friend) => friend.id} renderItem={({ item }) => row(item)}
    keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: spacing.lg }}
    ListHeaderComponent={<>
      {header}
      {selected.length > 0 ? <View style={{ marginBottom: spacing.sm }}>
        {heading(`Selected friends (${selected.length})`)}
        {selected.map((friend) => row(friend, true))}
      </View> : null}
      {heading("Available friends")}
    </>}
    ListEmptyComponent={<Text style={{ color: c.muted, paddingVertical: spacing.sm }}>{emptyLabel}</Text>} />;
}
