/**
 * Shared English copy for Phase 11 UI, errors and accessibility labels.
 * Dependency-free so pure helpers can reuse it in Vitest without RN mocks.
 */
export const STRINGS = {
  "state.loading": "Loading…",
  "state.refreshing": "Refreshing…",
  "state.notAvailable": "Not available",
  "state.retry": "Try again",
  "state.empty.groups": "No groups yet",
  "state.empty.friends": "No friends yet",
  "state.empty.activity": "No activity yet",
  "state.empty.spending": "No spending yet",
  "state.empty.search": "No matches",
  "state.empty.archived": "Nothing archived",

  "error.generic": "Something went wrong. Please try again.",
  "error.unauthorized": "Please sign in again.",
  "error.forbidden": "You don't have access to this.",
  "error.notFound": "We couldn't find this item.",
  "error.conflict": "This changed elsewhere. Refresh and try again.",
  "error.gone": "This item is no longer available.",
  "error.precondition": "This item changed. Refresh and try again.",
  "error.validation": "Check the details and try again.",
  "error.rateLimited": "Too many attempts. Please wait and try again.",
  "error.timeout": "The request timed out. Check your connection and try again.",
  "error.network": "You appear to be offline. Check your connection.",
  "error.unavailable": "The service is unavailable. Try again in a moment.",
  "error.server": "We couldn't complete that. Please try again.",

  "common.cancel": "Cancel",
  "common.confirm": "Confirm",
  "common.delete": "Delete",
  "common.save": "Save",
  "common.discard": "Discard changes",
  "common.keepEditing": "Keep editing",
  "common.continue": "Continue",
  "common.back": "Back",
  "common.refresh": "Refresh",
  "common.retry": "Try again",
  "common.done": "Done",
  "common.action": "Action",

  "input.amount": "Amount",
  "input.number": "Number",
  "input.search": "Search",
  "input.default": "Text",
  "input.email": "Email",
  "input.password": "Password",

  "toast.generic.success": "Saved.",
  "toast.generic.info": "Updated.",
  "toast.generic.warning": "Please review this item.",
  "toast.generic.error": "That action failed.",
  "toast.action.saved": "Saved.",
  "toast.action.expenseCreated": "Expense added.",
  "toast.action.expenseUpdated": "Expense updated.",
  "toast.action.expenseDeleted": "Expense deleted.",
  "toast.action.groupCreated": "Group created.",
  "toast.action.friendAdded": "Friend added.",
  "toast.action.paymentReported": "Payment reported.",
  "toast.action.paymentConfirmed": "Payment confirmed.",
  "toast.action.receiptAttached": "Receipt attached.",
  "toast.action.profileUpdated": "Profile updated.",
  "toast.action.copied": "Copied.",

  "confirm.delete.title": "Delete this item?",
  "confirm.delete.consequence":
    "This permanently deletes the item for everyone in the group. This cannot be undone.",
  "confirm.reversal.title": "Reverse this payment?",
  "confirm.reversal.consequence":
    "The payment will be reversed for everyone in the group. This cannot be undone.",
  "confirm.confirm.title": "Confirm this payment?",
  "confirm.confirm.consequence": "The payment will be marked confirmed for everyone in the group.",
  "confirm.dispute.title": "Dispute this payment?",
  "confirm.dispute.consequence": "The payment will be marked disputed and the group will be notified.",
  "confirm.cancel.title": "Discard your changes?",
  "confirm.cancel.consequence": "Your unsaved changes will be lost.",
  "confirm.remove.title": "Remove this member?",
  "confirm.remove.consequence": "They will lose access to this group.",
  "confirm.archive.title": "Archive this group?",
  "confirm.archive.consequence": "The group will be hidden from your active groups. It can be restored later.",
  "confirm.discard.title": "Discard this draft?",
  "confirm.discard.consequence": "Your draft and any attached receipt will be lost.",
  "confirm.none.title": "",
  "confirm.none.consequence": "",

  "offline.confirmed": "Confirmed.",
  "offline.notConfirmed": "Not confirmed. We'll check before you try again.",
  "offline.savedOnDevice": "Saved on this device. Not sent yet.",
  "offline.conflict": "This changed elsewhere. Refresh before trying again.",

  "status.confirmed": "Confirmed",
  "status.pending": "Pending",
  "status.reported": "Reported, not confirmed",
  "status.appliedLegacy": "Paid in an older version; not confirmed here",
  "status.settled": "Settled up",
  "status.disputed": "Disputed",
  "status.unavailable": "Not available",
  "status.archived": "Archived",
  "status.readOnly": "Read only",
  "status.transfer": "Transfer, not spending",
} as const;

export type StringKey = keyof typeof STRINGS;

/** Lookup with a deterministic fallback: an unknown key is returned unchanged. */
export function t(key: StringKey | string): string {
  return Object.prototype.hasOwnProperty.call(STRINGS, key) ? STRINGS[key as StringKey] : key;
}

/** Format integer cents as a dollar label. Invalid values never render a misleading amount. */
export function moneyLabel(cents: number): string {
  if (!Number.isFinite(cents)) return "$0.00";
  const whole = Math.trunc(cents);
  const sign = whole < 0 ? "-" : "";
  const magnitude = Math.abs(whole);
  const dollars = Math.floor(magnitude / 100);
  const pennies = String(magnitude % 100).padStart(2, "0");
  return `${sign}$${dollars}.${pennies}`;
}
