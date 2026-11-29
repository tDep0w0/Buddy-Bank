import type { ThemeColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/themeContext";
import { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import type { FriendFinancialSummary } from "@/services/friend";

type Amounts = Pick<FriendFinancialSummary, "you_owe" | "owed_to_you">;

function BalanceLines({ you_owe, owed_to_you }: Amounts) {
  const styles = useThemedStyles(createStyles);
  const hasPayable = !/^0(?:\.0+)?$/.test(you_owe);
  const hasReceivable = !/^0(?:\.0+)?$/.test(owed_to_you);
  return <>
    {hasPayable ? <Text style={styles.payable}>You owe ${you_owe}</Text> : null}
    {hasReceivable ? <Text style={styles.receivable}>You are owed ${owed_to_you}</Text> : null}
    {!hasPayable && !hasReceivable ? <Text style={styles.muted}>Settled up</Text> : null}
  </>;
}

export default function FriendRow({ friend, onPress }: { friend: FriendFinancialSummary; onPress?: () => void }) {
  const styles = useThemedStyles(createStyles);
  const [expanded, setExpanded] = useState(false);
  const name = friend.realname.trim() || friend.username;
  const uri = friend.image_url?.startsWith("https://") ? friend.image_url : null;
  return <View style={styles.card}>
    <Pressable accessibilityRole="button" accessibilityLabel={`View ${name}'s details`} onPress={onPress} style={styles.row}>
      {uri ? <Image source={{ uri }} style={styles.avatar} /> : <View style={styles.avatar}><Text style={styles.avatarText}>{name.charAt(0).toUpperCase()}</Text></View>}
      <View style={styles.info}><Text style={styles.name}>{name}</Text><BalanceLines {...friend} /></View>
      <Text style={styles.receivable}>Details</Text>
    </Pressable>
    {friend.groups.length > 0 ? <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded((value) => !value)} style={styles.disclosure}>
      <Text style={styles.receivable}>{expanded ? "Hide group breakdown" : "Show group breakdown"}</Text>
    </Pressable> : <Text style={[styles.muted, styles.disclosure]}>No shared groups</Text>}
    {expanded ? friend.groups.map((group) => <View key={group.id} style={styles.group}>
      <Text style={styles.name}>{group.name}</Text><BalanceLines {...group} />
    </View>) : null}
  </View>;
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  card: { backgroundColor: themeColors.surface, borderRadius: 14, padding: 14, marginBottom: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  info: { flex: 1 },
  name: { color: themeColors.text, fontSize: 16, fontWeight: "600" },
  avatarText: { color: themeColors.onPrimary, fontSize: 18, fontWeight: "700" },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: themeColors.primary, alignItems: "center", justifyContent: "center" },
  payable: { color: themeColors.danger },
  receivable: { color: themeColors.primary },
  muted: { color: themeColors.muted },
  disclosure: { marginLeft: 56, paddingVertical: 12 },
  group: { paddingVertical: 10, borderTopWidth: 1, borderTopColor: themeColors.border },
});
