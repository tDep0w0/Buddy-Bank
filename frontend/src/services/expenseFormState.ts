type Member = { id: string; name: string; avatar?: string };
type Participant = Member & { included: boolean; amountText: string };

/** Keep editable values on refocus. New members aren't silently charged. */
export function refreshParticipants(
  current: Participant[], members: Member[], firstLoad: boolean,
): Participant[] {
  const old = new Map(current.map((member) => [member.id, member]));
  const activeIds = new Set(members.map((member) => member.id));
  const active = members.map((member) => ({
    ...member,
    included: old.get(member.id)?.included ?? firstLoad,
    amountText: old.get(member.id)?.amountText ?? "",
  }));
  // Preserve an allocation to a departed member so it cannot be silently
  // reallocated. The form requires an explicit selection change before save.
  return [...active, ...current.filter((member) => !activeIds.has(member.id))];
}
