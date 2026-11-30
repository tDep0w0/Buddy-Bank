import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createSyncScope, type SyncReason } from "@/state/sync";

/**
 * Actor-scoped invalidation on focus and after mutations. This is not a
 * realtime claim; it only refreshes when the app tells it something changed.
 */
export function useSyncInvalidation(
  actor: string | null,
  onRefresh: () => void | Promise<void>,
) {
  // Recreate the scope when the actor changes; otherwise snapshots would stay
  // bound to the previous actor even after the store entry is cleared.
  const scope = useMemo(() => createSyncScope(actor ?? ""), [actor]);
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;
  const [version, setVersion] = useState(0);

  useEffect(() => {
    scope.clear();
  }, [scope]);

  const invalidate = useCallback((reason: SyncReason) => {
    scope.invalidate(reason);
    setVersion((current) => current + 1);
    void refreshRef.current();
  }, [scope]);

  // Keep the focus effect independent of the caller's callback identity. An
  // inline `onRefresh` would otherwise re-run this effect on every render and
  // cause an infinite refresh loop when loading sets view state.
  useFocusEffect(useCallback(() => {
    if (!actor) return;
    scope.invalidate("focus");
    void refreshRef.current();
  }, [actor, scope]));

  return { invalidate, version };
}
