import type { ThemeColors } from "@/theme/tokens";
import React from "react";
import { Modal, StyleSheet, Text, View } from "react-native";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import AccessiblePressable from "./AccessiblePressable";

export default function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = "Confirm",
  destructive = false,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const { tokens } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.overlay}>
        <View accessible accessibilityLabel={`${title}. ${message}`} style={[styles.dialog, { backgroundColor: tokens.colors.surface }]}>
          <Text style={[styles.title, { color: tokens.colors.text }]}>{title}</Text>
          <Text style={{ color: tokens.colors.muted }}>{message}</Text>
          <View style={styles.actions}>
            <AccessiblePressable label="Cancel" variant="secondary" onPress={onCancel} />
            <AccessiblePressable
              label={confirmLabel}
              variant={destructive ? "danger" : "primary"}
              onPress={onConfirm}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  overlay: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: themeColors.overlay },
  dialog: { width: "100%", borderRadius: 14, padding: 18, gap: 10 },
  title: { fontSize: 16, fontWeight: "700" },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 8 },
});
