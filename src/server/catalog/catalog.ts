import "server-only";
import { parseQuery } from "@/lib/search";
import { prisma } from "../db";
import { getSettings } from "../settings";
import { computeRecipeAvailability, availableVariantsFor } from "../pricing/availability";
import { priceProduct } from "../pricing/price-product";
import { loadVariants, productInclude, toPricing, type ProductWithRelations } from "./load";
import type { VariantInfo } from "../pricing/types";
import type { Prisma } from "@/generated/prisma/client";

export type Availability = "READY_NOW" | "ON_REQUEST" | "UNAVAILABLE" | "CUSTOM" | "IN_STOCK" | "SOLD_OUT";

export const AVAILABILITY_LABEL: Record<Availability, string> = {
  READY_NOW: "Готов к покупке",
  ON_REQUEST: "Доступен к заказу с подтверждением",
  UNAVAILABLE: "Сейчас недоступен",
  CUSTOM: "Цена после согласования",
  IN_STOCK: "В наличии",
  SOLD_OUT: "Нет в наличии",
};

export const TYPE_LABEL = { READY: "Готовый букет", STANDARD: "Букет на заказ", CUSTOM: "Индивидуальный", ADDON: "Подарок" } as const;

export interface CatalogCard {
  id: string;
  slug: string;
  name: string;
  type: keyof typeof TYPE_LABEL;
  priceKop: number | null;
  availability: Availability;
  shortComposition: string;
  imageKey: string | null;
  isExamplePhoto: boolean;
  isDemo: boolean;
  isPremium: boolean;
  missing: string[];
  prepMinutes: number;
}

function availabilityOf(p: ProductWithRelations, variants: Map<string, VariantInfo>) {
  if (p.type === "CUSTOM") return { availability: "CUSTOM" as const, missing: [] };
  if (p.type === "READY") {
    const free = p.inventory ? p.inventory.quantityAvailable - p.inventory.quantityReserved : 0;
    return { availability: free > 0 ? ("READY_NOW" as const) : ("SOLD_OUT" as const), missing: [] };
  }
  if (p.type === "ADDON") {
    const free = p.inventory ? p.inventory.quantityAvailable - p.inventory.quantityReserved : null;
    return { availability: free === null || free > 0 ? ("IN_STOCK" as const) : ("SOLD_OUT" as const), missing: [] };
  }
  const a = computeRecipeAvailability(toPricing(p).ingredients, variants);
  return { availability: a.available ? ("ON_REQUEST" as const) : ("UNAVAILABLE" as const), missing: a.missing };
}

function toCard(p: ProductWithRelations, variants: Map<string, VariantInfo>): CatalogCard {
  const { availability, missing } = availabilityOf(p, variants);
  let priceKop: number | null = null;
  if (p.type !== "CUSTOM") {
    try {
      priceKop = priceProduct(toPricing(p), variants).unitPriceKop;
    } catch {
      priceKop = null;
    }
  }
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    type: p.type,
    priceKop,
    availability,
    shortComposition: p.shortComposition || p.ingredients.map((i) => `${i.flowerType.name.toLowerCase()} × ${i.quantity}`).join(", "),
    imageKey: p.images[0]?.storageKey ?? null,
    isExamplePhoto: p.isExamplePhoto,
    isDemo: p.isDemo,
    isPremium: p.isPremium,
    missing,
    prepMinutes: p.prepMinutes,
  };
}

export interface CatalogFilters {
  category?: string;
  type?: "READY" | "STANDARD" | "ADDON";
  minKop?: number;
  maxKop?: number;
  flower?: string; // flowerTypeId
  purpose?: string;
  onlyAvailable?: boolean;
  popular?: boolean;
  q?: string;
  limit?: number;
  sort?: "new" | "price_asc" | "price_desc";
}

export async function listCatalog(f: CatalogFilters = {}): Promise<CatalogCard[]> {
  const [settings, variants] = await Promise.all([getSettings(), loadVariants()]);
  const where: Prisma.ProductWhereInput = { status: "PUBLISHED", type: { not: "CUSTOM" } };
  if (f.type) where.type = f.type;
  if (f.category) where.categories = { some: { category: { slug: f.category, isActive: true } } };
  if (f.flower) where.ingredients = { some: { flowerTypeId: f.flower } };
  if (f.purpose) where.purposes = { has: f.purpose };
  if (f.popular) where.isPopular = true;
  if (f.q) {
    // Каждое слово должно найтись хотя бы в одном поле: название, описание, состав, цветы рецепта
    const { stems, maxRub } = parseQuery(f.q);
    if (stems.length)
      where.AND = stems.map((t) => ({
        OR: [
          { name: { contains: t, mode: "insensitive" as const } },
          { description: { contains: t, mode: "insensitive" as const } },
          { shortComposition: { contains: t, mode: "insensitive" as const } },
          { ingredients: { some: { flowerType: { name: { contains: t, mode: "insensitive" as const } } } } },
        ],
      }));
    if (maxRub && f.maxKop == null) f = { ...f, maxKop: maxRub * 100 };
  }
  const rows = await prisma.product.findMany({ where, include: productInclude, orderBy: { createdAt: "desc" } });
  let cards = rows.map((p) => toCard(p, variants));
  // ТЗ §4.3: поведение недоступного типового букета задаёт администратор
  if (settings.unavailableRecipeBehavior === "HIDE") cards = cards.filter((c) => c.availability !== "UNAVAILABLE");
  // Распроданные готовые букеты с витрины убираем всегда
  cards = cards.filter((c) => c.availability !== "SOLD_OUT" || c.type === "ADDON");
  if (f.onlyAvailable) cards = cards.filter((c) => ["READY_NOW", "ON_REQUEST", "IN_STOCK"].includes(c.availability));
  if (f.minKop != null) cards = cards.filter((c) => c.priceKop != null && c.priceKop >= f.minKop!);
  if (f.maxKop != null) cards = cards.filter((c) => c.priceKop != null && c.priceKop <= f.maxKop!);
  if (f.sort === "price_asc") cards.sort((a, b) => (a.priceKop ?? 0) - (b.priceKop ?? 0));
  if (f.sort === "price_desc") cards.sort((a, b) => (b.priceKop ?? 0) - (a.priceKop ?? 0));
  // Доступные — выше недоступных
  cards.sort((a, b) => Number(a.availability === "UNAVAILABLE") - Number(b.availability === "UNAVAILABLE"));
  return f.limit ? cards.slice(0, f.limit) : cards;
}

export async function getProductDetail(slug: string) {
  const [p, variants] = await Promise.all([
    prisma.product.findFirst({ where: { slug, status: "PUBLISHED" }, include: { ...productInclude, categories: { include: { category: true } } } }),
    loadVariants(),
  ]);
  if (!p) return null;
  const card = toCard(p as unknown as ProductWithRelations, variants);
  const pricing = toPricing(p as unknown as ProductWithRelations);
  let defaultPrice = null;
  try {
    defaultPrice = priceProduct(pricing, variants);
  } catch {
    defaultPrice = null;
  }
  const ingredients = pricing.ingredients.map((ing) => {
    const avail = new Set(availableVariantsFor(ing, variants).map((v) => v.id));
    return {
      id: ing.id,
      flowerTypeName: ing.flowerTypeName,
      quantity: ing.quantity,
      isRequired: ing.isRequired,
      defaultVariantId: defaultPrice?.selectedVariants[ing.id] ?? ing.defaultVariantId,
      options: ing.allowedVariantIds
        .map((id) => variants.get(id))
        .filter((v): v is VariantInfo => !!v && v.isActive)
        .map((v) => ({ id: v.id, color: v.color, priceKop: ing.pricingRule === "FIXED" ? ing.fixedPriceKop ?? 0 : v.retailPriceKop, available: avail.has(v.id) })),
    };
  });
  return {
    card,
    product: {
      id: p.id,
      slug: p.slug,
      name: p.name,
      description: p.description,
      type: p.type,
      prepMinutes: p.prepMinutes,
      isExamplePhoto: p.isExamplePhoto,
      isDemo: p.isDemo,
      images: p.images.map((i) => i.storageKey),
      categories: p.categories.map((c) => c.category.name),
      components: pricing.components,
      laborPriceKop: p.laborPriceKop,
      freeQty: pricing.readyAvailableQty ?? null,
    },
    ingredients,
    defaultPrice,
  };
}

export async function listCategories() {
  return prisma.catalogCategory.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } });
}

export async function listFlowerTypes() {
  return prisma.flowerType.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
}
