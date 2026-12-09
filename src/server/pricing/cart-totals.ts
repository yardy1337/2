import { allocate, percentOf, type Kop } from "@/lib/money";

export interface QuoteLine {
  key: string; // индекс строки корзины
  productId: string;
  type: "READY" | "STANDARD" | "CUSTOM" | "ADDON";
  categoryIds: string[];
  isPremium: boolean;
  quantity: number;
  unitPriceKop: Kop;
}

export interface PromotionRule {
  id: string;
  name: string;
  triggerProductId: string | null;
  triggerCategoryId: string | null;
  triggerPremium: boolean;
  targetProductId: string;
  discountType: "AMOUNT" | "PERCENT";
  discountValue: number;
  maxPerOrder: number;
  combinableWithPromo: boolean;
}

export interface PromoCodeRule {
  id: string;
  code: string;
  discountType: "AMOUNT" | "PERCENT" | "FREE_DELIVERY";
  discountValue: number;
  minOrderKop: Kop;
  categoryIds: string[];
}

export interface TotalsInput {
  lines: QuoteLine[];
  promotions: PromotionRule[]; // уже отфильтрованы по активности и датам
  promoCode: PromoCodeRule | null; // уже проверен на активность/лимиты
  deliveryPriceKop: Kop;
}

export interface AppliedDiscount {
  source: "PROMOTION" | "PROMO_CODE";
  id: string;
  title: string;
  amountKop: Kop;
}

export interface Totals {
  itemsTotalKop: Kop;
  lineDiscounts: Record<string, Kop>;
  discountKop: Kop;
  deliveryPriceKop: Kop;
  totalKop: Kop;
  applied: AppliedDiscount[];
  promoCodeStatus: "NONE" | "APPLIED" | "NOT_COMBINABLE" | "MIN_ORDER" | "NO_ELIGIBLE_ITEMS";
  promoCodeMessage?: string;
  suggestions: { promotionId: string; title: string; targetProductId: string }[];
}

function lineTotal(l: QuoteLine) {
  return l.unitPriceKop * l.quantity;
}

function triggerMatches(p: PromotionRule, l: QuoteLine) {
  return (
    (p.triggerProductId != null && l.productId === p.triggerProductId) ||
    (p.triggerCategoryId != null && l.categoryIds.includes(p.triggerCategoryId)) ||
    (p.triggerPremium && l.isPremium)
  );
}

/**
 * Итоги корзины (ТЗ §7.2, §11). Порядок: позиции → акции → промокод → доставка.
 * По умолчанию скидки не суммируются: если акция не сочетается с промокодом,
 * применяется одна наибольшая выгода. Скидка не превышает стоимость позиций.
 */
export function computeTotals(input: TotalsInput): Totals {
  const { lines, promotions, promoCode } = input;
  const itemsTotalKop = lines.reduce((s, l) => s + lineTotal(l), 0);

  // 1. Перекрёстные акции
  const promoDisc: Record<string, Kop> = {};
  const promoApplied: (AppliedDiscount & { combinable: boolean })[] = [];
  const suggestions: Totals["suggestions"] = [];
  for (const p of promotions) {
    if (!lines.some((l) => triggerMatches(p, l))) continue;
    const targets = lines.filter((l) => l.productId === p.targetProductId);
    if (targets.length === 0) {
      suggestions.push({ promotionId: p.id, title: p.name, targetProductId: p.targetProductId });
      continue;
    }
    let unitsLeft = p.maxPerOrder;
    let total = 0;
    for (const t of targets) {
      if (unitsLeft <= 0) break;
      const units = Math.min(t.quantity, unitsLeft);
      const per = p.discountType === "AMOUNT" ? Math.min(p.discountValue, t.unitPriceKop) : percentOf(t.unitPriceKop, p.discountValue);
      const already = promoDisc[t.key] ?? 0;
      const amount = Math.min(per * units, lineTotal(t) - already);
      if (amount <= 0) continue;
      promoDisc[t.key] = already + amount;
      total += amount;
      unitsLeft -= units;
    }
    if (total > 0) promoApplied.push({ source: "PROMOTION", id: p.id, title: p.name, amountKop: total, combinable: p.combinableWithPromo });
  }
  const promotionsTotal = promoApplied.reduce((s, a) => s + a.amountKop, 0);

  // 2. Промокод
  let codeDisc: Record<string, Kop> = {};
  let codeTotal = 0;
  let freeDelivery = false;
  let promoCodeStatus: Totals["promoCodeStatus"] = "NONE";
  let promoCodeMessage: string | undefined;
  if (promoCode) {
    const eligible = lines.filter((l) => promoCode.categoryIds.length === 0 || l.categoryIds.some((c) => promoCode.categoryIds.includes(c)));
    if (itemsTotalKop < promoCode.minOrderKop) {
      promoCodeStatus = "MIN_ORDER";
      promoCodeMessage = "Сумма заказа меньше минимальной для этого промокода";
    } else if (eligible.length === 0 && promoCode.discountType !== "FREE_DELIVERY") {
      promoCodeStatus = "NO_ELIGIBLE_ITEMS";
      promoCodeMessage = "Промокод не действует на товары в корзине";
    } else if (promoCode.discountType === "FREE_DELIVERY") {
      freeDelivery = true;
      codeTotal = input.deliveryPriceKop; // выгода — для сравнения
      promoCodeStatus = "APPLIED";
    } else {
      const remaining = eligible.map((l) => lineTotal(l) - (promoDisc[l.key] ?? 0));
      const base = remaining.reduce((a, b) => a + b, 0);
      const amount = Math.min(
        base,
        promoCode.discountType === "AMOUNT" ? promoCode.discountValue : percentOf(base, promoCode.discountValue),
      );
      const parts = allocate(amount, remaining);
      codeDisc = Object.fromEntries(eligible.map((l, i) => [l.key, parts[i]]));
      codeTotal = amount;
      promoCodeStatus = "APPLIED";
    }
  }

  // 3. Сочетаемость
  let usePromotions = true;
  let useCode = promoCodeStatus === "APPLIED";
  if (useCode && promoApplied.some((a) => !a.combinable)) {
    // Без суммирования: оставляем большую выгоду. Сравнение — без учёта пересечения скидок.
    const codeAlone = promoCode!.discountType === "FREE_DELIVERY" ? input.deliveryPriceKop : (() => {
      const elig = lines.filter((l) => promoCode!.categoryIds.length === 0 || l.categoryIds.some((c) => promoCode!.categoryIds.includes(c)));
      const base = elig.reduce((s, l) => s + lineTotal(l), 0);
      return Math.min(base, promoCode!.discountType === "AMOUNT" ? promoCode!.discountValue : percentOf(base, promoCode!.discountValue));
    })();
    if (codeAlone > promotionsTotal) {
      usePromotions = false;
      if (promoCode!.discountType !== "FREE_DELIVERY") {
        const elig = lines.filter((l) => promoCode!.categoryIds.length === 0 || l.categoryIds.some((c) => promoCode!.categoryIds.includes(c)));
        const parts = allocate(codeAlone, elig.map(lineTotal));
        codeDisc = Object.fromEntries(elig.map((l, i) => [l.key, parts[i]]));
      }
      codeTotal = codeAlone;
      promoCodeMessage = "Промокод выгоднее акции — применён промокод (скидки не суммируются)";
    } else {
      useCode = false;
      freeDelivery = false;
      promoCodeStatus = "NOT_COMBINABLE";
      promoCodeMessage = "Скидки не суммируются: акция по корзине выгоднее промокода";
    }
  }

  const lineDiscounts: Record<string, Kop> = {};
  for (const l of lines) {
    const d = (usePromotions ? promoDisc[l.key] ?? 0 : 0) + (useCode ? codeDisc[l.key] ?? 0 : 0);
    lineDiscounts[l.key] = Math.min(d, lineTotal(l));
  }
  const discountKop = Object.values(lineDiscounts).reduce((a, b) => a + b, 0);
  const deliveryPriceKop = freeDelivery && useCode ? 0 : input.deliveryPriceKop;
  const applied: AppliedDiscount[] = [
    ...(usePromotions ? promoApplied.map(({ combinable: _c, ...a }) => a) : []),
    ...(useCode && promoCode ? [{ source: "PROMO_CODE" as const, id: promoCode.id, title: `Промокод ${promoCode.code}`, amountKop: codeTotal }] : []),
  ];
  return {
    itemsTotalKop,
    lineDiscounts,
    discountKop,
    deliveryPriceKop,
    totalKop: Math.max(0, itemsTotalKop - discountKop + deliveryPriceKop),
    applied,
    promoCodeStatus,
    promoCodeMessage,
    suggestions,
  };
}
