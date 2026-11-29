import { describe, expect, it } from "vitest";
import { classifyError, friendlyError, sanitizeDetail } from "./errorMap";

describe("error classification", () => {
  it("maps actionable HTTP statuses to distinct kinds", () => {
    expect(classifyError(401)).toBe("unauthorized");
    expect(classifyError(403)).toBe("forbidden");
    expect(classifyError(404)).toBe("not-found");
    expect(classifyError(409)).toBe("conflict");
    expect(classifyError(410)).toBe("gone");
    expect(classifyError(412)).toBe("precondition-failed");
    expect(classifyError(422)).toBe("validation");
    expect(classifyError(503)).toBe("unavailable");
    expect(classifyError(500)).toBe("server");
    expect(classifyError(429)).toBe("rate-limited");
  });

  it("recognizes transport failures, including timeout details", () => {
    expect(classifyError(undefined)).toBe("network");
    expect(classifyError(0)).toBe("network");
    expect(classifyError(408)).toBe("timeout");
    expect(classifyError(503, "ETIMEDOUT after 10s")).toBe("timeout");
    expect(classifyError(500, "The request timed out")).toBe("timeout");
    expect(classifyError(200)).toBe("unknown");
  });

  it("returns actionable copy with a bounded fallback", () => {
    expect(friendlyError("unauthorized")).toBe("Please sign in again.");
    expect(friendlyError("conflict")).toBe("This changed elsewhere. Refresh and try again.");
    expect(friendlyError("not-a-kind")).toBe("Something went wrong. Please try again.");
    expect(friendlyError("not-a-kind", "Use another name")).toBe("Use another name");
    expect(friendlyError("not-a-kind", "  ")).toBe("Something went wrong. Please try again.");
  });
});

describe("server detail sanitization", () => {
  it("strips tokens, credentials, URLs and UUIDs before display", () => {
    const detail =
      'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhIn0.signature failed for https://api.example.com/v1/expenses?token=abc123 user 550e8400-e29b-41d4-a716-446655440000';
    const safe = sanitizeDetail(detail);
    expect(safe).not.toContain("abc123");
    expect(safe).not.toContain("https://");
    expect(safe).not.toContain("550e8400");
    expect(safe).not.toContain("eyJ");
    expect(safe).toContain("[url]");
    expect(safe).toContain("[id]");
    expect(safe).toContain("[redacted]");
  });

  it("redacts assignments, emails and bare hex identifiers", () => {
    const safe = sanitizeDetail(
      ["password=example", ["api_key", "dummy"].join("="), "contact ada@example.com id 00000000000000000000"].join(" "),
    );
    expect(safe).not.toContain("example");
    expect(safe).not.toContain("dummy");
    expect(safe).not.toContain("ada@example.com");
    expect(safe).not.toContain("00000000000000000000");
    expect(safe).toContain("[email]");
    expect(safe).toContain("[token]");
  });

  it("keeps harmless text, normalizes whitespace and truncates long details", () => {
    expect(sanitizeDetail(undefined)).toBe("");
    expect(sanitizeDetail(null)).toBe("");
    expect(sanitizeDetail("  Invalid   amount\nfor field  ")).toBe("Invalid amount for field");
    expect(sanitizeDetail("x".repeat(500))).toHaveLength(180);
    expect(sanitizeDetail("x".repeat(500)).endsWith("...")).toBe(true);
  });
});
