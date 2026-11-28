import { beforeEach, expect, it, vi } from "vitest";
import { finishAuthCallback, getAuthRedirectUrl, requestPasswordReset, saveRecoveredPassword, signInWithEmailPassword, signInWithGoogle, signOut } from "./auth";

const m = vi.hoisted(() => ({
  platform: { OS: "ios" }, runtime: { executionEnvironment: "standalone" },
  oauth: vi.fn(), browser: vi.fn(), exchange: vi.fn(), verify: vi.fn(), reset: vi.fn(),
  password: vi.fn(), signOut: vi.fn(),
  getSession: vi.fn(), update: vi.fn(),
}));
vi.mock("react-native", () => ({ Platform: m.platform }));
vi.mock("expo-constants", () => ({ default: m.runtime, ExecutionEnvironment: { StoreClient: "storeClient" } }));
vi.mock("expo-auth-session", () => ({ makeRedirectUri: ({ path }: { path: string }) => `${m.platform.OS === "web" ? "https://web.test/" : m.runtime.executionEnvironment === "storeClient" ? "exp://metro.test:8081/--/" : "buddybank-dev://"}${path}` }));
vi.mock("expo-web-browser", () => ({ openAuthSessionAsync: m.browser }));
vi.mock("./supabase", () => ({ updatePasswordWithToken: m.update, supabase: { auth: { signInWithOAuth: m.oauth, exchangeCodeForSession: m.exchange, verifyOtp: m.verify, resetPasswordForEmail: m.reset, signInWithPassword: m.password, signOut: m.signOut, getSession: m.getSession } } }));

const session = { user: { id: "actor" }, access_token: "callback-token" };
const callback = { actor: "actor", accessToken: "callback-token" };
beforeEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  m.platform.OS = "ios";
  m.runtime.executionEnvironment = "standalone";
  m.oauth.mockResolvedValue({ data: { url: "https://auth.test/authorize" } });
  m.exchange.mockResolvedValue({ data: { session } });
  m.verify.mockResolvedValue({ data: { session } });
  m.reset.mockResolvedValue({ error: null });
  m.getSession.mockResolvedValue({ data: { session } });
});

it("rejects missing login fields without calling Supabase", async () => {
  await expect(signInWithEmailPassword("", "secret")).resolves.toMatchObject({ ok: false });
  expect(m.password).not.toHaveBeenCalled();
});

it("preserves the Supabase login failure code", async () => {
  m.password.mockResolvedValue({ error: { code: "invalid_credentials", message: "Invalid login" } });
  await expect(signInWithEmailPassword("a@example.test", "wrong")).resolves.toEqual({ ok: false, code: "invalid_credentials", message: "Invalid login" });
});

it("uses the configured callback base for each route", async () => {
  vi.stubEnv("EXPO_PUBLIC_AUTH_REDIRECT_BASE", "buddybank-dev://");
  await requestPasswordReset(" A@Example.test ");
  expect(m.reset).toHaveBeenCalledWith("a@example.test", { redirectTo: "buddybank-dev://authTab/reset-password" });
  expect(getAuthRedirectUrl("confirm")).toBe("buddybank-dev://auth/confirm");
});

it("rejects malformed reset email before making a request", async () => {
  await expect(requestPasswordReset("bad address")).rejects.toThrow("Enter a valid email address.");
  expect(m.reset).not.toHaveBeenCalled();
});

it("reports logout errors rather than a false success", async () => {
  m.signOut.mockResolvedValue({ error: new Error("offline") });
  await expect(signOut()).rejects.toThrow("offline");
  expect(m.signOut).toHaveBeenCalledWith({ scope: "local" });
});

it("opens the native browser and exchanges the exact OAuth callback", async () => {
  m.browser.mockResolvedValue({ type: "success", url: "buddybank-dev://auth/callback?code=example" });
  await expect(signInWithGoogle()).resolves.toEqual({ ok: true, actor: "actor" });
  expect(m.oauth).toHaveBeenCalledWith({ provider: "google", options: { redirectTo: "buddybank-dev://auth/callback", skipBrowserRedirect: true } });
  expect(m.browser).toHaveBeenCalledWith("https://auth.test/authorize", "buddybank-dev://auth/callback");
  expect(m.exchange).toHaveBeenCalledWith("example");
});

it("handles cancellation, mistaken routes and provider failures without adopting a session", async () => {
  m.browser.mockResolvedValueOnce({ type: "cancel" }).mockResolvedValueOnce({ type: "success", url: "buddybank-dev://auth/confirm?code=example" })
    .mockResolvedValueOnce({ type: "success", url: "buddybank-dev://auth/callback?error=access_denied" });
  await expect(signInWithGoogle()).resolves.toMatchObject({ ok: false, code: "cancelled" });
  await expect(signInWithGoogle()).resolves.toMatchObject({ ok: false });
  await expect(signInWithGoogle()).resolves.toMatchObject({ ok: false });
  expect(m.exchange).not.toHaveBeenCalled();
});

it("uses route-specific Metro email links in Expo Go and explains the OAuth limitation", async () => {
  m.runtime.executionEnvironment = "storeClient";
  expect(getAuthRedirectUrl("confirm")).toBe("exp://metro.test:8081/--/auth/confirm");
  await requestPasswordReset("DISPOSABLE@example.test");
  expect(m.reset).toHaveBeenCalledWith("disposable@example.test", { redirectTo: "exp://metro.test:8081/--/authTab/reset-password" });
  await expect(signInWithGoogle()).resolves.toMatchObject({ ok: false, code: "expo_go" });
  expect(m.browser).not.toHaveBeenCalled();
});

it("uses a same-origin web callback and leaves code exchange to the callback route", async () => {
  m.platform.OS = "web";
  const assign = vi.fn();
  vi.stubGlobal("window", { location: { assign } });
  await expect(signInWithGoogle()).resolves.toEqual({ ok: true, pendingRedirect: true });
  expect(assign).toHaveBeenCalledWith("https://auth.test/authorize");
  expect(m.oauth.mock.calls[0][0].options.redirectTo).toBe("https://web.test/auth/callback");
  expect(m.exchange).not.toHaveBeenCalled();
});

it("requires a verified recovery link, not an existing session or a signup code", async () => {
  await expect(finishAuthCallback("recovery", {})).rejects.toThrow();
  await expect(finishAuthCallback("recovery", { code: "signup" })).rejects.toThrow();
  await expect(finishAuthCallback("confirm", { token_hash: "x", type: "recovery" })).rejects.toThrow();
  await expect(finishAuthCallback("confirm", { token_hash: "c", type: "signup" })).resolves.toEqual(callback);
  await expect(finishAuthCallback("recovery", { token_hash: "r", type: "recovery" })).resolves.toEqual(callback);
  expect(m.verify.mock.calls).toEqual([[{ token_hash: "c", type: "signup" }], [{ token_hash: "r", type: "recovery" }]]);
  m.exchange.mockResolvedValue({ data: { session, redirectType: "PASSWORD_RECOVERY" } });
  await expect(finishAuthCallback("recovery", { code: "reset-code" })).resolves.toEqual(callback);
});

it("joins duplicate callbacks while pending without replaying a consumed link", async () => {
  const params = { code: "browser-and-router" };
  const first = finishAuthCallback("oauth", params);
  await expect(Promise.all([first, finishAuthCallback("oauth", params)])).resolves.toEqual([callback, callback]);
  await expect(finishAuthCallback("oauth", params)).rejects.toThrow("already used");
  expect(m.exchange).toHaveBeenCalledTimes(1);
});

it("binds reset to the exact recovered session even if the same user signed in again", async () => {
  await saveRecoveredPassword(callback, "new-password");
  expect(m.update).toHaveBeenCalledWith("callback-token", "new-password");
  m.getSession.mockResolvedValue({ data: { session: { ...session, access_token: "new-session" } } });
  await expect(saveRecoveredPassword(callback, "another-password")).rejects.toThrow("session changed");
  expect(m.update).toHaveBeenCalledTimes(1);
});
