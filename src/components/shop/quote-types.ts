export interface QuoteItem {
  key: string;
  productId: string;
  slug: string;
  name: string;
  type: "READY" | "STANDARD" | "ADDON";
  quantity: number;
  unitPriceKop: number;
  discountKop: number;
  lineTotalKop: number;
  selectedColors: string[];
  imageKey: string | null;
  needsApproval: boolean;
  isDemo: boolean;
  error?: string;
}
export interface QuoteResult {
  items: QuoteItem[];
  itemsTotalKop: number;
  discountKop: number;
  deliveryPriceKop: number;
  totalKop: number;
  kind: "READY_ONLY" | "NEEDS_APPROVAL";
  isPriceFinal: boolean;
  prepMinutes: number;
  applied: { source: string; id: string; title: string; amountKop: number }[];
  suggestions: { promotionId: string; title: string; targetProductId: string }[];
  promoCodeStatus: string;
  promoCodeMessage?: string;
  errors: string[];
}
