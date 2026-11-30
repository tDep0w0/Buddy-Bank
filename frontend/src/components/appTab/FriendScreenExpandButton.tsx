import type { ThemeColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/themeContext";
import { View, FlatList, StyleSheet, Text } from "react-native";
import GroupRow from "../appTab/GroupRow";
import { memberBalance } from "@/services/financialPresentation";
import { router } from "expo-router";

export type GroupBalance = {
  balance: number;
  user: {
    id: string;
    username: string;
    image_url: string | null;
  };
};

type Props = {
  groupId: string;
  actorId: string;
  balances: GroupBalance[];
};

export default function FriendScreenExpandButton({ groupId, actorId, balances }: Props) {
  const styles = useThemedStyles(createStyles);
  const rows = balances.map((b) => ({
    id: b.user.id,
    name: b.user.username,
    status: "Settled up",
    presentation: memberBalance(b.balance, b.user.id === actorId),
    image_url: b.user.image_url,
    type: "friend" as const,
  }));

  if (rows.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.empty}>No balances yet.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={rows}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <GroupRow
            group={item}
            onPress={() => router.push(`/otherTab/debtDetail?id=${groupId}`)}
          />
        )}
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
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingBottom: 60,
  },
  empty: {
    color: themeColors.muted,
    fontSize: 16,
  },
});
