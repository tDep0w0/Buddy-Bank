import {
  activityDescription,
  activityIsAvailable,
  type ActivityRead,
} from "./activity";
import { formatCents, parseStoredMoneyToCents } from "./money";

export type NavigableActivity = Pick<
  ActivityRead,
  "id" | "event_type" | "subject_type" | "subject_id" | "metadata"
> &
  Partial<
    Pick<
      ActivityRead,
      "group_id" | "group_name" | "actor_id" | "actor_name" | "amount" | "created_at"
    >
  > & {
    archived?: boolean;
    group_archived?: boolean;
    archived_at?: string | null;
  };

export type ActivityRoute =
  | "/otherTab/expense-detail"
  | "/otherTab/expense-detail/index"
  | "/otherTab/groupDetail";

export type ActivityNavigation = {
  route?: ActivityRoute;
  params?: { id: string };
  label: string;
  readOnly: boolean;
};

function valueIsTrue(value: unknown): boolean {
  return value === true;
}

function hasText(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function isDeletedOrUnavailable(event: NavigableActivity): boolean {
  const metadata = event.metadata ?? {};
  return (
    !activityIsAvailable(event as ActivityRead) ||
    !hasText(event.subject_id) ||
    valueIsTrue(metadata.deleted) ||
    valueIsTrue(metadata.unavailable) ||
    valueIsTrue(metadata.subject_deleted) ||
    valueIsTrue(metadata.missing) ||
    /deleted/.test(event.event_type)
  );
}

function isArchived(event: NavigableActivity): boolean {
  const metadata = event.metadata ?? {};
  const archivedAt = metadata.archived_at;
  return (
    event.archived === true ||
    event.group_archived === true ||
    valueIsTrue(metadata.archived) ||
    valueIsTrue(metadata.group_archived) ||
    hasText(event.archived_at) ||
    hasText(archivedAt)
  );
}

function amountSuffix(event: NavigableActivity): string | null {
  if (event.amount === undefined || event.amount === null) return "";
  if (typeof event.amount !== "string" || !event.amount.trim()) return null;
  try {
    return ` · $${formatCents(parseStoredMoneyToCents(event.amount))}`;
  } catch {
    return null;
  }
}

/**
 * Resolves an authorized activity row to an Expo Router destination. Deleted,
 * unavailable, unknown and non-navigable subjects never receive a route;
 * events in archived groups stay viewable but read-only.
 */
export function activityLink(
  event: NavigableActivity,
  actorId?: string | null,
): ActivityNavigation {
  if (!event || typeof event !== "object") {
    return { label: "The original record is no longer available.", readOnly: true };
  }

  if (isDeletedOrUnavailable(event)) {
    return { label: activityDescription(event as ActivityRead), readOnly: true };
  }

  const suffix = amountSuffix(event);
  if (suffix === null) {
    return { label: "Activity amount unavailable", readOnly: true };
  }

  const hasActor = hasText(event.actor_id) || hasText(event.actor_name);
  const base = activityDescription(event as ActivityRead);
  const label = `${hasActor ? base : `Earlier activity: ${base}`}${suffix}`;
  const archived = isArchived(event);

  const expenseSubject =
    event.subject_type === "expense" || event.subject_type === "expense_item";
  if (expenseSubject) {
    return {
      route: "/otherTab/expense-detail",
      params: { id: event.subject_id },
      label,
      readOnly: archived,
    };
  }

  if (hasText(event.group_id)) {
    return {
      route: "/otherTab/groupDetail",
      params: { id: event.group_id ?? "" },
      label,
      readOnly: archived,
    };
  }

  // `actorId` is intentionally accepted for signature symmetry with callers,
  // but an authenticated route never depends on guessing subject ownership.
  void actorId;
  return { label, readOnly: true };
}
