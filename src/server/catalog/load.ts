import "server-only";
import { prisma, type Db } from "../db";
import type { ProductForPricing, VariantInfo } from "../pricing/types";
import type { Prisma } from "@/generated/prisma/client";

export const productInclude = {
  categories: true,
  images: { orderBy: [{ isMain: "desc" }, { sortOrder: "asc" }] },
  ingredients: { orderBy: { sortOrder: "asc" }, include: { flowerType: true, allowedVariants: true } },
  components: { orderBy: { sortOrder: "asc" } },
  inventory: true,
} satisfies Prisma.ProductInclude;

export type ProductWithRelations = Prisma.ProductGetPayload<{ include: typeof productInclude }>;

export async function loadVariants(db: Db = prisma): Promise<Map<string, VariantInfo>> {
  const rows = await db.flowerVariant.findMany({ include: { flowerType: true } });
  return new Map(
    rows.map((v) => [
      v.id,
      {
        id: v.id,
        flowerTypeId: v.flowerTypeId,
        flowerTypeName: v.flowerType.name,
        color: v.color,
        retailPriceKop: v.retailPriceKop,
        isAvailable: v.isAvailable,
        isActive: v.isActive && v.flowerType.isActive,
      },
    ]),
  );
}

export function toPricing(p: ProductWithRelations): ProductForPricing {
  return {
    id: p.id,
    slug: p.slug,
    type: p.type,
    name: p.name,
    basePriceKop: p.basePriceKop,
    laborPriceKop: p.laborPriceKop,
    isPremium: p.isPremium,
    categoryIds: p.categories.map((c) => c.categoryId),
    imageKey: p.images[0]?.storageKey ?? null,
    readyAvailableQty: p.inventory ? p.inventory.quantityAvailable - p.inventory.quantityReserved : undefined,
    ingredients: p.ingredients.map((i) => ({
      id: i.id,
      flowerTypeId: i.flowerTypeId,
      flowerTypeName: i.flowerType.name,
      quantity: i.quantity,
      isRequired: i.isRequired,
      pricingRule: i.pricingRule,
      fixedPriceKop: i.fixedPriceKop,
      defaultVariantId: i.defaultVariantId,
      allowedVariantIds: i.allowedVariants.map((a) => a.variantId),
    })),
    components: p.components.map((c) => ({ name: c.name, kind: c.kind, quantity: c.quantity, retailPriceKop: c.retailPriceKop })),
  };
}
