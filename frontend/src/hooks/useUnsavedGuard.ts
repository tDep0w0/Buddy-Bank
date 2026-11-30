import { usePreventRemove } from "@react-navigation/native";
import { useState } from "react";
import { Alert } from "react-native";
import { isDirty, navigationDecision } from "@/state/dirty";

/** Warns before leaving a form with unpersisted edits. */
export function useUnsavedGuard(baseline: unknown, current: unknown, enabled = true) {
  const [acknowledged, setAcknowledged] = useState(false);
  const dirty = enabled && isDirty(baseline, current);
  const decision = navigationDecision(dirty, acknowledged);

  usePreventRemove(decision === "confirm", () => {
    Alert.alert(
      "Discard unsaved changes?",
      "Your edits have not been saved. Leave this screen anyway?",
      [
        { text: "Keep editing", style: "cancel" },
        { text: "Discard", style: "destructive", onPress: () => setAcknowledged(true) },
      ],
    );
  });

  return dirty;
}
