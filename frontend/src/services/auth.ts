import { Platform } from "react-native";
import { makeRedirectUri } from "expo-auth-session";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as WebBrowser from "expo-web-browser";
import { supabase, updatePasswordWithToken } from "./supabase";

export const authPaths = { oauth: "auth/callback", confirm: "auth/confirm", recovery: "authTab/reset-password" } as const;
export type AuthFlow = keyof typeof authPaths;

export function getAuthRedirectUrl(flow: AuthFlow): string {
  const base = process.env.EXPO_PUBLIC_AUTH_REDIRECT_BASE;
  return base ? `${base}${base.endsWith("/") ? "" : "/"}${authPaths[flow]}`
    : makeRedirectUri({ scheme: "buddybank-dev", path: authPaths[flow] });
}

export type AuthResult =
  | { ok: true; pendingRedirect?: boolean; actor?: string }
  | { ok: false; code?: string; message: string };

export async function signInWithEmailPassword(
  email: string,
  password: string,
): Promise<AuthResult> {
  if (!email || !password) {
    return { ok: false, message: "Email and Password cannot be left blank." };
  }
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return { ok: false, code: error.code, message: error.message };
  }
  return { ok: true };
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) throw error;
}

export async function requestPasswordReset(email: string): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error("Enter a valid email address.");
  }
  const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
    redirectTo: getAuthRedirectUrl("recovery"),
  });
  if (error) throw error;
}

export type CallbackParams = Record<string, string | string[] | undefined>;
export type CallbackSession = { actor: string; accessToken: string };
const inFlight = new Map<string, Promise<CallbackSession>>();
const usedLinks = new Set<string>();

export async function callbackIsCurrent(session: CallbackSession) {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id === session.actor && data.session.access_token === session.accessToken;
}

export async function saveRecoveredPassword(session: CallbackSession, password: string) {
  if (!await callbackIsCurrent(session)) throw new Error("The recovery session changed. Request a new reset link.");
  await updatePasswordWithToken(session.accessToken, password);
}

/** Only a successful exchange/verification for this callback authorizes continuation. */
export async function finishAuthCallback(flow: AuthFlow, params: CallbackParams): Promise<CallbackSession> {
  if (params.error || params.error_code) throw new Error("This sign-in link was rejected or has expired.");
  const { code, token_hash: hash, type } = params;
  const otpKind = flow === "confirm" ? "signup" : "recovery";
  if (!(typeof code === "string" && code && !hash) && !(typeof hash === "string" && hash && !code && flow !== "oauth" && type === otpKind)) {
    throw new Error("This link is incomplete or expired. Request a new link and try again.");
  }
  const key = `${flow}:${code ?? hash}`;
  const existing = inFlight.get(key);
  if (existing) return existing;
  if (usedLinks.has(key)) throw new Error("This link was already used. Request a new link if needed.");
  const pending = (async () => {
    if (typeof code === "string" && code) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      // Installed auth-js tags reset-verifier storage with PASSWORD_RECOVERY.
      const kind = "redirectType" in data ? data.redirectType : null;
      const recovery = kind === "PASSWORD_RECOVERY" || kind === "recovery";
      if (error || !data.session || (flow === "recovery") !== recovery) {
        throw new Error("This link could not be verified. Open a new link on the device that requested it.");
      }
      return { actor: data.session.user.id, accessToken: data.session.access_token };
    }
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: hash as string, type: otpKind });
    if (error || !data.session) throw new Error("This link could not be verified. Request a new link.");
    return { actor: data.session.user.id, accessToken: data.session.access_token };
  })();
  inFlight.set(key, pending);
  try {
    const session = await pending;
    usedLinks.add(key);
    if (usedLinks.size > 16) usedLinks.delete(usedLinks.values().next().value!);
    return session;
  }
  finally { inFlight.delete(key); }
}

export async function signInWithGoogle(): Promise<AuthResult> {
  if (Platform.OS !== "web" && Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return { ok: false, code: "expo_go", message: "Google sign-in requires a Buddy Bank development build or web. Use email sign-in in Expo Go." };
  }
  try {
    const redirectTo = getAuthRedirectUrl("oauth");
    const { data, error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo, skipBrowserRedirect: true } });
    if (error || !data.url) return { ok: false, message: "Google sign-in is unavailable. Try again or use email." };
    if (Platform.OS === "web") {
      window.location.assign(data.url);
      return { ok: true, pendingRedirect: true };
    }
    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type === "cancel" || result.type === "dismiss") return { ok: false, code: "cancelled", message: "Google sign-in cancelled." };
    if (result.type !== "success") return { ok: false, message: "Could not open Google sign-in." };
    // RN's URL implementation appends a slash to URLs without query strings.
    // Compare the exact redirect path before parsing (never accept fragments).
    const queryIndex = result.url.indexOf("?");
    if (queryIndex < 0 || result.url.includes("#") || result.url.slice(0, queryIndex) !== redirectTo) throw new Error("Unexpected authentication callback.");
    const query = new URLSearchParams(result.url.slice(queryIndex + 1));
    const params: CallbackParams = {};
    for (const field of ["code", "error", "error_code"]) {
      const values = query.getAll(field);
      if (values.length > 1) throw new Error("Invalid authentication callback.");
      params[field] = values[0];
    }
    const session = await finishAuthCallback("oauth", params);
    if (!await callbackIsCurrent(session)) throw new Error("Sign-in session changed.");
    return { ok: true, actor: session.actor };
  } catch {
    return { ok: false, message: "Google sign-in could not be completed. Please try again." };
  }
}
