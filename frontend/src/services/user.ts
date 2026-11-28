import { supabase } from "./supabase";
import { API_URL, getAuthHeaders } from "./api";
import { Database } from "@/types/database";

type UserUpdate = Database["public"]["Tables"]["user"]["Update"];

async function readApiError(res: any, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    const detail = body?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
  } catch {
    // Keep the status-based fallback.
  }
  return fallback;
}

export async function updateUserProfile(
  uid: string,
  payload: Partial<UserUpdate>,
  bootstrap = false,
): Promise<void> {
  if (!uid) throw new Error("No active session");

  // Live `public.user` only grants SELECT to clients. Saving goes through the
  // backend service-role client, which also creates a missing profile row.
  const headers = await getAuthHeaders(true, uid);
  if (!headers.Authorization) throw new Error("Your session changed. Sign in again.");
  const res = await fetch(`${API_URL}/users/me${bootstrap ? "/bootstrap" : ""}`, {
    method: bootstrap ? "POST" : "PUT",
    headers,
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(await readApiError(res, `Profile update failed (${res.status})`));
  }
}

export type UserProfile = {
  id: string;
  email: string;
  username: string | null;
  realname: string | null;
  image_url: string | null;
  exists: boolean;
};

/**
 * Get the current user's profile (and email from the authentication).
 * A missing profile row is not an error; `exists` tells the UI to bootstrap it.
 */
export async function getUserProfile(uid?: string): Promise<UserProfile> {
  const { data: authData, error: authErr } = await supabase.auth.getUser();
  if (authErr) throw authErr;

  const id = uid ?? authData.user?.id ?? null;
  if (!id) throw new Error("No active session");

  const email = authData.user?.email ?? "";

  const { data, error } = await supabase
    .from("user")
    .select("id, username, realname, image_url")
    .eq("id", id)
    .maybeSingle();

  if (error) throw error;

  return {
    id,
    email,
    username: data?.username ?? null,
    realname: data?.realname ?? null,
    image_url: data?.image_url ?? null,
    exists: Boolean(data),
  };
}

/**
 * Create a profile row for accounts that were created before the trigger was
 * applied, using the name/username stored in auth metadata at signup.
 */
export async function ensureUserProfile(expectedActor?: string): Promise<void> {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;

  const user = data.user;
  if (!user || (expectedActor && expectedActor !== user.id)) return;

  const { data: existing, error: profileErr } = await supabase
    .from("user")
    .select("id")
    .eq("id", user.id)
    .maybeSingle();
  if (profileErr) throw profileErr;
  if (existing) return;

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const rawUsername =
    typeof meta.username === "string" ? meta.username.toLowerCase() : "";
  const rawName = typeof meta.full_name === "string" ? meta.full_name.trim() : "";

  const payload: Partial<UserUpdate> = {};
  if (/^[a-z0-9_]{3,24}$/.test(rawUsername)) payload.username = rawUsername;
  if (rawName.length > 0 && rawName.length <= 80) payload.realname = rawName;

  await updateUserProfile(user.id, payload, true);
}

async function fileUriToDataUrl(fileUri: string): Promise<string> {
  const blob = await (await fetch(fileUri)).blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result === "string" && result.startsWith("data:")) {
        resolve(result);
      } else {
        reject(new Error("Could not read the selected image."));
      }
    };
    reader.onerror = () => reject(new Error("Could not read the selected image."));
    reader.readAsDataURL(blob);
  });
}

/**
 * Upload through the backend so it can create the public `avatars` bucket on
 * first use instead of failing with `bucket not found` on a fresh project.
 */
export async function uploadAvatar(
  uid: string,
  fileUri: string,
): Promise<string> {
  if (!uid) throw new Error("No active session");

  const dataUrl = await fileUriToDataUrl(fileUri);
  const headers = await getAuthHeaders(true, uid);
  if (!headers.Authorization) throw new Error("Your session changed. Sign in again.");
  const res = await fetch(`${API_URL}/users/me/avatar`, {
    method: "POST",
    headers,
    body: JSON.stringify({ data_url: dataUrl }),
  });

  if (!res.ok) {
    throw new Error(await readApiError(res, `Avatar upload failed (${res.status})`));
  }

  const body = await res.json();
  if (typeof body?.image_url !== "string") {
    throw new Error("Avatar upload did not return an image URL.");
  }
  return body.image_url;
}

/**
 * Change the password for the currently logged-in user.
 */
export async function changePassword(newPassword: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}
