export interface MotionConfig {
  readonly animate: boolean;
  readonly duration: number;
  readonly easing: "linear" | "easeIn" | "easeOut";
  /** Background refresh never animates rows, regardless of the setting. */
  readonly refreshAnimation: boolean;
}

const MAX_DURATION_MS = 240;

export function durationFor(reduced: boolean, base: number): number {
  if (reduced) return 0;
  if (typeof base !== "number" || !Number.isFinite(base)) return 0;
  return Math.min(MAX_DURATION_MS, Math.max(0, Math.round(base)));
}

export function motionFor(reduced: boolean): MotionConfig {
  const duration = durationFor(reduced, 180);
  return {
    animate: duration > 0,
    duration,
    easing: reduced ? "linear" : "easeOut",
    refreshAnimation: false,
  };
}
