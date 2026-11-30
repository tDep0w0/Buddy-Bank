import { useCallback } from "react";
import * as Haptics from "expo-haptics";
import { shouldHaptic, type HapticEvent } from "@/state/haptics";

/** Haptics are optional and never required for an action to succeed. */
export function useHaptic(enabled = true) {
  return useCallback((event: HapticEvent) => {
    if (!shouldHaptic(event, enabled)) return;
    try {
      if (event === "success") {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else if (event === "error") {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      } else if (event === "confirm") {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      }
    } catch {
      // Missing haptic hardware must not affect the mutation.
    }
  }, [enabled]);
}
