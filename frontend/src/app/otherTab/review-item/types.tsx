// app/review-items/types.ts

export type Member = {
  id: string;
  name: string;
  avatarUrl?: string; // tuỳ chọn, để sẵn nếu sau này backend có url ảnh
};

export type Item = {
  id: string;
  name: string;
  priceCents: number;
  sharedWith: string[]; 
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
