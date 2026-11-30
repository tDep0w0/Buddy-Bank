import React from "react";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { useTheme } from "@/theme/themeContext";

export default function Screen({
  children,
  style,
  edges = ["left", "right"],
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  edges?: Edge[];
}) {
  const { tokens } = useTheme();
  return (
    <SafeAreaView edges={edges} style={[styles.screen, { backgroundColor: tokens.colors.background }, style]}>
      {children}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});
