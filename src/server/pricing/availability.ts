import type { IngredientInfo, VariantInfo } from "./types";

export function isVariantSellable(v: VariantInfo | undefined): v is VariantInfo {
  return !!v && v.isActive && v.isAvailable;
}

/** Доступные для выбора варианты ингредиента = разрешённые рецептурой ∩ отмеченные «есть». */
export function availableVariantsFor(ing: IngredientInfo, variants: Map<string, VariantInfo>): VariantInfo[] {
  return ing.allowedVariantIds.map((id) => variants.get(id)).filter(isVariantSellable);
}

export interface RecipeAvailability {
  available: boolean;
  missing: string[]; // человекочитаемые названия отсутствующих обязательных компонентов
}

/**
 * Типовой букет потенциально доступен, если для каждого обязательного ингредиента
 * есть хотя бы один разрешённый и доступный вариант цвета. Это НЕ подтверждение заказа:
 * количество проверяет продавец (ТЗ §6.2).
 */
export function computeRecipeAvailability(ingredients: IngredientInfo[], variants: Map<string, VariantInfo>): RecipeAvailability {
  const missing: string[] = [];
  for (const ing of ingredients) {
    if (!ing.isRequired) continue;
    if (availableVariantsFor(ing, variants).length === 0) {
      const colors = ing.allowedVariantIds.map((id) => variants.get(id)?.color).filter(Boolean).join("/");
      missing.push(`${ing.flowerTypeName}${colors ? " (" + colors + ")" : ""}`);
    }
  }
  return { available: missing.length === 0, missing };
}
