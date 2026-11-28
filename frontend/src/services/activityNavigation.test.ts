import { describe, expect, it } from "vitest";
import { activityLink, type NavigableActivity } from "./activityNavigation";

const event = (overrides: Partial<NavigableActivity> = {}): NavigableActivity => ({
  id: "event-1",
  group_id: "group-1",
  event_type: "expense_created",
  actor_id: "actor-1",
  actor_name: "Alex",
  subject_type: "expense",
  subject_id: "expense-1",
  amount: "12.34",
  metadata: { description: "Dinner" },
  created_at: "2026-11-27T12:00:00Z",
  ...overrides,
});

describe("activityLink", () => {
  it("links available expense subjects to expense detail", () => {
    expect(activityLink(event(), "actor-1")).toEqual({
      route: "/otherTab/expense-detail",
      params: { id: "expense-1" },
      label: "Alex added Dinner. · $12.34",
      readOnly: false,
    });
  });

  it("removes the route for deleted subjects", () => {
    const result = activityLink(
      event({ metadata: { deleted: true, description: "Dinner" } }),
      "actor-1",
    );

    expect(result.route).toBeUndefined();
    expect(result.params).toBeUndefined();
    expect(result.readOnly).toBe(true);
    expect(result.label).toBe("The original record is no longer available.");
  });

  it("removes the route for explicitly unavailable subjects", () => {
    const result = activityLink(event({ metadata: { unavailable: true } }), "actor-1");

    expect(result.route).toBeUndefined();
    expect(result.readOnly).toBe(true);
  });

  it("removes the route for expense deletion events", () => {
    const result = activityLink(
      event({ event_type: "expense_deleted", subject_type: "expense" }),
      "actor-1",
    );

    expect(result.route).toBeUndefined();
    expect(result.readOnly).toBe(true);
  });

  it("marks archived group events read-only while keeping their destination", () => {
    const result = activityLink(
      event({ metadata: { archived: true, description: "Dinner" } }),
      "actor-1",
    );

    expect(result.route).toBe("/otherTab/expense-detail");
    expect(result.readOnly).toBe(true);
  });

  it("keeps archived events read-only when the flag comes from group metadata", () => {
    const result = activityLink(
      event({ group_archived: true, archived_at: "2026-01-01T00:00:00Z" }),
      "actor-1",
    );

    expect(result.readOnly).toBe(true);
  });

  it("unlinks unknown event types", () => {
    const result = activityLink(event({ event_type: "mystery_event" }), "actor-1");

    expect(result.route).toBeUndefined();
    expect(result.label).toBe("The original record is no longer available.");
  });

  it("uses neutral historical copy when the actor is unknown", () => {
    const result = activityLink(
      event({ actor_id: null, actor_name: null, metadata: {} }),
      "actor-1",
    );

    expect(result.route).toBe("/otherTab/expense-detail");
    expect(result.label).toContain("Earlier activity:");
    expect(result.label).toContain("Someone");
  });

  it("formats exact integer cents and rejects malformed amounts", () => {
    const tiny = activityLink(event({ amount: "0.01", metadata: {} }), "actor-1");
    expect(tiny.label).toContain("$0.01");

    const broken = activityLink(event({ amount: "1.234", metadata: {} }), "actor-1");
    expect(broken.route).toBeUndefined();
    expect(broken.readOnly).toBe(true);
    expect(broken.label).toBe("Activity amount unavailable");
  });

  it("routes non-expense subjects to the authorized group destination", () => {
    const result = activityLink(
      event({
        event_type: "payment_confirmed",
        subject_type: "settlement",
        subject_id: "settlement-1",
        metadata: {},
      }),
      "actor-1",
    );

    expect(result.route).toBe("/otherTab/groupDetail");
    expect(result.params).toEqual({ id: "group-1" });
    expect(result.readOnly).toBe(false);
  });

  it("refuses to route an event without a durable subject id", () => {
    const result = activityLink(event({ subject_id: "", metadata: {} }), "actor-1");

    expect(result.route).toBeUndefined();
    expect(result.params).toBeUndefined();
  });
});
