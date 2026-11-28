import { API_URL, getAuthHeaders } from "./api";

export type Role = "owner" | "admin" | "member";
export type GroupProfile = { id: string; realname: string; username: string; image_url: string | null };
export type GroupMember = GroupProfile & { active: boolean; role: Role; balance: string; departed_at: string | null };
export type Invitation = {
  id: string; group_id: string; group_name: string; inviter_id: string; inviter_name: string;
  invitee_id: string; invitee_name: string; status: "pending" | "accepted" | "declined" | "cancelled";
};
export type GroupManagement = {
  id: string; name: string; image_url: string | null; archived_at: string | null; owner_id: string | null;
  role: Role; members: GroupMember[]; invitations: Invitation[];
};

type Mutation = { method: "POST" | "PUT" | "DELETE"; body?: object };
async function request<T>(actor: string, path: string, mutation?: Mutation): Promise<T> {
  const headers = await getAuthHeaders(!!mutation?.body, actor);
  if (!headers.Authorization) throw new Error("Your session changed. Sign in again.");
  const response = await fetch(`${API_URL}/groups${path}`, {
    headers, method: mutation?.method, body: mutation?.body ? JSON.stringify(mutation.body) : undefined,
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    if (response.status < 500 && typeof data?.detail === "string") throw new Error(data.detail);
    throw new Error(response.status === 422 ? "Check the group details and try again." : "Unable to complete the group request. Try again.");
  }
  return response.status === 204 ? undefined as T : response.json();
}

export const createGroup = (actor: string, name: string, inviteeIds: string[]) =>
  request<{ id: string }>(actor, "/", { method: "POST", body: { name, invitee_ids: inviteeIds } });
export const getManagement = (actor: string, group: string) => request<GroupManagement>(actor, `/${encodeURIComponent(group)}/management`);
export const getIncomingInvites = (actor: string) => request<Invitation[]>(actor, "/invitations");
export const searchInvitees = (actor: string, group: string, query: string) =>
  request<GroupProfile[]>(actor, `/${encodeURIComponent(group)}/eligible-invitees?q=${encodeURIComponent(query)}`);
export const saveGroupSettings = (actor: string, group: string, name: string, image_url: string | null) =>
  request<void>(actor, `/${encodeURIComponent(group)}/settings`, { method: "PUT", body: { name, image_url } });
export const inviteGroupMember = (actor: string, group: string, user_id: string) =>
  request<{ id: string }>(actor, `/${encodeURIComponent(group)}/invitations`, { method: "POST", body: { user_id } });
export const resolveInvitation = (actor: string, invite: Invitation, action: "accept" | "decline" | "cancel") =>
  request<void>(actor, `/${encodeURIComponent(invite.group_id)}/invitations/${encodeURIComponent(invite.id)}/${action}`, { method: "POST" });
export const changeGroupRole = (actor: string, group: string, user: string, role: Exclude<Role, "owner">) =>
  request<void>(actor, `/${encodeURIComponent(group)}/members/${encodeURIComponent(user)}/role`, { method: "PUT", body: { role } });
export const removeGroupMember = (actor: string, group: string, user: string) =>
  request<void>(actor, `/${encodeURIComponent(group)}/members/${encodeURIComponent(user)}`, { method: "DELETE" });
export const groupAction = (actor: string, group: string, action: "archive" | "restore" | "leave" | "transfer-ownership", user_id?: string) =>
  request<void>(actor, `/${encodeURIComponent(group)}/${action}`, { method: "POST", body: user_id ? { user_id } : undefined });

export function groupPermissions(role: Role, archived: boolean) {
  return {
    manage: !archived && role !== "member", assign: !archived && role === "owner",
    leave: !archived && role !== "owner", archive: role === "owner",
    canRemove: (target: Role, active: boolean) => active && !archived && target !== "owner" && (role === "owner" || (role === "admin" && target === "member")),
  };
}
