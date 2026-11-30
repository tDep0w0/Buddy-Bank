import { t } from "./strings";

export type ViewPhase = "initial" | "refreshing" | "ready" | "empty" | "error" | "unavailable";

/** Canonical events plus the aliases used by call sites that name the loading phase directly. */
export type ViewEvent =
  | "load"
  | "loading"
  | "load-start"
  | "refresh"
  | "refreshing"
  | "refresh-start"
  | "loaded"
  | "success"
  | "load-success"
  | "refresh-success"
  | "empty"
  | "error"
  | "failed"
  | "load-error"
  | "refresh-error"
  | "unavailable"
  | "reset";

export interface ViewState {
  readonly phase: ViewPhase;
  readonly hasLoaded: boolean;
  readonly message: string;
  /** Alias used by inline error panels; present only for error phases. */
  readonly error?: string;
}

export const initialViewState: ViewState = Object.freeze({
  phase: "initial" as const,
  hasLoaded: false,
  message: "",
});

/**
 * Pure reducer-style transition. A load/refresh after data has loaded is a
 * background refresh: `hasLoaded` stays true so rows remain mounted.
 */
export function viewStateFor(
  event: ViewEvent | string,
  state: ViewState = initialViewState,
  message?: string,
): ViewState {
  switch (event) {
    case "load":
    case "loading":
    case "load-start":
    case "refresh":
    case "refreshing":
    case "refresh-start":
      return state.hasLoaded
        ? { phase: "refreshing", hasLoaded: true, message: "" }
        : { ...initialViewState };
    case "loaded":
    case "success":
    case "load-success":
    case "refresh-success":
      return { phase: "ready", hasLoaded: true, message: "" };
    case "empty":
      return { phase: "empty", hasLoaded: true, message: "" };
    case "error":
    case "failed":
    case "load-error":
    case "refresh-error": {
      const errorText = message ?? t("error.generic");
      return {
        phase: "error",
        hasLoaded: state.hasLoaded,
        message: errorText,
        error: errorText,
      };
    }
    case "unavailable":
      return {
        phase: "unavailable",
        hasLoaded: true,
        message: message ?? t("state.notAvailable"),
      };
    case "reset":
      return { ...initialViewState };
    default:
      return state;
  }
}

export function shouldShowSkeleton(state: ViewState): boolean {
  return state.phase === "initial" && !state.hasLoaded;
}

export function shouldShowContent(state: ViewState): boolean {
  return (
    state.hasLoaded &&
    state.phase !== "initial" &&
    state.phase !== "error" &&
    state.phase !== "unavailable"
  );
}

/** Accessible busy announcement; empty when the view is not busy. */
export function busyLabel(state: ViewState): string {
  if (state.phase === "initial") return t("state.loading");
  if (state.phase === "refreshing") return t("state.refreshing");
  return "";
}
