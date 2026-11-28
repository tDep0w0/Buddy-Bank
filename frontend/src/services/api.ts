import { supabase } from "./supabase";

export const API_URL =
  process.env.EXPO_PUBLIC_API_URL || "http://localhost:8000/api";

/**
 * Build request headers for the FastAPI backend, including the current
 * Supabase access token when a session exists.
 */
export async function getAuthHeaders(
  json: boolean = false,
  expectedActor?: string,
): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  const headers: Record<string, string> = {};
  if (token && (!expectedActor || data.session?.user.id === expectedActor)) headers.Authorization = `Bearer ${token}`;
  if (json) headers["Content-Type"] = "application/json";
  return headers;
}

export type UserSearchResult = {
  id: string;
  username: string;
  realname: string;
  image_url: string | null;
  status: "friend" | "pending_outgoing" | "pending_incoming" | "requested" | "normal";
};

/**
 * Search users via the backend (POST /api/users/?q=). Requires a session.
 */
export async function searchUsers(q: string): Promise<UserSearchResult[]> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${API_URL}/users/?q=${encodeURIComponent(q)}`, {
    method: "POST",
    headers,
  });
  if (!res.ok) {
    throw new Error(`User search failed (${res.status})`);
  }
  return res.json();
}
