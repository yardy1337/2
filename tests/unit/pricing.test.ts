import { describe, expect, it } from "vitest";
import { priceProduct } from "@/server/pricing/price-product";
import { computeRecipeAvailability } from "@/server/pricing/availability";
import { computeTotals, type QuoteLine } from "@/server/pricing/cart-totals";
import type { ProductForPricing, VariantInfo } from "@/server/pricing/types";
import { allocate, formatRub, rubToKop } from "@/lib/money";

const v = (id: string, type: string, color: string, rub: number, isAvailable = true): VariantInfo => ({
  id, flowerTypeId: type, flowerTypeName: type === "rose" ? "Роза" : "Хризантема", color, retailPriceKop: rub * 100, isAvailable, isActive: true,
});

function variants(list: VariantInfo[]) {
  return new Map(list.map((x) => [x.id, x]));
}

const base = [v("rose-red", "rose", "Красная", 300), v("rose-white", "rose", "Белая", 280), v("rose-pink", "rose", "Розовая", 290, false), v("chr-white", "chr", "Белая", 200), v("chr-yellow", "chr", "Жёлтая", 190, false)];

const nezhnost: ProductForPricing = {
  id: "p1", slug: "nezhnost", type: "STANDARD", name: "Нежность", basePriceKop: null, laborPriceKop: 20000, isPremium: false, categoryIds: [],
  ingredients: [
    { id: "i1", flowerTypeId: "rose", flowerTypeName: "Роза", quantity: 5, isRequired: true, pricingRule: "VARIANT_PRICE", fixedPriceKop: null, defaultVariantId: "rose-red", allowedVariantIds: ["rose-red", "rose-white", "rose-pink"] },
    { id: "i2", flowerTypeId: "chr", flowerTypeName: "Хризантема", quantity: 4, isRequired: true, pricingRule: "VARIANT_PRICE", fixedPriceKop: null, defaultVariantId: "chr-white", allowedVariantIds: ["chr-white"] },
  ],
  components: [{ name: "Упаковка", kind: "PACKAGING", quantity: 1, retailPriceKop: 15000 }],
};

describe("деньги", () => {
  it("форматирует и парсит без float", () => {
    expect(formatRub(265000)).toBe("2 650 ₽");
    expect(rubToKop("19,99")).toBe(1999);
    expect(rubToKop("0.1")).toBe(10);
    expect(() => rubToKop("1.234")).toThrow();
  });
  it("распределяет остаток копеек", () => {
    expect(allocate(100, [1000, 1000, 1000])).toEqual([33, 33, 34]);
    expect(allocate(10, [0, 5])).toEqual([0, 10]);
  });
});

describe("расчёт цены типового букета (ТЗ §4.4)", () => {
  it("«Нежность» = 2 650 ₽", () => {
    const r = priceProduct(nezhnost, variants(base));
    expect(r.unitPriceKop).toBe(265000);
    expect(r.breakdown.map((b) => b.totalKop)).toEqual([150000, 80000, 15000, 20000]);
  });
  it("выбор другого доступного цвета меняет цену", () => {
    const r = priceProduct(nezhnost, variants(base), { i1: "rose-white" });
    expect(r.unitPriceKop).toBe(265000 - 5 * 2000);
  });
  it("нельзя выбрать цвет, отмеченный как отсутствующий (ТЗ §4.5)", () => {
    expect(() => priceProduct(nezhnost, variants(base), { i1: "rose-pink" })).toThrow(/нет в наличии/);
  });
  it("нельзя выбрать цвет, не предусмотренный рецептурой", () => {
    expect(() => priceProduct(nezhnost, variants(base), { i2: "chr-yellow" })).toThrow(/не предусмотрен/);
  });
  it("если цвет по умолчанию отсутствует — берётся другой доступный", () => {
    const list = base.map((x) => (x.id === "rose-red" ? { ...x, isAvailable: false } : x));
    const r = priceProduct(nezhnost, variants(list));
    expect(r.selectedVariants.i1).toBe("rose-white");
  });
});

describe("доступность рецептуры (тест 4)", () => {
  it("букет доступен, когда все обязательные компоненты есть", () => {
    expect(computeRecipeAvailability(nezhnost.ingredients, variants(base)).available).toBe(true);
  });
  it("выключение белых хризантем делает букет недоступным", () => {
    const list = base.map((x) => (x.id === "chr-white" ? { ...x, isAvailable: false } : x));
    const a = computeRecipeAvailability(nezhnost.ingredients, variants(list));
    expect(a.available).toBe(false);
    expect(a.missing[0]).toContain("Хризантема");
  });
  it("если есть допустимая замена цвета — букет остаётся доступным", () => {
    const list = base.map((x) => (x.id === "rose-red" ? { ...x, isAvailable: false } : x));
    expect(computeRecipeAvailability(nezhnost.ingredients, variants(list)).available).toBe(true);
  });
});

describe("итоги корзины, акции и промокоды", () => {
  const lines: QuoteLine[] = [
    { key: "0", productId: "premium", type: "STANDARD", categoryIds: ["c-premium"], isPremium: true, quantity: 1, unitPriceKop: 500000 },
    { key: "1", productId: "bear", type: "ADDON", categoryIds: ["c-gifts"], isPremium: false, quantity: 2, unitPriceKop: 120000 },
  ];
  const bearPromo = { id: "pr1", name: "Мишка со скидкой", triggerProductId: null, triggerCategoryId: null, triggerPremium: true, targetProductId: "bear", discountType: "PERCENT" as const, discountValue: 30, maxPerOrder: 1, combinableWithPromo: false };

  it("тест 7: премиум-букет даёт скидку на одну игрушку", () => {
    const t = computeTotals({ lines, promotions: [bearPromo], promoCode: null, deliveryPriceKop: 25000 });
    expect(t.lineDiscounts["1"]).toBe(36000);
    expect(t.totalKop).toBe(500000 + 240000 - 36000 + 25000);
  });
  it("предлагает акционный товар, если его нет в корзине", () => {
    const t = computeTotals({ lines: [lines[0]], promotions: [bearPromo], promoCode: null, deliveryPriceKop: 0 });
    expect(t.suggestions).toHaveLength(1);
  });
  it("скидки по умолчанию не суммируются — выбирается большая", () => {
    const code = { id: "pc", code: "LOVE", discountType: "AMOUNT" as const, discountValue: 10000, minOrderKop: 0, categoryIds: [] };
    const t = computeTotals({ lines, promotions: [bearPromo], promoCode: code, deliveryPriceKop: 0 });
    expect(t.discountKop).toBe(36000);
    expect(t.promoCodeStatus).toBe("NOT_COMBINABLE");
    const big = { ...code, discountValue: 50000 };
    const t2 = computeTotals({ lines, promotions: [bearPromo], promoCode: big, deliveryPriceKop: 0 });
    expect(t2.discountKop).toBe(50000);
  });
  it("сочетаемые скидки суммируются", () => {
    const code = { id: "pc", code: "LOVE", discountType: "AMOUNT" as const, discountValue: 10000, minOrderKop: 0, categoryIds: [] };
    const t = computeTotals({ lines, promotions: [{ ...bearPromo, combinableWithPromo: true }], promoCode: code, deliveryPriceKop: 0 });
    expect(t.discountKop).toBe(46000);
  });
  it("сумма к оплате не бывает отрицательной", () => {
    const code = { id: "pc", code: "ALL", discountType: "AMOUNT" as const, discountValue: 99999999, minOrderKop: 0, categoryIds: [] };
    const t = computeTotals({ lines, promotions: [], promoCode: code, deliveryPriceKop: 25000 });
    expect(t.discountKop).toBe(740000);
    expect(t.totalKop).toBe(25000);
  });
  it("бесплатная доставка и минимальная сумма", () => {
    const fd = { id: "fd", code: "FREE", discountType: "FREE_DELIVERY" as const, discountValue: 0, minOrderKop: 100000, categoryIds: [] };
    expect(computeTotals({ lines, promotions: [], promoCode: fd, deliveryPriceKop: 25000 }).deliveryPriceKop).toBe(0);
    const t = computeTotals({ lines: [lines[1]], promotions: [], promoCode: { ...fd, minOrderKop: 1000000 }, deliveryPriceKop: 25000 });
    expect(t.promoCodeStatus).toBe("MIN_ORDER");
    expect(t.deliveryPriceKop).toBe(25000);
  });
  it("процентный промокод только на категории", () => {
    const code = { id: "pc", code: "GIFT10", discountType: "PERCENT" as const, discountValue: 10, minOrderKop: 0, categoryIds: ["c-gifts"] };
    const t = computeTotals({ lines, promotions: [], promoCode: code, deliveryPriceKop: 0 });
    expect(t.lineDiscounts).toEqual({ "0": 0, "1": 24000 });
  });
});
