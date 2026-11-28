import { supabase } from "./supabase";
import { parseStoredMoneyToCents } from "./money";

export async function getGroups(userId: string, query: string = "") {
  const normalized = query.trim();
  const request = supabase
    .from("user_group")
    .select(
      `
        balance,
        group!inner (
          id,
          name,
          image_url
        )
      `,
    )
    .eq("user_id", userId);
  const { data, error } = await (normalized
    ? request.ilike("group.name", `%${normalized}%`)
    : request);

  if (error) throw error;

  return data.flatMap(({ group, balance }) => group ? [{ ...group, balance }] : []);
}

export async function getGroupInfo(groupId: string, userId: string) {
  const groupPromise = supabase
    .from("group")
    .select("id, name, image_url")
    .eq("id", groupId)
    .single();

  const userExpensePromise = supabase
    .from("user_group")
    .select("expense")
    .eq("group_id", groupId)
    .eq("user_id", userId);

  const totalExpensePromise = supabase
    .from("user_group")
    .select("expense")
    .eq("group_id", groupId);

  const expenseFields = "id, created_at, description, amount, category, payer:user!expenses_payer_id_fkey(id, username)" as const;
  const expensesForGroup = () => supabase.from("expense");
  const expensePromise = expensesForGroup().select(`${expenseFields}, created_by`)
    .eq("group_id", groupId).order("created_at", { ascending: false }).order("id");

  const [
    groupResult,
    userExpenseResult,
    totalExpenseResult,
    expenseResult,
  ] = await Promise.all([
    groupPromise,
    userExpensePromise,
    totalExpensePromise,
    expensePromise,
  ]);

  if (groupResult.error) throw groupResult.error;
  if (userExpenseResult.error) throw userExpenseResult.error;
  if (totalExpenseResult.error) throw totalExpenseResult.error;
  // Pre-001 schemas cannot identify an owner. Do not derive one from payer.
  const ownerColumnMissing = expenseResult.error?.code === "42703" && expenseResult.error.message.includes("created_by");
  if (expenseResult.error && !ownerColumnMissing) throw expenseResult.error;

  const userExpenseCents = parseStoredMoneyToCents(String(userExpenseResult.data[0]?.expense ?? 0));
  const totalExpenseCents = totalExpenseResult.data.reduce(
    (sum, row) => sum + parseStoredMoneyToCents(String(row.expense ?? 0)),
    0,
  );
  let expenses = expenseResult.data ?? [];
  if (ownerColumnMissing) {
    const legacy = await expensesForGroup().select(expenseFields)
      .eq("group_id", groupId).order("created_at", { ascending: false }).order("id");
    if (legacy.error) throw legacy.error;
    expenses = legacy.data.map((expense) => ({ ...expense, created_by: null }));
  }

  return {
    group: groupResult.data,
    userExpenseCents,
    totalExpenseCents,
    expenses,
  };
}

export async function getGroupMembers(groupId: string) {
  const { data, error } = await supabase
    .from("user_group")
    .select("user_id, user:user (id, username, realname, image_url)")
    .eq("group_id", groupId)
    .order("user_id");
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.user_id,
    name: row.user?.realname?.trim() || row.user?.username || "Group member",
    avatar: row.user?.image_url ?? undefined,
  }));
}

export async function postGroup(
  userId: string,
  name: string,
  imageUrl: string,
  memberIds: string[],
) {
  const { data, error } = await supabase.rpc("create_group", {
    p_creator_id: userId,
    p_name: name,
    p_image_url: imageUrl,
    p_member_ids: memberIds,
  });

  if (error) throw error;

  return data;
}

export async function updateGroup(
  userId: string,
  groupId: string,
  name: string,
  imageUrl: string,
  memberIds: string[],
) {
  const { error } = await supabase.rpc("update_group", {
    p_user_id: userId,
    p_group_id: groupId,
    p_name: name,
    p_image_url: imageUrl,
    p_member_ids: memberIds,
  });

  if (error) throw error;
}

/**
 * Direct group deletion is intentionally disabled. Migration 004 blocks it
 * server-side until a safe archival workflow exists; the client must fail
 * closed instead of exposing a helper that can never succeed.
 */
export async function deleteGroup(_userId: string, _groupId: string): Promise<never> {
  throw new Error(
    "Group deletion is disabled until a safe archival workflow is available.",
  );
}
