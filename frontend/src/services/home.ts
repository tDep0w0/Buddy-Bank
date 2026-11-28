import type { ActivityRead } from "./activity";
import type { PaymentReportItem, SharedGroup } from "./finance";
import { sortActivity } from "./groupActivityOrder";
import { formatCents, parseStoredMoneyToCents } from "./money";

/** Structural group row: works with both summary rows and group-list rows. */
export type HomeGroupRow = Pick<SharedGroup, "id" | "name"> &
  Partial<
    Pick<
      SharedGroup,
      "image_url" | "archived" | "membership" | "direct" | "you_owe" | "owed_to_you"
    >
  > & {
    archived_at?: string | null;
    active?: boolean;
  };

/** One authorized summary row, never a single loaded page of rows. */
export type HomeSummaryRow = {
  you_owe: string;
  owed_to_you: string;
  net?: string;
  groups?: readonly HomeGroupRow[];
};

export type HomeActivityRow = Pick<
  ActivityRead,
  "id" | "group_id" | "created_at" | "event_type" | "subject_type" | "subject_id" | "metadata"
> &
  Partial<Pick<ActivityRead, "group_name" | "actor_id" | "actor_name" | "amount">>;

export type HomeReportRow = Pick<PaymentReportItem, "status" | "amount"> & {
  id?: string;
  group_id?: string;
};

export type ProjectHomeInput = {
  summaries: readonly HomeSummaryRow[];
  activity: readonly HomeActivityRow[];
  reports: readonly HomeReportRow[];
  /** Optional group metadata (e.g. archived_at); never used as a money source. */
  groups?: readonly HomeGroupRow[];
};

export type HomeGroupCard = {
  id: string;
  name: string;
  label: string;
  archived: boolean;
  direct: boolean;
  youOweCents: number;
  owedToYouCents: number;
  youOweLabel: string;
  owedToYouLabel: string;
};

export type HomeProjection = {
  youOweCents: number;
  owedToYouCents: number;
  netCents: number;
  activeGroups: HomeGroupCard[];
  archivedGroups: HomeGroupCard[];
  recentActivity: HomeActivityRow[];
  pendingReportsCents: number;
  unavailable: boolean;
  youOweLabel: string;
  owedToYouLabel: string;
  netLabel: string;
  pendingReportsLabel: string;
};

type ParseState = { unavailable: boolean };

function readCents(value: unknown, required: boolean, state: ParseState): number {
  if (value === undefined || value === null) {
    if (required) state.unavailable = true;
    return 0;
  }
  if (typeof value !== "string") {
    state.unavailable = true;
    return 0;
  }
  try {
    return parseStoredMoneyToCents(value);
  } catch {
    state.unavailable = true;
    return 0;
  }
}

function rows(value: unknown, state: ParseState): readonly unknown[] {
  if (Array.isArray(value)) return value;
  state.unavailable = true;
  return [];
}

function isArchived(row: HomeGroupRow): boolean {
  const archivedAt = row.archived_at;
  return (
    row.archived === true ||
    row.membership === "historical" ||
    row.active === false ||
    (typeof archivedAt === "string" && archivedAt.trim().length > 0)
  );
}

function groupLabel(row: HomeGroupRow, archived: boolean): string {
  const name = typeof row.name === "string" && row.name.trim() ? row.name.trim() : "Group";
  const tags = [archived ? "Archived" : "", row.direct === true ? "Direct" : ""].filter(Boolean);
  return tags.length ? `${name} (${tags.join(", ")})` : name;
}

function emptyProjection(unavailable: boolean, labels: Omit<HomeProjection, "unavailable"> | null): HomeProjection {
  if (!unavailable && labels) return { ...labels, unavailable: false };
  return {
    youOweCents: 0,
    owedToYouCents: 0,
    netCents: 0,
    activeGroups: [],
    archivedGroups: [],
    recentActivity: [],
    pendingReportsCents: 0,
    youOweLabel: "Not available",
    owedToYouLabel: "Not available",
    netLabel: "Not available",
    pendingReportsLabel: "Not available",
    unavailable: true,
  };
}

/**
 * Projects Home from complete authorized summary rows. Activity and group-list
 * rows are metadata only: their page amounts are never summed into a total.
 * Pending payment reports are reported separately and never change balances.
 */
export function projectHome(input: ProjectHomeInput): HomeProjection {
  const state: ParseState = { unavailable: false };
  const source = input && typeof input === "object" ? input : null;
  if (!source) return emptyProjection(true, null);

  const summaries = rows(source.summaries, state);
  const activity = rows(source.activity, state) as HomeActivityRow[];
  const reports = rows(source.reports, state) as HomeReportRow[];
  const metadataGroups = source.groups === undefined ? [] : rows(source.groups, state);

  let youOweCents = 0;
  let owedToYouCents = 0;
  const cards = new Map<string, HomeGroupCard>();

  const addGroup = (value: unknown): void => {
    if (!value || typeof value !== "object") {
      state.unavailable = true;
      return;
    }
    const row = value as HomeGroupRow;
    if (typeof row.id !== "string" || !row.id.trim()) {
      state.unavailable = true;
      return;
    }
    const archived = isArchived(row);
    const card: HomeGroupCard = {
      id: row.id,
      name: typeof row.name === "string" ? row.name : "Group",
      label: groupLabel(row, archived),
      archived,
      direct: row.direct === true,
      youOweCents: readCents(row.you_owe, false, state),
      owedToYouCents: readCents(row.owed_to_you, false, state),
      youOweLabel: "",
      owedToYouLabel: "",
    };
    const existing = cards.get(row.id);
    if (existing) {
      // A group repeated across friend summaries is one group, not two rows.
      existing.archived = existing.archived || archived;
      existing.direct = existing.direct || card.direct;
      existing.label = groupLabel({ ...row, archived: existing.archived, direct: existing.direct }, existing.archived);
      return;
    }
    cards.set(row.id, card);
  };

  for (const value of summaries) {
    if (!value || typeof value !== "object") {
      state.unavailable = true;
      continue;
    }
    const summary = value as HomeSummaryRow;
    youOweCents += readCents(summary.you_owe, true, state);
    owedToYouCents += readCents(summary.owed_to_you, true, state);
    if (summary.net !== undefined) readCents(summary.net, true, state);
    const summaryGroups = summary.groups === undefined ? [] : rows(summary.groups, state);
    for (const group of summaryGroups) addGroup(group);
  }
  for (const group of metadataGroups) addGroup(group);

  // A caller may pass the complete `/friends/summary` group rows directly as
  // `groups`. With no separate summary rows, those complete rows are the only
  // authorized money source; a loaded activity page is still never summed.
  if (summaries.length === 0 && cards.size > 0) {
    for (const card of cards.values()) {
      youOweCents += card.youOweCents;
      owedToYouCents += card.owedToYouCents;
    }
  }

  let pendingReportsCents = 0;
  for (const value of reports) {
    if (!value || typeof value !== "object") {
      state.unavailable = true;
      continue;
    }
    const report = value as HomeReportRow;
    if (report.status !== "reported") continue;
    // Reservations are surfaced, never folded into the confirmed balances.
    pendingReportsCents += readCents(report.amount, true, state);
  }

  const netCents = owedToYouCents - youOweCents;
  const enriched = [...cards.values()].map((card) => ({
    ...card,
    youOweLabel: `$${formatCents(card.youOweCents)}`,
    owedToYouLabel: `$${formatCents(card.owedToYouCents)}`,
  }));

  return emptyProjection(state.unavailable, {
    youOweCents,
    owedToYouCents,
    netCents,
    activeGroups: enriched.filter((card) => !card.archived),
    archivedGroups: enriched.filter((card) => card.archived),
    recentActivity: sortActivity(activity),
    pendingReportsCents,
    youOweLabel: `$${formatCents(youOweCents)}`,
    owedToYouLabel: `$${formatCents(owedToYouCents)}`,
    netLabel: `$${formatCents(netCents)}`,
    pendingReportsLabel: `$${formatCents(pendingReportsCents)}`,
  });
}
