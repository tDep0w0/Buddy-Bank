import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { shouldShowSkeleton, type ViewState } from "@/state/viewState";
import { useTheme } from "@/theme/themeContext";
import AccessiblePressable from "./AccessiblePressable";
import Skeleton from "./Skeleton";

export default function StateView({
  state,
  children,
  skeleton,
  empty,
  emptyMessage,
  onRetry,
}: {
  state: ViewState;
  children: React.ReactNode;
  skeleton?: React.ReactNode;
  empty?: boolean;
  emptyMessage?: string;
  onRetry?: () => void;
}) {
  const { tokens } = useTheme();
  if (shouldShowSkeleton(state)) return <>{skeleton ?? <Skeleton rows={4} />}</>;

  // A background refresh failure must not hide rows that were already loaded.
  const hasContent = state.hasLoaded && state.phase !== "initial" && state.phase !== "unavailable";
  return (
    <View style={styles.wrap}>
      {state.error ? (
        <View accessibilityRole="alert" style={styles.errorBox}>
          <Text style={{ color: tokens.colors.danger }}>{state.error}</Text>
          {onRetry ? (
            <AccessiblePressable label="Retry" variant="secondary" onPress={onRetry} />
          ) : null}
        </View>
      ) : null}
      {hasContent && empty ? (
        <Text style={{ color: tokens.colors.muted, paddingVertical: 12 }}>{emptyMessage ?? "Nothing here yet."}</Text>
      ) : hasContent ? children : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1 },
  errorBox: { paddingVertical: 8, gap: 4 },
});
