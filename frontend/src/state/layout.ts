export interface LayoutInsets {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

export interface LayoutResult {
  readonly columns: number;
  readonly padding: number;
  readonly minHit: number;
  readonly compact: boolean;
  readonly lines: number;
  readonly contentWidth: number;
  readonly horizontalInset: number;
}

function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function inset(value: number | undefined): number {
  return Math.max(0, finiteOr(value, 0));
}

/**
 * Synthetic safe-area/layout calculation. Touch targets never drop below 44
 * points and grow with font scale; compact screens truncate to one line.
 */
export function layoutFor(
  width: number,
  insets: LayoutInsets = {},
  fontScale = 1,
): LayoutResult {
  const screenWidth = Math.max(1, finiteOr(width, 375));
  const scale = Math.min(2, Math.max(1, finiteOr(fontScale, 1)));
  const left = inset(insets?.left);
  const right = inset(insets?.right);
  const horizontalInset = left + right;
  const contentWidth = Math.max(0, screenWidth - horizontalInset);
  const compact = contentWidth < 420 || scale >= 1.5;
  const columns = contentWidth < 420 ? 1 : contentWidth < 800 ? 2 : 3;
  const padding = Math.min(32, Math.max(12, Math.round(16 * scale + Math.max(left, right) / 2)));
  const minHit = Math.max(44, Math.round(44 * scale));

  return {
    columns,
    padding,
    minHit,
    compact,
    lines: compact ? 1 : 2,
    contentWidth,
    horizontalInset,
  };
}
