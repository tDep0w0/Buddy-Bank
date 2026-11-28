export type ActivityRead = {
  id: string;
  group_id: string;
  group_name?: string | null;
  event_type: string;
  actor_id?: string | null;
  actor_name?: string | null;
  subject_type: string;
  subject_id: string;
  amount?: string | null;
  occurred_on?: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

const EVENT_LABELS: Record<string, string> = {
  expense_created: "Expense added",
  expense_edited: "Expense edited",
  expense_deleted: "Expense removed",
  refund_recorded: "Refund recorded",
  payment_reported: "Payment reported",
  payment_confirmed: "Payment confirmed",
  payment_disputed: "Payment disputed",
  payment_cancelled: "Payment cancelled",
  correction_requested: "Correction requested",
  correction_approved: "Correction approved",
  correction_rejected: "Correction rejected",
};

export const KNOWN_EVENT_TYPES = Object.keys(EVENT_LABELS);

export function activityLabel(eventType: string): string {
  return EVENT_LABELS[eventType] ?? "Account activity";
}

export function activityIsAvailable(event: ActivityRead): boolean {
  if (event.metadata?.deleted === true || event.metadata?.unavailable === true) return false;
  return event.event_type in EVENT_LABELS;
}

export function activityDescription(event: ActivityRead): string {
  if (!activityIsAvailable(event)) return "The original record is no longer available.";
  const actor = event.actor_name?.trim() || "Someone";
  const subject = typeof event.metadata?.description === "string"
    ? event.metadata.description.trim()
    : "";
  switch (event.event_type) {
    case "expense_created": return `${actor} added ${subject || "an expense"}.`;
    case "expense_edited": return `${actor} edited ${subject || "an expense"}.`;
    case "expense_deleted": return `${actor} removed ${subject || "an expense"}.`;
    case "refund_recorded": return `${actor} recorded a refund${subject ? ` for ${subject}` : ""}.`;
    case "payment_reported": return `${actor} reported an offline payment.`;
    case "payment_confirmed": return `${actor} confirmed an offline payment.`;
    case "payment_disputed": return `${actor} disputed a reported payment.`;
    case "payment_cancelled": return `${actor} cancelled a reported payment.`;
    case "correction_requested": return `${actor} requested a correction.`;
    case "correction_approved": return `${actor} approved a reversal.`;
    case "correction_rejected": return `${actor} rejected a correction request.`;
    default: return "The original record is no longer available.";
  }
}

export function activityTimestamp(event: ActivityRead): string {
  const date = new Date(event.created_at);
  if (Number.isNaN(date.getTime())) return "Recorded date unavailable";
  return date.toLocaleString();
}
