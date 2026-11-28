import { supabase } from "./supabase";
import { API_URL, getAuthHeaders } from "./api";

type DirectedAmounts = { you_owe: string; owed_to_you: string };
export type FriendFinancialSummary = DirectedAmounts & {
  id: string;
  username: string;
  realname: string;
  image_url: string | null;
  groups: (DirectedAmounts & { id: string; name: string })[];
};

export async function getFriendFinancialSummary(actorId: string): Promise<FriendFinancialSummary[]> {
  const headers = await getAuthHeaders(false, actorId);
  if (!headers.Authorization) throw new Error("Sign in to view friends and balances.");
  const res = await fetch(`${API_URL}/friends/financial-summary`, { headers });
  if (res.status === 409) throw new Error("Outstanding balances need review before they can be displayed.");
  if (!res.ok) throw new Error("Unable to load friends and balances. Please retry.");
  return res.json();
}

export async function getFriends(userId: string, query: string = "") {
  const { data, error } = await supabase
    .from("friend")
    .select(
      `
        user1:user!Friends_user1_id_fkey (
          id,
          username,
          realname,
          image_url
        ),
        user2:user!Friends_user2_id_fkey (
          id,
          username,
          realname,
          image_url
        )
      `,
    )
    .or(`user1_id.eq.${userId},user2_id.eq.${userId}`);

  if (error) throw error;

  const friends = data.map((row) =>
    row.user1.id === userId ? row.user2 : row.user1,
  );

  if (query) {
    return friends.filter(
      (friend) =>
        friend.username.toLowerCase().includes(query.toLowerCase()) ||
        friend.realname.toLowerCase().includes(query.toLowerCase()),
    );
  }

  return friends;
}

export async function getFriendRequests(userId: string) {
  const { data, error } = await supabase
    .from("friend_request")
    .select(
      `
        sender_id,
        user!friend_request_sender_id_fkey (
          username,
          image_url
        )
      `,
    )
    .eq("receiver_id", userId);

  if (error) throw error;

  return data.map((row) => ({
    ...row.user,
    user_id: row.sender_id,
  }));
}

export async function postFriend(userId: string, senderId: string) {
  const { error } = await supabase.rpc("accept_friend_request", {
    p_user_id: userId,
    p_sender_id: senderId,
  });

  if (error) throw error;
}

export async function postFriendRequest(userId: string, receiverId: string) {
  // Check if userId = receiverId
  if (userId === receiverId) throw new Error("Cannot send request to yourself");

  // Check if they're already friends
  const { data: friendData, error: friendError } = await supabase
    .from("friend")
    .select("*")
    .or(
      `and(user1_id.eq.${userId},user2_id.eq.${receiverId}),and(user1_id.eq.${receiverId},user2_id.eq.${userId})`,
    );

  if (friendError) throw friendError;

  if (friendData && friendData.length > 0)
    throw new Error("Users are already friends");

  // Check if a pending friend request already exists
  const { data: requestData, error: requestError } = await supabase
    .from("friend_request")
    .select("*")
    .or(
      `and(sender_id.eq.${userId},receiver_id.eq.${receiverId}),and(sender_id.eq.${receiverId},receiver_id.eq.${userId})`,
    );

  if (requestError) throw requestError;

  if (requestData && requestData.length > 0) {
    throw new Error("A friend request already exists.");
  }

  // Create a new friend request
  const { error } = await supabase.from("friend_request").insert({
    sender_id: userId,
    receiver_id: receiverId,
  });

  if (error) throw error;
}

/**
 * Decline (delete) a pending friend request addressed to `userId`
 * from `senderId`.
 */
export async function declineFriendRequest(
  userId: string,
  senderId: string,
): Promise<void> {
  const { error } = await supabase
    .from("friend_request")
    .delete()
    .eq("receiver_id", userId)
    .eq("sender_id", senderId);

  if (error) throw error;
}
