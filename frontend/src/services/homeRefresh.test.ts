import { describe, expect, it, vi } from "vitest";
import { createHomeRefresh } from "./homeRefresh";

describe("Home refresh", () => {
  it("joins a pull with an existing focus refresh, then permits a retry", async () => {
    const refresh = createHomeRefresh();
    const load = vi.fn().mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce(undefined);
    const focus = refresh(load);
    expect(refresh(load)).toBe(focus);
    await expect(focus).rejects.toThrow("Offline");
    await refresh(load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("does not join in-flight work from the previous actor’s mount", async () => {
    const first = createHomeRefresh();
    const next = createHomeRefresh();
    let finish = () => {};
    const pending = first(() => new Promise<void>((resolve) => { finish = resolve; }));
    const nextLoad = vi.fn().mockResolvedValue(undefined);
    await next(nextLoad);
    expect(nextLoad).toHaveBeenCalledOnce();
    finish();
    await pending;
  });
});
