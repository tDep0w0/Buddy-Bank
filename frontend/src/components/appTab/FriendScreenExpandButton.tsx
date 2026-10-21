import { View, FlatList, StyleSheet, Text } from "react-native";
import GroupRow from "../appTab/GroupRow";
import { Colors } from "../../constants/colors";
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
  balances: GroupBalance[];
};

export default function FriendScreenExpandButton({ groupId, balances }: Props) {
  const rows = balances.map((b) => ({
    id: b.user.id,
    name: b.user.username,
    status:
      b.balance > 0
        ? "You are owed"
        : b.balance < 0
          ? "You owe"
          : "Settled up",
    amount: Math.abs(Number(b.balance)),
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

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingBottom: 60,
  },
  empty: {
    color: Colors.textGray,
    fontSize: 16,
  },
});
