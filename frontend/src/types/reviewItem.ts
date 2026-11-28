export type Member = {
  id: string;
  name: string;
  avatarUrl?: string;
};

export type AllocationMode = "equal" | "percentage" | "shares" | "quantity" | "exact";
export type Item = {
  id: string;
  name: string;
  priceCents: number;
  sharedWith: string[];
  allocations?: { user_id: string; amount_cents: number }[];
  mode?: AllocationMode;
  weights?: Record<string, number>;
  quantity?: number | null;
  unitPriceCents?: number | null;
  discountCents?: number | null;
};

export type SplitShare = {
  memberId: string;
  amountCents: number;
};

export type ReviewSplitResult = {
  totalCents: number;
  items: Item[];
  perMember: SplitShare[];
};
