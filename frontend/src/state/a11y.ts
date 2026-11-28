import { t, type StringKey } from "./strings";

export type PressableRole = "button" | "link" | "checkbox" | "switch" | "menuitem" | "tab";

export interface PressableA11yOptions {
  readonly hint?: string;
  readonly disabled?: boolean;
  readonly selected?: boolean;
  readonly busy?: boolean;
  readonly expanded?: boolean;
  readonly checked?: boolean;
  readonly role?: PressableRole;
  readonly value?: { readonly min?: number; readonly max?: number; readonly now?: number; readonly text?: string };
}

export interface PressableA11yProps {
  readonly accessible: true;
  readonly accessibilityRole: PressableRole;
  readonly accessibilityLabel: string;
  readonly accessibilityHint?: string;
  readonly accessibilityState: {
    readonly disabled: boolean;
    readonly selected: boolean;
    readonly busy: boolean;
    readonly expanded?: boolean;
    readonly checked?: boolean;
  };
  readonly accessibilityValue?: PressableA11yOptions["value"];
}

/** Serializable accessibility props with explicit roles and states. */
export function pressableA11y(label: string, options: PressableA11yOptions = {}): PressableA11yProps {
  const accessibilityState: {
    disabled: boolean;
    selected: boolean;
    busy: boolean;
    expanded?: boolean;
    checked?: boolean;
  } = {
    disabled: options.disabled === true,
    selected: options.selected === true,
    busy: options.busy === true,
  };
  if (options.expanded !== undefined) accessibilityState.expanded = options.expanded;
  if (options.checked !== undefined) accessibilityState.checked = options.checked;

  const props: {
    accessible: true;
    accessibilityRole: PressableRole;
    accessibilityLabel: string;
    accessibilityHint?: string;
    accessibilityState: typeof accessibilityState;
    accessibilityValue?: PressableA11yOptions["value"];
  } = {
    accessible: true,
    accessibilityRole: options.role ?? "button",
    accessibilityLabel: label && label.trim() ? label.trim() : t("common.action"),
    accessibilityState,
  };
  if (options.hint && options.hint.trim()) props.accessibilityHint = options.hint.trim();
  if (options.value) props.accessibilityValue = { ...options.value };
  return props;
}

const STATUS_KEYS: Record<string, StringKey> = {
  confirmed: "status.confirmed",
  pending: "status.pending",
  reported: "status.reported",
  applied_legacy: "status.appliedLegacy",
  appliedlegacy: "status.appliedLegacy",
  settled: "status.settled",
  settledup: "status.settled",
  disputed: "status.disputed",
  unavailable: "status.unavailable",
  archived: "status.archived",
  readonly: "status.readOnly",
  transfer: "status.transfer",
};

/** Text status labels: financial status is never communicated by color alone. */
export function statusLabel(kind: string | null | undefined): string {
  if (typeof kind !== "string") return t("status.unavailable");
  const key = STATUS_KEYS[kind.toLowerCase()];
  return key ? t(key) : t("status.unavailable");
}
