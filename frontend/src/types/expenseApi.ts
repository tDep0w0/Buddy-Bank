export type ExpenseSplitCreateDto = { user_id: string; amount: string };
export type AllocationRule = { mode: "equal" | "percentage" | "shares" | "quantity"; weights: Record<string, number> };
export type ReceiptItemCreateDto = {
  name: string;
  price: string;
  splits: ExpenseSplitCreateDto[];
  allocation_rule?: AllocationRule | null;
};
export type ExpenseCreateDto = {
  payer_id: string;
  group_id: string;
  /** Durable private-storage object path, never a signed or public URL. */
  receipt_image_url?: string | null;
  occurred_on?: string | null;
  amount: string;
  description: string;
  category: "general" | "fd" | "transport" | "shopping" | "entertainment";
  items?: ReceiptItemCreateDto[] | null;
  splits: ExpenseSplitCreateDto[];
  payers?: ExpenseSplitCreateDto[] | null;
  allocation_rule?: AllocationRule | null;
  merchant?: string | null;
};

export type ExpenseSplitReadDto = {
  id: string;
  expense_id: string;
  receipt_item_id: string | null;
  user_id: string;
  amount: string;
  created_at: string;
};
export type ReceiptItemReadDto = {
  id: string;
  expense_id: string;
  name: string;
  price: string;
  created_at: string;
  splits: ExpenseSplitReadDto[];
  allocation_rule?: AllocationRule | null;
};
export type ExpenseReadDto = {
  id: string;
  payer_id: string;
  group_id: string;
  created_by: string | null;
  receipt_image_url: string | null;
  occurred_on?: string | null;
  amount: string;
  description: string;
  category: ExpenseCreateDto["category"];
  created_at: string;
  splits: ExpenseSplitReadDto[];
  items: ReceiptItemReadDto[];
  revision?: string | null;
  payers?: ExpenseSplitCreateDto[] | null;
  allocation_rule?: AllocationRule | null;
  merchant?: string | null;
};
