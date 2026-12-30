import type { GameConfigRegistry } from "../config/ConfigRegistry";
import { extendGameConfigMerchandise } from "../config/ConfigValidator";
import type { CategoryDefinition, ItemDefinition } from "../config/ConfigTypes";

export const PREPARED_FOOD_CATEGORY = "category_prepared_food";
export const FOOD_INGREDIENT_CATEGORY = "category_food_ingredients";
export const FOOD_TISSUE_CATEGORY = "category_daily_goods";
export const FOOD_TISSUE_ITEM = "item_dining_tissue";
export const FOOD_DRINK_ITEM = "item_bottled_water";
export const FOOD_RECIPE_VERSION = 1;

export interface FoodRecipe {
  readonly id: string;
  readonly outputItemId: string;
  readonly name: string;
  readonly kind: "portable" | "main";
  readonly nominalMinutes: number;
  readonly ingredients: readonly { readonly itemId: string; readonly quantity: number }[];
}
const freezeRecipe = (recipe: FoodRecipe): FoodRecipe => Object.freeze({ ...recipe, ingredients: Object.freeze(recipe.ingredients.map(row => Object.freeze({ ...row }))) });
export const FOOD_RECIPES: readonly FoodRecipe[] = Object.freeze([
  freezeRecipe({ id: "recipe_oden", outputItemId: "item_meal_oden", name: "关东煮", kind: "portable", nominalMinutes: 3, ingredients: [{ itemId: "item_ingredient_broth", quantity: 1 }, { itemId: "item_ingredient_fishcake", quantity: 2 }] }),
  freezeRecipe({ id: "recipe_hotdog", outputItemId: "item_meal_hotdog", name: "热狗", kind: "portable", nominalMinutes: 3, ingredients: [{ itemId: "item_ingredient_sausage", quantity: 1 }, { itemId: "item_ingredient_bread", quantity: 1 }] }),
  freezeRecipe({ id: "recipe_riceball", outputItemId: "item_meal_riceball", name: "加热饭团", kind: "portable", nominalMinutes: 2, ingredients: [{ itemId: "item_ingredient_riceball", quantity: 1 }] }),
  freezeRecipe({ id: "recipe_noodles", outputItemId: "item_meal_noodles", name: "热拌面", kind: "main", nominalMinutes: 5, ingredients: [{ itemId: "item_ingredient_noodle", quantity: 1 }, { itemId: "item_ingredient_topping", quantity: 1 }] }),
  freezeRecipe({ id: "recipe_rice", outputItemId: "item_meal_rice", name: "热拌饭", kind: "main", nominalMinutes: 5, ingredients: [{ itemId: "item_ingredient_rice", quantity: 1 }, { itemId: "item_ingredient_topping", quantity: 1 }] }),
]);
const category = (id: string, name: string, sortOrder: number): CategoryDefinition => ({ id, name, displayName: name, parentId: "category_food_and_drinks", sortOrder });
const item = (id: string, name: string, categoryId: string, tags: readonly string[], basePurchasePriceCents: number, referenceRetailPriceCents: number, supplierIds: readonly string[], shelfType: string, unit = "份"): ItemDefinition => ({
  id, name, categoryId, tags, basePurchasePriceCents, referenceRetailPriceCents, unlockShopLevel: 1, requiredEquipmentIds: [],
  supplierIds, shelfType, shelfLifeDays: null, seasonTags: [], festivalIds: [], unit, assetKey: "placeholder_item",
});
const material = (id: string, name: string, cost: number): ItemDefinition => item(id, name, FOOD_INGREDIENT_CATEGORY, ["food_ingredient"], cost, cost + 1, ["supplier_market"], "food_ingredient");
const meal = (id: string, name: string, price: number, kind: string): ItemDefinition => item(id, name, PREPARED_FOOD_CATEGORY, ["prepared_food", kind], 0, price, [], "prepared_food");

// Explicit mode overlay, not a mutation of the production JSON used by old save modes.
const CATEGORIES = [category(PREPARED_FOOD_CATEGORY, "店内热食", 40), category(FOOD_INGREDIENT_CATEGORY, "热食原料", 50), { id: "category_daily", name: "日用百货", displayName: "日用百货", parentId: null, sortOrder: 30 }, { ...category(FOOD_TISSUE_CATEGORY, "日用消耗品", 10), parentId: "category_daily" }] as const;
const ITEMS = [
  material("item_ingredient_broth", "汤底", 80), material("item_ingredient_fishcake", "关东煮丸子", 100),
  material("item_ingredient_sausage", "香肠", 140), material("item_ingredient_bread", "热狗面包", 80),
  material("item_ingredient_riceball", "待加热饭团", 220), material("item_ingredient_noodle", "面条份", 160),
  material("item_ingredient_rice", "米饭份", 190), material("item_ingredient_topping", "拌饭面配料", 250),
  meal("item_meal_oden", "关东煮", 750, "portable"), meal("item_meal_hotdog", "热狗", 650, "portable"),
  meal("item_meal_riceball", "加热饭团", 550, "portable"), meal("item_meal_noodles", "热拌面", 1250, "main"),
  meal("item_meal_rice", "热拌饭", 1350, "main"),
  item(FOOD_TISSUE_ITEM, "餐用纸巾", FOOD_TISSUE_CATEGORY, ["daily", "tissue"], 75, 200, ["supplier_market"], "general", "包"),
] as const;
export function isFoodIngredient(item: Pick<ItemDefinition, "shelfType">): boolean { return item.shelfType === "food_ingredient"; }
export function isPreparedMeal(item: Pick<ItemDefinition, "shelfType">): boolean { return item.shelfType === "prepared_food"; }
export function getFoodRecipe(recipeId: string): FoodRecipe {
  const found = FOOD_RECIPES.find(r => r.id === recipeId);
  if (!found) throw new Error("UNKNOWN_FOOD_RECIPE:" + recipeId);
  return found;
}
export function hasPreparedFoodConfig(config: GameConfigRegistry): boolean {
  return config.getCategories().some(c => c.id === PREPARED_FOOD_CATEGORY);
}
export function validatePreparedFoodConfig(config: GameConfigRegistry): void {
  if (!hasPreparedFoodConfig(config)) throw new Error("FOOD_CONFIG_NOT_ENABLED");
  const outputSet = new Set<string>();
  for (const r of FOOD_RECIPES) {
    const output = config.getItem(r.outputItemId);
    if (outputSet.has(output.id) || output.categoryId !== PREPARED_FOOD_CATEGORY || !isPreparedMeal(output) || output.supplierIds.length !== 0
      || !Number.isSafeInteger(r.nominalMinutes) || r.nominalMinutes < 1) throw new Error("INVALID_FOOD_RECIPE:" + r.id);
    outputSet.add(output.id);
    const seen = new Set<string>();
    for (const ingredient of r.ingredients) {
      const raw = config.getItem(ingredient.itemId);
      if (seen.has(raw.id) || !isFoodIngredient(raw) || raw.categoryId !== FOOD_INGREDIENT_CATEGORY || raw.supplierIds.length === 0
        || !Number.isSafeInteger(ingredient.quantity) || ingredient.quantity < 1) throw new Error("INVALID_FOOD_RECIPE_INGREDIENT:" + r.id);
      seen.add(raw.id);
    }
    if (seen.size < 1) throw new Error("INVALID_EMPTY_FOOD_RECIPE:" + r.id);
  }
  config.getItem(FOOD_DRINK_ITEM); config.getItem(FOOD_TISSUE_ITEM);
}
export function withPreparedFoodConfig(base: GameConfigRegistry): GameConfigRegistry {
  if (hasPreparedFoodConfig(base)) { validatePreparedFoodConfig(base); return base; }
  const supplier = base.getSupplier("supplier_market");
  const extraSupplied = ITEMS.filter(i => i.supplierIds.includes(supplier.id)).map(i => i.id);
  const result = extendGameConfigMerchandise(base, CATEGORIES, ITEMS, [{ supplierId: supplier.id, itemIds: extraSupplied }], "prepared-food-v1",
    { ...base.getStoreLayout(), preparedFoodMode: "food-v1" });
  validatePreparedFoodConfig(result);
  return result;
}
