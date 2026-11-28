import { supabase } from "./supabase";

export type DebtMember = {
  id: string;
  username: string;
  image_url: string | null;
};

export type OutstandingDebt = {
  group_id: string;
  borrower_id: string;
  lender_id: string;
  amount: string;
  created_at: string;
  borrower: DebtMember;
  lender: DebtMember;
};

export type LegacyPaidDebt = Omit<OutstandingDebt, "created_at">;

const debtSelection = `
  group_id,
  borrower_id,
  lender_id,
  amount,
  created_at,
  lender:user!debts_lender_id_fkey (id, username, image_url),
  borrower:user!debts_borrower_id_fkey (id, username, image_url)
`;

export async function getDebts(groupId: string, userId: string): Promise<OutstandingDebt[]> {
  const { data, error } = await supabase
    .from("debt")
    .select(debtSelection)
    .eq("group_id", groupId)
    .or(`lender_id.eq.${userId},borrower_id.eq.${userId}`)
    .eq("is_paid", false);

  if (error) throw error;

  return (data ?? []).map((row) => ({
    ...row,
    amount: String(row.amount),
    borrower: row.borrower,
    lender: row.lender,
  }));
}

export async function getLegacyPaidDebts(groupId: string, userId: string): Promise<LegacyPaidDebt[]> {
  const { data, error } = await supabase
    .from("debt")
    .select(debtSelection)
    .eq("group_id", groupId)
    .or(`lender_id.eq.${userId},borrower_id.eq.${userId}`)
    .eq("is_paid", true);

  if (error) throw error;

  return (data ?? []).map((row) => ({
    group_id: row.group_id,
    borrower_id: row.borrower_id,
    lender_id: row.lender_id,
    amount: String(row.amount),
    borrower: row.borrower,
    lender: row.lender,
  }));
}
