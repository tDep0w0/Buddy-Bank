import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState } from "react";
import { createSyncScope, type SyncReason } from "@/state/sync";

/**
 * Actor-scoped invalidation on focus and after mutations. This is not a
 * realtime claim; it only refreshes when the app tells it something changed.
 */
export function useSyncInvalidation(
  actor: string | null,
  onRefresh: () => void | Promise<void>,
) {
  const scopeRef = useRef<ReturnType<typeof createSyncScope> | null>(null);
  if (!scopeRef.current) scopeRef.current = createSyncScope(actor ?? "");
  const scope = scopeRef.current;
  const [version, setVersion] = useState(0);

  useEffect(() => {
    scope.clear();
  }, [actor, scope]);

  const invalidate = useCallback((reason: SyncReason) => {
    scope.invalidate(reason);
    setVersion((current) => current + 1);
    void onRefresh();
  }, [scope, onRefresh]);

  useFocusEffect(useCallback(() => {
    if (!actor) return;
    scope.invalidate("focus");
    void onRefresh();
  }, [actor, scope, onRefresh]));

  return { invalidate, version };
}
