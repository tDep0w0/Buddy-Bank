import { supabase } from "./supabase";
import { API_URL, getAuthHeaders } from "./api";
import { Database } from "@/types/database";

type UserUpdate = Database["public"]["Tables"]["user"]["Update"]; 

export async function updateUserProfile(
  uid: string,
  payload: Partial<UserUpdate>,
): Promise<void> {
  if (!uid) throw new Error("No active session");

  // The live `public.user` table only grants SELECT to clients. Saving goes
  // through the backend service-role client, which also creates a missing row.
  const headers = await getAuthHeaders(true);
  const res = await fetch(`${API_URL}/users/me`, {
    method: "PUT",
    headers,
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    let message = `Profile update failed (${res.status})`;
    try {
      const body = await res.json();
      const detail = body?.detail;
      if (typeof detail === "string") message = detail;
      else if (Array.isArray(detail) && detail[0]?.msg) message = detail[0].msg;
    } catch {
      // Keep the status-based message.
    }
    throw new Error(message);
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
 * If you pass a UID, it must match the currently logged-in user (clients do not have permission to read other people's emails).
 */
export async function getUserProfile(uid?: string): Promise<UserProfile> {
  const { data: authData, error: authErr } = await supabase.auth.getUser();
  if (authErr) throw authErr;

  const id = uid ?? authData.user?.id ?? null;
  if (!id) throw new Error("No active session");

  // Email get from auth.users (through session)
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

export async function uploadAvatar(
  uid: string,
  fileUri: string,
): Promise<string> {
  const res = await fetch(fileUri);
  const blob = await res.blob();

  const extGuess = (fileUri.split(".").pop() || "jpg").split("?")[0];
  const fileExt = extGuess.toLowerCase();
  const filePath = `${uid}/${Date.now()}.${fileExt}`;

  const { error: upErr } = await supabase.storage
    .from("avatars")
    .upload(filePath, blob, {
      upsert: true,
      contentType: blob.type || `image/${fileExt}`,
    });

  if (upErr) throw upErr;

  // Get public URL
  const { data } = supabase.storage.from("avatars").getPublicUrl(filePath);
  return data.publicUrl;
}

/**
 * Change the password for the currently logged-in user.
 */
export async function changePassword(newPassword: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}