import { AppError } from "@/lib/errors";
import { assertKop } from "@/lib/money";
import { availableVariantsFor, isVariantSellable } from "./availability";
import type { BreakdownLine, PricedProduct, ProductForPricing, VariantInfo } from "./types";

/**
 * Цена единицы товара (ТЗ §7.2):
 * цветы (кол-во × розничная цена выбранного цвета) + компоненты + работа флориста.
 * Для READY/ADDON — фиксированная цена товара. CUSTOM — цена после согласования.
 * selection: ingredientId → variantId, выбранные покупателем.
 */
export function priceProduct(
  p: ProductForPricing,
  variants: Map<string, VariantInfo>,
  selection: Record<string, string> = {},
): PricedProduct {
  if (p.type === "CUSTOM") {
    return { productId: p.id, unitPriceKop: 0, breakdown: [], selectedVariants: {}, omittedOptional: [], isPriceFinal: false };
  }
  if (p.type === "READY" || p.type === "ADDON") {
    if (p.basePriceKop == null) throw new AppError("NO_PRICE", `У товара «${p.name}» не указана цена`);
    const unit = assertKop(p.basePriceKop);
    return {
      productId: p.id,
      unitPriceKop: unit,
      breakdown: [{ kind: "BASE", name: p.name, quantity: 1, unitPriceKop: unit, totalKop: unit }],
      selectedVariants: {},
      omittedOptional: [],
      isPriceFinal: true,
    };
  }

  const breakdown: BreakdownLine[] = [];
  const selected: Record<string, string> = {};
  const omitted: string[] = [];

  for (const key of Object.keys(selection)) {
    if (!p.ingredients.some((i) => i.id === key)) {
      throw new AppError("BAD_SELECTION", "Выбран цвет для цветка, которого нет в этом букете");
    }
  }

  for (const ing of p.ingredients) {
    const options = availableVariantsFor(ing, variants);
    const wanted = selection[ing.id];
    let chosen: VariantInfo | undefined;
    if (wanted) {
      if (!ing.allowedVariantIds.includes(wanted)) {
        throw new AppError("COLOR_NOT_ALLOWED", `Этот цвет не предусмотрен для «${ing.flowerTypeName}» в данном букете`);
      }
      chosen = variants.get(wanted);
      if (!isVariantSellable(chosen)) {
        throw new AppError("COLOR_UNAVAILABLE", `${ing.flowerTypeName} (${variants.get(wanted)?.color ?? "цвет"}) сейчас нет в наличии — выберите другой цвет`);
      }
    } else {
      const def = variants.get(ing.defaultVariantId);
      chosen = isVariantSellable(def) && ing.allowedVariantIds.includes(def.id) ? def : options[0];
    }
    if (!chosen) {
      if (!ing.isRequired) {
        omitted.push(ing.flowerTypeName);
        continue;
      }
      throw new AppError("RECIPE_UNAVAILABLE", `Букет сейчас нельзя собрать: нет «${ing.flowerTypeName}»`);
    }
    const unit = ing.pricingRule === "FIXED" ? assertKop(ing.fixedPriceKop ?? 0) : assertKop(chosen.retailPriceKop);
    selected[ing.id] = chosen.id;
    breakdown.push({
      kind: "FLOWER",
      name: `${ing.flowerTypeName} ${chosen.color.toLowerCase()}`,
      quantity: ing.quantity,
      unitPriceKop: unit,
      totalKop: unit * ing.quantity,
      variantId: chosen.id,
    });
  }

  for (const c of p.components) {
    breakdown.push({ kind: "COMPONENT", name: c.name, quantity: c.quantity, unitPriceKop: c.retailPriceKop, totalKop: c.retailPriceKop * c.quantity });
  }
  if (p.laborPriceKop > 0) {
    breakdown.push({ kind: "LABOR", name: "Работа флориста", quantity: 1, unitPriceKop: p.laborPriceKop, totalKop: p.laborPriceKop });
  }

  const unitPriceKop = assertKop(breakdown.reduce((s, l) => s + l.totalKop, 0));
  return { productId: p.id, unitPriceKop, breakdown, selectedVariants: selected, omittedOptional: omitted, isPriceFinal: true };
}
