/** Only consequential actions are haptic candidates; navigation/taps are not. */
export type HapticEvent =
  | "success"
  | "confirm"
  | "error"
  | "tap"
  | "focus"
  | "refresh"
  | "navigation";

export type HapticType = "success" | "warning" | "error" | "none";

const MEANINGFUL: readonly string[] = ["success", "confirm", "error"];

export function shouldHaptic(event: HapticEvent | string, enabled: boolean): boolean {
  return enabled && typeof event === "string" && MEANINGFUL.includes(event);
}

export function hapticType(event: HapticEvent | string): HapticType {
  if (event === "success") return "success";
  if (event === "confirm") return "warning";
  if (event === "error") return "error";
  return "none";
}
