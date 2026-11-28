import { describe, expect, it } from "vitest";
import { cacheKey, cachePolicy, clearOnActorChange, type ImageCacheEntry } from "./imageCache";

const PATH = "group-1/8fd1f0f6-0f7a-4b9c-9b0d-2f3f9b1a6c11.jpg";

const entry = (overrides: Partial<ImageCacheEntry> = {}): ImageCacheEntry => ({
  actor: "actor-1",
  durablePath: PATH,
  version: 2,
  ...overrides,
});

describe("cacheKey", () => {
  it("includes actor, durable path and version", () => {
    const key = cacheKey("actor-1", PATH, 2);
    expect(key).toContain(encodeURIComponent("actor-1"));
    expect(key).toContain(encodeURIComponent(PATH));
    expect(key).toContain("2");
    expect(key).toBe(cacheKey("actor-1", PATH, 2));
  });

  it("separates actors, versions and paths", () => {
    expect(cacheKey("actor-1", PATH, 2)).not.toBe(cacheKey("actor-2", PATH, 2));
    expect(cacheKey("actor-1", PATH, 2)).not.toBe(cacheKey("actor-1", PATH, 3));
    expect(cacheKey("actor-1", PATH, 2)).not.toBe(cacheKey("actor-1", "other/path.jpg", 2));
  });

  it("refuses empty identity parts", () => {
    expect(() => cacheKey("", PATH, 1)).toThrow();
    expect(() => cacheKey("actor-1", "", 1)).toThrow();
    expect(() => cacheKey("actor-1", PATH, "")).toThrow();
  });
});

describe("cachePolicy", () => {
  it("allows only actor-scoped durable paths with a usable key", () => {
    const policy = cachePolicy(entry());

    expect(policy.allowed).toBe(true);
    expect(policy.retain).toBe(true);
    expect(policy.reason).toBe("ok");
    expect(policy.key).toBe(cacheKey("actor-1", PATH, 2));
  });

  it("never retains signed URLs", () => {
    const signed = `https://project.supabase.co/storage/v1/object/sign/receipts/${PATH}?token=abc`;
    const policy = cachePolicy(entry({ url: signed }));

    expect(policy.allowed).toBe(false);
    expect(policy.retain).toBe(false);
    expect(policy.reason).toBe("signed-url");
    expect(policy.key).toBeUndefined();
  });

  it("never retains plain http or https URLs", () => {
    expect(cachePolicy(entry({ url: "http://example.com/receipt.jpg" })).reason).toBe("remote-url");
    expect(cachePolicy(entry({ uri: "https://example.com/receipt.jpg" })).allowed).toBe(false);
  });

  it("never retains temporary device URIs", () => {
    expect(cachePolicy(entry({ uri: "file:///tmp/receipt.jpg" })).reason).toBe("temporary-uri");
    expect(cachePolicy(entry({ uri: "content://media/receipt.jpg" })).allowed).toBe(false);
    expect(cachePolicy(entry({ durablePath: "/var/tmp/receipt.jpg" })).allowed).toBe(false);
    expect(cachePolicy(entry({ durablePath: PATH, temporary: true })).allowed).toBe(false);
  });

  it("rejects a cache entry without an actor or durable path", () => {
    expect(cachePolicy(entry({ actor: null })).reason).toBe("missing-actor");
    expect(cachePolicy(entry({ durablePath: null })).reason).toBe("missing-path");
    expect(cachePolicy(undefined as unknown as ImageCacheEntry).reason).toBe("missing-entry");
  });

  it("uses a default version when none is supplied", () => {
    const policy = cachePolicy(entry({ version: undefined }));

    expect(policy.allowed).toBe(true);
    expect(policy.key).toBe(cacheKey("actor-1", PATH, 1));
  });
});

describe("clearOnActorChange", () => {
  it("is false while the same actor remains signed in", () => {
    expect(clearOnActorChange("actor-1", "actor-1")).toBe(false);
    expect(clearOnActorChange(null, null)).toBe(false);
  });

  it("is true on actor switch, login and logout", () => {
    expect(clearOnActorChange("actor-1", "actor-2")).toBe(true);
    expect(clearOnActorChange("actor-1", null)).toBe(true);
    expect(clearOnActorChange(null, "actor-2")).toBe(true);
    expect(clearOnActorChange("actor-1", "")).toBe(true);
  });
});
