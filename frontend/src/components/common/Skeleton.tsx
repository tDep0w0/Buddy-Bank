import React from "react";
import { StyleSheet, View } from "react-native";
import { useTheme } from "@/theme/themeContext";

export default function Skeleton({ rows = 3, dashboard = false }: { rows?: number; dashboard?: boolean }) {
  const { tokens } = useTheme();
  const shimmer = { backgroundColor: tokens.colors.skeleton, borderRadius: tokens.radius.md };
  return (
    <View accessibilityRole="text" accessibilityLabel="Loading" style={styles.wrap}>
      {Array.from({ length: rows }).map((_, index) => (
        <View
          key={index}
          style={[
            shimmer,
            dashboard ? styles.dashboard : styles.row,
            index % 2 === 1 && { width: "72%" },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: 8 },
  row: { height: 44, marginBottom: 8 },
  dashboard: { height: 72, marginBottom: 12 },
});
