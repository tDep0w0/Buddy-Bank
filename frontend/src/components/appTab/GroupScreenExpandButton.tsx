import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
// src/components/appTab/GroupScreenExpandButton.tsx
import React from "react";
import { View, FlatList, StyleSheet, RefreshControl } from "react-native";
import GroupRow from "../appTab/GroupRow";
import { router } from "expo-router";

type Group = {
  id: string;
  name: string;
  status: "You are owed" | "You owe" | "Settled up";
  amount?: string;
  type: "group" | "friend";
  image_url?: string | null;
  archived_at?: string | null;
};

type Props = {
  groups: Group[];
  refreshing?: boolean;
  onRefresh?: () => void;
};

export default function GroupScreenExpanButton({ groups, refreshing = false, onRefresh }: Props) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.container}>
      <FlatList
        data={groups}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <GroupRow
            group={item}
            onPress={() => router.push(`/otherTab/groupDetail?id=${item.id}`)}
          />
        )}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeColors.primary} />
        }
        ListEmptyComponent={
          <View style={{ paddingVertical: 20 }} />
        }
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: themeColors.background,
  },
});
