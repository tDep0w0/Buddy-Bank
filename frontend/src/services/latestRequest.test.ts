import { describe, expect, it } from "vitest";
import { createLatestRequest } from "./latestRequest";
import { createSubmissionGate } from "./money";

describe("cancellation, retry and duplicate-tap guards", () => {
  it("applies only the newest scan result and lets a retry commit again", () => {
    const request = createLatestRequest();
    const cancelled = request.start();
    const retry = request.start();
    expect(cancelled()).toBe(false);
    expect(retry()).toBe(true);
    request.invalidate();
    expect(retry()).toBe(false);
    const afterLogout = request.start();
    expect(afterLogout()).toBe(true);
  });

  it("ignores a second tap while the first request is in flight", async () => {
    const gate = createSubmissionGate();
    let release!: () => void;
    const first = gate.run(() => new Promise<string>((resolve) => { release = () => resolve("prepared"); }));
    expect(await gate.run(() => Promise.resolve("duplicate"))).toBeUndefined();
    release();
    await expect(first).resolves.toBe("prepared");
    await expect(gate.run(() => Promise.resolve("retry"))).resolves.toBe("retry");
  });
});
