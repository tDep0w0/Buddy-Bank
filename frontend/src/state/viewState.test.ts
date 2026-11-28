import { describe, expect, it } from "vitest";
import {
  busyLabel,
  initialViewState,
  shouldShowContent,
  shouldShowSkeleton,
  viewStateFor,
} from "./viewState";

describe("view phases", () => {
  it("starts with a busy skeleton and loaded content never shows one", () => {
    expect(initialViewState).toEqual({ phase: "initial", hasLoaded: false, message: "" });
    expect(shouldShowSkeleton(initialViewState)).toBe(true);
    expect(shouldShowContent(initialViewState)).toBe(false);
    expect(busyLabel(initialViewState)).toBe("Loading…");

    const ready = viewStateFor("success", initialViewState);
    expect(ready).toEqual({ phase: "ready", hasLoaded: true, message: "" });
    expect(shouldShowSkeleton(ready)).toBe(false);
    expect(shouldShowContent(ready)).toBe(true);
    expect(busyLabel(ready)).toBe("");
  });

  it("keeps content mounted during background refresh without flicker", () => {
    const ready = viewStateFor("loaded", initialViewState);
    const refreshing = viewStateFor("refresh", ready);
    expect(refreshing).toEqual({ phase: "refreshing", hasLoaded: true, message: "" });
    expect(shouldShowContent(refreshing)).toBe(true);
    expect(shouldShowSkeleton(refreshing)).toBe(false);
    expect(busyLabel(refreshing)).toBe("Refreshing…");
  });

  it("treats a first refresh as initial loading, not background refresh", () => {
    const refreshing = viewStateFor("refreshing", initialViewState);
    expect(refreshing.phase).toBe("initial");
    expect(shouldShowSkeleton(refreshing)).toBe(true);
  });

  it("shows contextual error and unavailable states with safe messages", () => {
    const error = viewStateFor("error", initialViewState, "Please sign in again.");
    expect(error).toEqual({
      phase: "error",
      hasLoaded: false,
      message: "Please sign in again.",
      error: "Please sign in again.",
    });
    expect(shouldShowContent(error)).toBe(false);
    expect(viewStateFor("error", initialViewState).error).toBe(
      "Something went wrong. Please try again.",
    );

    const unavailable = viewStateFor("unavailable", initialViewState);
    expect(unavailable).toEqual({
      phase: "unavailable",
      hasLoaded: true,
      message: "Not available",
    });
    expect(shouldShowContent(unavailable)).toBe(false);
    expect(shouldShowSkeleton(unavailable)).toBe(false);
  });

  it("preserves loaded history across a failed refresh and resets explicitly", () => {
    const ready = viewStateFor("success", initialViewState);
    const failedRefresh = viewStateFor("failed", ready, "Check your connection.");
    expect(failedRefresh.hasLoaded).toBe(true);
    expect(failedRefresh.phase).toBe("error");
    expect(shouldShowContent(failedRefresh)).toBe(false);
    expect(viewStateFor("reset", failedRefresh)).toEqual(initialViewState);
  });

  it("accepts the start/success event aliases used by hooks", () => {
    const loading = viewStateFor("load-start", initialViewState);
    expect(loading.phase).toBe("initial");
    const ready = viewStateFor("load-success", loading);
    expect(ready).toMatchObject({ phase: "ready", hasLoaded: true });
    expect(viewStateFor("refresh-start", ready).phase).toBe("refreshing");
    expect(viewStateFor("refresh-success", ready).phase).toBe("ready");
    expect(viewStateFor("refresh-error", ready, "Offline").error).toBe("Offline");
  });

  it("ignores unrecognized events and reports empty states as loaded", () => {
    const ready = viewStateFor("success", initialViewState);
    expect(viewStateFor("mystery", ready)).toBe(ready);
    const empty = viewStateFor("empty", ready);
    expect(empty).toEqual({ phase: "empty", hasLoaded: true, message: "" });
    expect(shouldShowContent(empty)).toBe(true);
  });
});
