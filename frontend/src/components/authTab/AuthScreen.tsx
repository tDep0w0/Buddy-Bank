import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from "react-native";
import Screen from "@/components/common/Screen";

export default function AuthScreen({ children }: { children: ReactNode }) {
  return <Screen edges={["top", "bottom", "left", "right"]}>
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>{children}</ScrollView>
    </KeyboardAvoidingView>
  </Screen>;
}

const styles = StyleSheet.create({ fill: { flex: 1 }, content: { flexGrow: 1, justifyContent: "center", padding: 20 } });
