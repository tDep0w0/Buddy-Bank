import { useSyncExternalStore } from "react";
import { useLocalSearchParams } from "expo-router";
import { createReceiptDraftStore } from "./receiptDrafts";
import { supabase } from "./supabase";

export const reviewStore = createReceiptDraftStore();

// Keep the boundary active even while moving between review routes. Do not
// retain drafts on logout or when a different account acquires the session.
supabase.auth.onAuthStateChange((_event, session) => {
  reviewStore.setActor(session?.user.id ?? null);
});

export function useReviewActor() {
  return useSyncExternalStore(reviewStore.subscribe, reviewStore.getActor, () => null);
}

export function useRouteReviewDraft() {
  const { draftId } = useLocalSearchParams<{ draftId?: string }>();
  const id = typeof draftId === "string" ? draftId : "";
  const draft = useSyncExternalStore(reviewStore.subscribe, () => reviewStore.get(id), () => undefined);
  return { id, draft };
}
