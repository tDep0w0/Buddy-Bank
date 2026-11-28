import { t, type StringKey } from "./strings";

export type ConfirmationKind =
  | "delete"
  | "reversal"
  | "confirm"
  | "dispute"
  | "cancel"
  | "remove"
  | "archive"
  | "discard"
  | "none";

export interface Consequence {
  readonly title: string;
  readonly message: string;
  readonly consequence: string;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
  readonly destructive: boolean;
}

interface ConsequenceCopy {
  readonly titleKey: StringKey;
  readonly consequenceKey: StringKey;
  readonly confirmKey: StringKey;
  readonly destructive: boolean;
}

const COPY: Record<ConfirmationKind, ConsequenceCopy> = {
  delete: {
    titleKey: "confirm.delete.title",
    consequenceKey: "confirm.delete.consequence",
    confirmKey: "common.delete",
    destructive: true,
  },
  reversal: {
    titleKey: "confirm.reversal.title",
    consequenceKey: "confirm.reversal.consequence",
    confirmKey: "common.confirm",
    destructive: true,
  },
  confirm: {
    titleKey: "confirm.confirm.title",
    consequenceKey: "confirm.confirm.consequence",
    confirmKey: "common.confirm",
    destructive: true,
  },
  dispute: {
    titleKey: "confirm.dispute.title",
    consequenceKey: "confirm.dispute.consequence",
    confirmKey: "common.confirm",
    destructive: false,
  },
  cancel: {
    titleKey: "confirm.cancel.title",
    consequenceKey: "confirm.cancel.consequence",
    confirmKey: "common.discard",
    destructive: true,
  },
  remove: {
    titleKey: "confirm.remove.title",
    consequenceKey: "confirm.remove.consequence",
    confirmKey: "common.delete",
    destructive: true,
  },
  archive: {
    titleKey: "confirm.archive.title",
    consequenceKey: "confirm.archive.consequence",
    confirmKey: "common.confirm",
    destructive: false,
  },
  discard: {
    titleKey: "confirm.discard.title",
    consequenceKey: "confirm.discard.consequence",
    confirmKey: "common.discard",
    destructive: true,
  },
  none: {
    titleKey: "confirm.none.title",
    consequenceKey: "confirm.none.consequence",
    confirmKey: "common.done",
    destructive: false,
  },
};

/** Accept concrete call-site kinds (e.g. `delete-expense`) as well as canonical ones. */
export function normalizeConfirmationKind(kind: ConfirmationKind | string): ConfirmationKind {
  if (typeof kind !== "string") return "none";
  const value = kind.toLowerCase();
  if (value === "none" || value === "") return "none";
  if (value.includes("reverse") || value.includes("reversal")) return "reversal";
  if (value.includes("dispute")) return "dispute";
  if (value.includes("delete")) return "delete";
  if (value.includes("discard")) return "discard";
  if (value.includes("remove")) return "remove";
  if (value.includes("archive")) return "archive";
  if (value.includes("cancel")) return "cancel";
  if (value.includes("confirm")) return "confirm";
  return "none";
}

export function confirmationFor(kind: ConfirmationKind | string): Consequence {
  const copy = COPY[normalizeConfirmationKind(kind)];
  const consequence = t(copy.consequenceKey);
  return {
    title: t(copy.titleKey),
    message: consequence,
    consequence,
    confirmLabel: t(copy.confirmKey),
    cancelLabel: t("common.cancel"),
    destructive: copy.destructive,
  };
}

export function requiresConfirmation(kind: ConfirmationKind | string): boolean {
  return normalizeConfirmationKind(kind) !== "none";
}
