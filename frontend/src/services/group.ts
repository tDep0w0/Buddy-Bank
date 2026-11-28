import { supabase } from "./supabase";
import { parseStoredMoneyToCents } from "./money";
import { compareExpenseDates } from "./expenseDate";

export async function getGroups(userId: string, query: string = "") {
  const normalized = query.trim();
  const request = supabase
    .from("user_group")
    .select(
      `
        balance,
        group:group!user_group_group_id_fkey!inner (
          id,
          name,
          image_url,
          archived_at
        )
      `,
    )
    .eq("user_id", userId)
    .eq("active", true);
  const { data, error } = await (normalized
    ? request.ilike("group.name", `%${normalized}%`)
    : request);

  if (error) throw error;

  return data.flatMap(({ group, balance }) => group ? [{ ...group, balance }] : []);
}

export async function getGroupHeader(groupId: string) {
  const { data, error } = await supabase.from("group").select("id, name, image_url, archived_at").eq("id", groupId).single();
  if (error) throw error;
  return data;
}

export async function getGroupInfo(groupId: string, userId: string) {
  const groupPromise = getGroupHeader(groupId);

  const userExpensePromise = supabase
    .from("user_group")
    .select("expense")
    .eq("group_id", groupId)
    .eq("user_id", userId);

  const totalExpensePromise = supabase
    .from("user_group")
    .select("expense")
    .eq("group_id", groupId);

  const expenseFields = "id, created_at, description, amount, category, payer_id, payer:user!expenses_payer_id_fkey(id, username), expense_split!expense_split_expense_id_fkey(user_id)" as const;
  const expensesForGroup = () => supabase.from("expense");
  const expensePromise = expensesForGroup().select(`${expenseFields}, created_by, occurred_on`)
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

  if (userExpenseResult.error) throw userExpenseResult.error;
  if (totalExpenseResult.error) throw totalExpenseResult.error;
  // Pre-001 schemas cannot identify an owner. Do not derive one from payer.
  const ownerColumnMissing = expenseResult.error?.code === "42703" && /created_by|occurred_on/.test(expenseResult.error.message);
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
    expenses = legacy.data.map((expense) => ({ ...expense, created_by: null, occurred_on: null }));
  }

  return {
    group: groupResult,
    userExpenseCents,
    totalExpenseCents,
    expenses: expenses.sort(compareExpenseDates),
  };
}

export async function getGroupMembers(groupId: string, includeInactive = false) {
  const request = supabase
    .from("user_group")
    .select("user_id, active, user:user (id, username, realname, image_url)")
    .eq("group_id", groupId)
    .order("user_id");
  const { data, error } = await (includeInactive ? request : request.eq("active", true));
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.user_id,
    name: row.user?.realname?.trim() || row.user?.username || "Group member",
    avatar: row.user?.image_url ?? undefined,
    active: row.active,
  }));
}
