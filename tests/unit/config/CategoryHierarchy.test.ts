import { describe, expect, it } from "vitest";
import { buildGameConfigRegistry } from "../../../assets/scripts/domain/config/ConfigValidator";
import { PRODUCTION_GAME_CONFIG, readProductionConfigRaw } from "../../fixtures/config/ProductionConfigFixture";

function cloneRaw() {
  const raw = readProductionConfigRaw();
  const manifest = JSON.parse(JSON.stringify(raw.manifest));
  const collections = new Map<string, any>();
  for (const [name, value] of raw.collections) collections.set(name, JSON.parse(JSON.stringify(value)));
  return { manifest, collections };
}
describe("TASK-006B B09–B13/B17 两级商品分类", () => {
  it("B09 一级/二级稳定加载，保留所有原二级ID与中文名称", () => {
    expect(PRODUCTION_GAME_CONFIG.getPrimaryCategories().map((x) => x.id)).toEqual(["category_food_and_drinks", "category_education_and_office"]);
    expect(PRODUCTION_GAME_CONFIG.getPrimaryCategories().map((x) => x.displayName)).toEqual(["食品饮料", "文教办公"]);
    expect(PRODUCTION_GAME_CONFIG.getChildCategories("category_food_and_drinks").map((x) => x.id)).toEqual(["category_drinks", "category_snacks", "category_food"]);
    expect(PRODUCTION_GAME_CONFIG.getChildCategories("category_education_and_office").map((x) => x.id)).toEqual(["category_stationery"]);
  });
  it("B10 非法父引用/自环/循环/超两级被拒绝", () => {
    const build = (mutate: (cats: any[]) => void) => { const raw = cloneRaw(); mutate(raw.collections.get("categories").categories); return () => buildGameConfigRegistry(raw.manifest, raw.collections); };
    expect(build((c) => { c[2].parentId = "category_missing"; })).toThrow();
    expect(build((c) => { c[0].parentId = c[0].id; })).toThrow();
    expect(build((c) => { c[0].parentId = c[1].id; c[1].parentId = c[0].id; })).toThrow();
    expect(build((c) => { c[2].parentId = "category_drinks"; })).toThrow();
    expect(build((c) => { c[2].displayName = ""; })).toThrow();
    expect(build((c) => { c[2].sortOrder = -1; })).toThrow();
    expect(build((c) => { c.push({ ...c[2] }); })).toThrow();
  });
  it("B11 一级查询所有后代商品；B12 二级查询精准稳定", () => {
    expect(PRODUCTION_GAME_CONFIG.getItemsByCategory("category_food_and_drinks").map((x) => x.id)).toEqual([
      "item_bottled_water", "item_spicy_snack", "item_instant_noodle", "item_potato_chips", "item_biscuit", "item_boxed_milk", "item_chewing_gum",
    ]);
    expect(PRODUCTION_GAME_CONFIG.getItemsByCategory("category_education_and_office").map((x) => x.id)).toEqual(["item_gel_pen", "item_exercise_book", "item_eraser"]);
    expect(PRODUCTION_GAME_CONFIG.getItemsByCategory("category_drinks").map((x) => x.id)).toEqual(["item_bottled_water", "item_boxed_milk"]);
    expect(PRODUCTION_GAME_CONFIG.getItemsByCategory("category_snacks").map((x) => x.id)).toEqual(["item_spicy_snack", "item_potato_chips", "item_biscuit", "item_chewing_gum"]);
    expect(PRODUCTION_GAME_CONFIG.getItemsByCategory("category_food").map((x) => x.id)).toEqual(["item_instant_noodle"]);
    expect(PRODUCTION_GAME_CONFIG.getItemsByCategory("category_stationery").map((x) => x.id)).toEqual(["item_gel_pen", "item_exercise_book", "item_eraser"]);
    expect(PRODUCTION_GAME_CONFIG.getItemCategoryPath("item_bottled_water").map((x) => x.displayName)).toEqual(["食品饮料", "饮料"]);
    expect(PRODUCTION_GAME_CONFIG.getItemCategoryPath("item_eraser").map((x) => x.id)).toEqual(["category_education_and_office", "category_stationery"]);
    expect(Object.isFrozen(PRODUCTION_GAME_CONFIG.getCategories()[0])).toBe(true);
  });
  it("B13 顾客偏好仍引用原二级分类语义；B17 新商品自动进入后代查询", () => {
    expect(PRODUCTION_GAME_CONFIG.getCustomerArchetype("customer_student").preferredCategoryWeights).toMatchObject({ category_snacks: 50, category_drinks: 30, category_stationery: 40 });
    const raw = cloneRaw();
    const items = raw.collections.get("items").items;
    items.push({ ...items[0], id: "item_new_drink", name: "测试新饮料", categoryId: "category_drinks" });
    raw.collections.get("suppliers").suppliers[0].itemIds.push("item_new_drink");
    const ext = buildGameConfigRegistry(raw.manifest, raw.collections);
    expect(ext.getItemsByCategory("category_drinks").map((x) => x.id)).toContain("item_new_drink");
    expect(ext.getItemsByCategory("category_food_and_drinks").map((x) => x.id)).toContain("item_new_drink");
    const topItem = cloneRaw(); topItem.collections.get("items").items[0].categoryId = "category_food_and_drinks";
    expect(() => buildGameConfigRegistry(topItem.manifest, topItem.collections)).toThrow();
  });
});
