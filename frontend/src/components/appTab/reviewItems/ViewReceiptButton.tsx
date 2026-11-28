import React from "react";
import { TouchableOpacity, Text, View, StyleSheet } from "react-native";
import { Colors } from "@/constants/colors";
import { router } from "expo-router";

type Props = { draftId: string };

export default function ViewReceiptButton({ draftId }: Props) {
  return (
    <TouchableOpacity
      onPress={() => {
        router.push({
          pathname: "/otherTab/review-item/view-receipt",
          params: { draftId },
        });
      }}
      style={styles.btn}
    >
      <View style={styles.iconWrap}>
        <Text style={styles.icon}>🧾</Text>
      </View>
      <Text style={styles.text}>View Receipt</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: {
    marginTop: 10,
    backgroundColor: Colors.background,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: Colors.border,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconWrap: { width: 24, alignItems: "center" },
  icon: { fontSize: 18 },
  text: { color: Colors.textGray, fontWeight: "600" },
});
