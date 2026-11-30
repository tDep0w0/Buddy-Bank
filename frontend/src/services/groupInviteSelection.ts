export type SelectableFriend = { id: string; name: string; username: string; image_url: string | null };

export function groupInviteSelection(rows: readonly { id: string; realname: string; username: string; image_url: string | null }[], ids: readonly string[], search: string) {
  const friends = rows.map(({ realname, username, ...row }) => ({ ...row, username, name: realname.trim() || username.trim() || "Buddy-Bank user" }));
  const query = search.trim().toLowerCase();
  return {
    selected: friends.filter((friend) => ids.includes(friend.id)),
    available: friends.filter((friend) => friend.name.toLowerCase().includes(query) || friend.username.toLowerCase().includes(query)),
  };
}
