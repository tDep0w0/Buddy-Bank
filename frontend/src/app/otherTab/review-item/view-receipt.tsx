import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Image, Text, View } from "react-native";
import { useRouteReviewDraft } from "@/services/reviewStore";
import { getReceiptSignedUrl } from "@/services/receipt";

export default function ViewReceiptScreen() {
  const styles = useThemedStyles(createStyles);
  const { id, draft } = useRouteReviewDraft();
  if (!draft?.receiptPath) return <View style={styles.center}><Text style={styles.placeholder}>No receipt image available.</Text></View>;
  return <ReceiptPreview key={id} receiptPath={draft.receiptPath} groupId={draft.scope.groupId} />;
}

function ReceiptPreview({ receiptPath, groupId }: { receiptPath: string; groupId: string }) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [signedUrl, setSignedUrl] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (!receiptPath || !groupId) {
      setError("No receipt image available");
      return;
    }
    setError("");
    getReceiptSignedUrl(receiptPath, groupId, true)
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
          <Image
            source={{ uri: signedUrl }}
            style={styles.img}
            resizeMode="contain"
          />
        ) : error ? (
          <Text style={styles.placeholder}>{error}</Text>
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
  placeholder: { color: themeColors.muted, fontSize: 16 },
});
