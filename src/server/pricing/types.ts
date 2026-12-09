import type { Kop } from "@/lib/money";

export type ProductTypeT = "READY" | "STANDARD" | "CUSTOM" | "ADDON";

export interface VariantInfo {
  id: string;
  flowerTypeId: string;
  flowerTypeName: string;
  color: string;
  retailPriceKop: Kop;
  isAvailable: boolean;
  isActive: boolean;
}

export interface IngredientInfo {
  id: string;
  flowerTypeId: string;
  flowerTypeName: string;
  quantity: number;
  isRequired: boolean;
  pricingRule: "VARIANT_PRICE" | "FIXED";
  fixedPriceKop: Kop | null;
  defaultVariantId: string;
  allowedVariantIds: string[];
}

export interface ComponentInfo {
  name: string;
  kind: string;
  quantity: number;
  retailPriceKop: Kop;
}

export interface ProductForPricing {
  id: string;
  slug: string;
  type: ProductTypeT;
  name: string;
  basePriceKop: Kop | null;
  laborPriceKop: Kop;
  isPremium: boolean;
  categoryIds: string[];
  ingredients: IngredientInfo[];
  components: ComponentInfo[];
  imageKey?: string | null;
  readyAvailableQty?: number; // для READY: свободно = available - reserved
}

export interface BreakdownLine {
  kind: "FLOWER" | "COMPONENT" | "LABOR" | "BASE";
  name: string;
  quantity: number;
  unitPriceKop: Kop;
  totalKop: Kop;
  variantId?: string;
}

export interface PricedProduct {
  productId: string;
  unitPriceKop: Kop;
  breakdown: BreakdownLine[];
  selectedVariants: Record<string, string>; // ingredientId → variantId
  omittedOptional: string[];
  isPriceFinal: boolean;
}
