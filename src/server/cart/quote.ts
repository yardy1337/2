import "server-only";
import { AppError } from "@/lib/errors";
import type { CartInput } from "@/lib/validation";
import { normalizePhone } from "@/lib/phone";
import { prisma, type Db } from "../db";
import { getSettings } from "../settings";
import { loadVariants, productInclude, toPricing } from "../catalog/load";
import { priceProduct } from "../pricing/price-product";
import { computeTotals, type PromoCodeRule, type PromotionRule, type QuoteLine, type Totals } from "../pricing/cart-totals";
import type { BreakdownLine } from "../pricing/types";

export interface QuotedItem {
  key: string;
  productId: string;
  slug: string;
  name: string;
  type: "READY" | "STANDARD" | "ADDON";
  quantity: number;
  unitPriceKop: number;
  discountKop: number;
  lineTotalKop: number;
  breakdown: BreakdownLine[];
  selectedVariants: Record<string, string>;
  selectedColors: string[];
  imageKey: string | null;
  needsApproval: boolean;
  tracksStock: boolean;
  prepMinutes: number;
  isDemo: boolean;
  error?: string;
}

export interface Quote extends Omit<Totals, "lineDiscounts"> {
  items: QuotedItem[];
  kind: "READY_ONLY" | "NEEDS_APPROVAL";
  isPriceFinal: boolean;
  prepMinutes: number;
  promoCodeId: string | null;
  errors: string[];
}

/**
 * Серверный пересчёт корзины. Цены от клиента не принимаются — только ID, количество и выбор цветов.
 * strict=true (оформление): любая ошибка позиции → исключение.
 */
export async function quoteCart(input: CartInput, opts: { strict?: boolean; db?: Db; now?: Date } = {}): Promise<Quote> {
  const db = opts.db ?? prisma;
  const now = opts.now ?? new Date();
  const [settings, variants] = await Promise.all([getSettings(db), loadVariants(db)]);
  const ids = [...new Set(input.items.map((i) => i.productId))];
  const products = await db.product.findMany({ where: { id: { in: ids } }, include: productInclude });
  const byId = new Map(products.map((p) => [p.id, p]));

  const items: QuotedItem[] = [];
  const errors: string[] = [];
  input.items.forEach((it, idx) => {
    const key = String(idx);
    const p = byId.get(it.productId);
    const fail = (msg: string) => {
      if (opts.strict) throw new AppError("CART_ITEM_UNAVAILABLE", msg);
      errors.push(msg);
    };
    if (!p || p.status !== "PUBLISHED" || p.type === "CUSTOM") {
      fail(`${p?.name ? "«" + p.name + "»" : "Товар"} больше недоступен — удалите его из корзины`);
      return;
    }
    const tracksStock = p.type === "READY" || (p.type === "ADDON" && !!p.inventory);
    let priced;
    try {
      priced = priceProduct(toPricing(p), variants, it.selection);
    } catch (e) {
      fail(e instanceof AppError ? e.message : "Не удалось рассчитать цену");
      return;
    }
    let itemError: string | undefined;
    if (tracksStock && p.inventory) {
      const free = p.inventory.quantityAvailable - p.inventory.quantityReserved;
      if (free < it.quantity) {
        itemError = free <= 0 ? `«${p.name}» уже нет в наличии` : `«${p.name}»: в наличии только ${free} шт.`;
        fail(itemError);
      }
    } else if (tracksStock && !p.inventory) {
      itemError = `«${p.name}» нет в наличии`;
      fail(itemError);
    }
    items.push({
      key,
      productId: p.id,
      slug: p.slug,
      name: p.name,
      type: p.type as QuotedItem["type"],
      quantity: it.quantity,
      unitPriceKop: priced.unitPriceKop,
      discountKop: 0,
      lineTotalKop: priced.unitPriceKop * it.quantity,
      breakdown: priced.breakdown,
      selectedVariants: priced.selectedVariants,
      selectedColors: priced.breakdown.filter((b) => b.kind === "FLOWER").map((b) => b.name),
      imageKey: p.images[0]?.storageKey ?? null,
      needsApproval: p.type === "STANDARD",
      tracksStock,
      prepMinutes: p.prepMinutes,
      isDemo: p.isDemo,
      error: itemError,
    });
  });

  // Акции, действующие сейчас
  const promos = await db.promotion.findMany({ where: { isActive: true, startsAt: { lte: now }, endsAt: { gte: now } } });
  const promotions: PromotionRule[] = promos.map((p) => ({ ...p }));

  // Промокод
  let promoCode: PromoCodeRule | null = null;
  let promoCodeId: string | null = null;
  let promoError: string | undefined;
  if (input.promoCode) {
    const code = input.promoCode.trim().toUpperCase();
    const pc = await db.promoCode.findUnique({ where: { code } });
    if (!pc || !pc.isActive || (pc.startsAt && pc.startsAt > now) || (pc.endsAt && pc.endsAt < now)) promoError = "Промокод не найден или срок его действия истёк";
    else if (pc.maxUses != null && pc.usesCount >= pc.maxUses) promoError = "Промокод уже использован максимальное число раз";
    else {
      const phone = input.customerPhone ? normalizePhone(input.customerPhone) : null;
      if (pc.perPhoneLimit != null && phone) {
        const used = await db.promoRedemption.count({ where: { promoCodeId: pc.id, customerPhone: phone, isActive: true } });
        if (used >= pc.perPhoneLimit) promoError = "Вы уже использовали этот промокод";
      }
      if (!promoError) {
        promoCode = { id: pc.id, code: pc.code, discountType: pc.discountType, discountValue: pc.discountValue, minOrderKop: pc.minOrderKop, categoryIds: pc.categoryIds };
        promoCodeId = pc.id;
      }
    }
    if (promoError && opts.strict) throw new AppError("PROMO_INVALID", promoError);
  }

  // Доставка
  let deliveryPriceKop = 0;
  if (input.deliveryMethod === "DELIVERY") {
    deliveryPriceKop = settings.deliveryBasePriceKop;
    if (input.slotId) {
      const slot = await db.deliverySlot.findUnique({ where: { id: input.slotId } });
      if (slot?.priceOverrideKop != null) deliveryPriceKop = slot.priceOverrideKop;
    }
  }

  const lines: QuoteLine[] = items.map((i) => ({
    key: i.key,
    productId: i.productId,
    type: i.type,
    categoryIds: byId.get(i.productId)!.categories.map((c) => c.categoryId),
    isPremium: byId.get(i.productId)!.isPremium,
    quantity: i.quantity,
    unitPriceKop: i.unitPriceKop,
  }));
  const totals = computeTotals({ lines, promotions, promoCode, deliveryPriceKop });
  for (const i of items) {
    i.discountKop = totals.lineDiscounts[i.key] ?? 0;
    i.lineTotalKop = i.unitPriceKop * i.quantity - i.discountKop;
  }
  if (totals.promoCodeStatus !== "APPLIED" && totals.promoCodeStatus !== "NONE") promoCodeId = null;
  const { lineDiscounts: _ld, ...rest } = totals;
  const needsApproval = items.some((i) => i.needsApproval);
  return {
    ...rest,
    promoCodeMessage: promoError ?? totals.promoCodeMessage,
    promoCodeStatus: promoError ? "NONE" : totals.promoCodeStatus,
    items,
    kind: needsApproval ? "NEEDS_APPROVAL" : "READY_ONLY",
    isPriceFinal: !needsApproval,
    prepMinutes: Math.max(settings.minPrepMinutes, ...items.map((i) => (i.type === "READY" || i.type === "ADDON" ? 0 : i.prepMinutes))),
    promoCodeId,
    errors,
  };
}
