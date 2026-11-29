import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Image, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { getReceiptSignedUrl } from "@/services/receipt";

export default function ExpenseDetailViewReceipt() {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { receiptPath, groupId } = useLocalSearchParams<{
    receiptPath?: string;
    groupId?: string;
  }>();
  const [signedUrl, setSignedUrl] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (!receiptPath) {
      setError("Receipt image unavailable.");
      return;
    }
    setError("");
    // Historical rows stored an already-expired signed URL instead of a path.
    // New writes store only the durable object path.
    if (receiptPath.startsWith("http")) {
      setSignedUrl(receiptPath);
      return;
    }
    if (!groupId) {
      setError("Receipt image unavailable.");
      return;
    }
    getReceiptSignedUrl(receiptPath, groupId)
      .then((url) => {
        if (active) setSignedUrl(url);
      })
      .catch((cause: unknown) => {
        if (active) {
          setSignedUrl("");
          setError(cause instanceof Error ? cause.message : "Unable to open receipt");
        }
      });
    return () => {
      active = false;
    };
  }, [receiptPath, groupId]);

  return (
    <View style={styles.screen}>
      <View style={styles.center}>
        {signedUrl ? (
          <Image source={{ uri: signedUrl }} style={styles.img} resizeMode="contain" />
        ) : error ? (
          <Text style={{ color: themeColors.text }}>{error}</Text>
        ) : (
          <ActivityIndicator color={themeColors.primary} />
        )}
      </View>
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: themeColors.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  img: { width: "100%", height: "100%" },
});
