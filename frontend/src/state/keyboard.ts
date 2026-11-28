import { t, type StringKey } from "./strings";

export type InputKind = "decimal" | "number" | "search" | "default" | "text" | "email" | "password";

/** Plain serializable props: no React Native values or imports are needed. */
export interface KeyboardProps {
  readonly keyboardType: "decimal-pad" | "number-pad" | "default" | "search" | "email-address";
  readonly returnKeyType: "done" | "search" | "next";
  readonly autoCapitalize: "none" | "sentences" | "words";
  readonly autoCorrect: boolean;
  readonly secureTextEntry: boolean;
  readonly maxLength: number;
  readonly label: string;
}

const NONE: KeyboardProps = {
  keyboardType: "default",
  returnKeyType: "done",
  autoCapitalize: "none",
  autoCorrect: false,
  secureTextEntry: false,
  maxLength: 80,
  label: t("input.default"),
};

const CONFIG: Record<InputKind, KeyboardProps> = {
  decimal: { ...NONE, keyboardType: "decimal-pad", maxLength: 12, label: t("input.amount") },
  number: { ...NONE, keyboardType: "number-pad", maxLength: 9, label: t("input.number") },
  search: { ...NONE, returnKeyType: "search", maxLength: 80, label: t("input.search") },
  default: { ...NONE, autoCapitalize: "sentences", autoCorrect: true, maxLength: 120 },
  text: { ...NONE, autoCapitalize: "sentences", autoCorrect: true, maxLength: 120 },
  email: { ...NONE, keyboardType: "email-address", maxLength: 120, label: t("input.email") },
  password: { ...NONE, secureTextEntry: true, maxLength: 64, label: t("input.password") },
};

const INPUT_KEYS: Record<InputKind, StringKey> = {
  decimal: "input.amount",
  number: "input.number",
  search: "input.search",
  default: "input.default",
  text: "input.default",
  email: "input.email",
  password: "input.password",
};

/** Decimal amounts use the decimal pad; unknown kinds fall back to safe text input. */
export function keyboardProps(kind: InputKind | string): KeyboardProps {
  if (typeof kind !== "string" || !Object.prototype.hasOwnProperty.call(CONFIG, kind)) {
    return { ...CONFIG.default };
  }
  const canonical = kind as InputKind;
  return { ...CONFIG[canonical], label: t(INPUT_KEYS[canonical]) };
}
