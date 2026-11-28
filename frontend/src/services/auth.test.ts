import { beforeEach, describe, expect, it, vi } from "vitest";
import { requestPasswordReset, signInWithEmailPassword, signOut } from "./auth";

const mocks = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  resetPasswordForEmail: vi.fn(),
}));
vi.mock("./supabase", () => ({ supabase: { auth: mocks } }));
vi.mock("./api", () => ({ API_URL: "http://10.0.0.248:8000/api" }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));

describe("auth service", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rejects missing login fields without calling Supabase", async () => {
    await expect(signInWithEmailPassword("", "secret")).resolves.toMatchObject({ ok: false });
    expect(mocks.signInWithPassword).not.toHaveBeenCalled();
  });

  it("returns the Supabase login failure without hiding its code", async () => {
    mocks.signInWithPassword.mockResolvedValue({ error: { code: "invalid_credentials", message: "Invalid login" } });
    await expect(signInWithEmailPassword("a@example.com", "wrong")).resolves.toEqual({ ok: false, code: "invalid_credentials", message: "Invalid login" });
  });

  it("requests a reset using normalized email and the configured app deep link", async () => {
    mocks.resetPasswordForEmail.mockResolvedValue({ error: null });
    await requestPasswordReset(" A@Example.com ");
    expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith("a@example.com", {
      redirectTo: "exp://10.0.0.248:8081/--/authTab/reset-password",
    });
  });

  it("rejects malformed reset email before making a request", async () => {
    await expect(requestPasswordReset("bad address")).rejects.toThrow("Enter a valid email address.");
    expect(mocks.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("surfaces logout errors so UI cannot report a false success", async () => {
    mocks.signOut.mockResolvedValue({ error: new Error("offline") });
    await expect(signOut()).rejects.toThrow("offline");
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
  });
});
