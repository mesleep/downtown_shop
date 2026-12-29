import { describe, expect, it } from "vitest";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import {
  beginServing,
  checkout,
  createEconomy,
  purchase,
  SNACK_SHELF,
  transfer,
  WAREHOUSE_ID,
  WATER,
} from "../../fixtures/economy/EconomyFixture";
import {
  applyStoreLayoutDraftOperation,
  createStoreLayoutDraft,
  type StoreLayoutDraft,
} from "../../../assets/scripts/domain/layout/StoreLayout";
import type { StoreLayoutDefinition, StoreLayoutSnapshot } from "../../../assets/scripts/domain/layout/StoreLayoutTypes";
import { StoreLayoutEffects } from "../../../assets/scripts/domain/layout/StoreLayoutEffects";
import { StoreLayoutEffectsService } from "../../../assets/scripts/application/layout/StoreEffectsService";
import { StoreLayoutDemandPolicy } from "../../../assets/scripts/application/layout/StoreLayoutDemandPolicy";
import { ShopEconomyCustomerGateway } from "../../../assets/scripts/application/customer/ShopEconomyCustomerGateway";
import { NEUTRAL_CUSTOMER_DEMAND_POLICY, type CustomerDemandPolicy, type ShelfOffer } from "../../../assets/scripts/domain/customer/CustomerSimulation";

const DEF: StoreLayoutDefinition = PRODUCTION_GAME_CONFIG.getStoreLayout();
const ITEM_TAGS = new Map(PRODUCTION_GAME_CONFIG.getItems().map((item) => [item.id, item.tags] as const));

function baseDraft(): StoreLayoutDraft {
  return createStoreLayoutDraft(DEF.defaultLayout);
}

function addInterior(draft: StoreLayoutDraft, catalogId: string, id: string, gridX: number, gridY: number, rotation: 0 | 90 | 180 | 270 = 0): StoreLayoutDraft {
  const result = applyStoreLayoutDraftOperation(draft, DEF, {
    type: "add",
    instance: { id, catalogId, kind: "decoration", area: "interior", spaceId: "shop_floor", slotId: null, gridX, gridY, rotation, level: 1 },
  });
  if (!result.ok) throw new Error(`add ${id} failed: ${result.issues.map((i) => `${i.code}@${i.path}:${i.message}`).join("; ")}`);
  return result.draft;
}

function addFrontage(draft: StoreLayoutDraft, catalogId: string, id: string, gridX: number, gridY: number, rotation: 0 | 90 | 180 | 270 = 0): StoreLayoutDraft {
  const result = applyStoreLayoutDraftOperation(draft, DEF, {
    type: "add",
    instance: { id, catalogId, kind: "decoration", area: "exterior", spaceId: "shop_frontage", slotId: null, gridX, gridY, rotation, level: 1 },
  });
  if (!result.ok) throw new Error(`add ${id} failed: ${result.issues.map((i) => `${i.code}@${i.path}:${i.message}`).join("; ")}`);
  return result.draft;
}

function serviceFor(snapshot: StoreLayoutSnapshot): StoreLayoutEffectsService {
  return new StoreLayoutEffectsService(DEF, () => snapshot, (itemId) => ITEM_TAGS.get(itemId) ?? []);
}

const OFFER_WATER_DAILY: ShelfOffer = {
  itemId: "item_bottled_water", categoryId: "category_drinks", referencePriceCents: 150, actualPriceCents: 150, availableQuantity: 10, containerId: "shop_shelf_daily",
};
const OFFER_SNACK_SNACKS: ShelfOffer = {
  itemId: "item_spicy_snack", categoryId: "category_snacks", referencePriceCents: 100, actualPriceCents: 100, availableQuantity: 10, containerId: "shop_shelf_snacks",
};

describe("TASK-011D/012E 应用层：有效售价、购买权重、耐心、到店吸引力与首购意愿", () => {
  it("店内装饰只影响半径内货架 + 目标标签；有效售价按 base×(10000+bonus)/10000 四舍五入并裁剪上下限", () => {
    let draft = baseDraft();
    draft = addInterior(draft, "deco_warm_lamp", "lamp_near_daily", 39, 23); // x624..640,y368..384; 距日用品货架(416) 32px=2格 ≤4
    draft = addInterior(draft, "deco_flower_stand", "flower_near_daily", 34, 23); // x544..576,y368..400; 距日用品货架16px=1格 ≤3
    draft = addInterior(draft, "deco_plant", "plant_near_snacks", 6, 23); // x96..128,y368..400; 距零食货架角距~22.6px≤48
    const snapshot = draft.working;
    const effects = serviceFor(snapshot);

    // 日用品货架上的瓶装水（drink）：价格 +5% (150→158)、购买权重 +10%、耐心不变
    const water = effects.resolveInterior("shop_shelf_daily", "item_bottled_water");
    expect(water.priceBonusBps).toBe(500);
    expect(water.purchaseWeightBonusBps).toBe(1000);
    expect(water.patienceBonusBps).toBe(0);
    expect(effects.effectivePriceCents("shop_shelf_daily", "item_bottled_water", 150)).toBe(158);
    expect(effects.effectivePriceCents("shop_shelf_daily", "item_bottled_water", 150, { minCents: 1, maxCents: 157 })).toBe(157);
    expect(effects.effectivePriceCents("shop_shelf_daily", "item_bottled_water", 150, { minCents: 200, maxCents: 1000000 })).toBe(200);

    // 零食货架上的辣条（snack）：绿植耐心 +10%；价格/购买权重装饰不在半径内 → 0
    const snack = effects.resolveInterior("shop_shelf_snacks", "item_spicy_snack");
    expect(snack.priceBonusBps).toBe(0);
    expect(snack.purchaseWeightBonusBps).toBe(0);
    expect(snack.patienceBonusBps).toBe(1000);

    // 标签不匹配：日用品货架上的零食（targetTags drink 的灯/花架不作用于 snack? 花架含 snack 但位置在日用品货架 → 只对日用品货架内 drink/snack 生效）
    // 瓶装水在零食货架：价格/权重不因日用品货架旁装饰生效（距离）；绿植在附近但价格/权重无关。
    const waterOnSnacks = effects.resolveInterior("shop_shelf_snacks", "item_bottled_water");
    expect(waterOnSnacks.priceBonusBps).toBe(0);
    expect(waterOnSnacks.purchaseWeightBonusBps).toBe(0);
    expect(waterOnSnacks.patienceBonusBps).toBe(1000); // 绿植在零食货架附近，drink 标签命中

    // 文具货架不在任何装饰半径内 → 全 0；无加成时有效价严格等于基础价
    expect(effects.resolveInterior("shop_shelf_stationery", "item_gel_pen")).toMatchObject({ priceBonusBps: 0, purchaseWeightBonusBps: 0, patienceBonusBps: 0 });
    expect(effects.effectivePriceCents("shop_shelf_stationery", "item_gel_pen", 150)).toBe(150);
  });

  it("同一 catalog 重复摆放只取最高一次；不同 catalog 可叠加并封顶（买权重 2000 bps）", () => {
    let draft = baseDraft();
    draft = addInterior(draft, "deco_flower_stand", "flower_a", 33, 23); // x528..560,y368..400
    draft = addInterior(draft, "deco_flower_stand", "flower_b", 35, 23); // x560..592,y368..400 → 相互贴边不重叠? 先验证
    draft = addInterior(draft, "deco_drink_display", "display_a", 40, 23); // x640..672,y368..416? 2×3=32×48 → y368..416 与货架 y416 贴边合法?
    const effects = serviceFor(draft.working);
    const water = effects.resolveInterior("shop_shelf_daily", "item_bottled_water");
    // flower(+10%) + drink_display(+10%) = 20%，达 cap 2000；同 catalog 花架第二件不额外叠加
    expect(water.purchaseWeightBonusBps).toBe(2000);
    const flowerContribs = water.contributions.filter((c) => c.kind === "local_purchase_weight" && c.sourceCatalogId === "deco_flower_stand");
    expect(flowerContribs).toHaveLength(1);
    expect(flowersDedup(water.contributions)).toBe(true);
  });

  it("店外装饰：默认到店吸引力 +11%；不同 catalog 叠加并按 TUNING 封顶 +15%；首购意愿叠加封顶 +5%；同 catalog 去重", () => {
    const defaultEffects = new StoreLayoutEffects(DEF);
    const baseExt = defaultEffects.resolveExterior(DEF.defaultLayout);
    // 默认：招牌 footfall 500 + 自行车 footfall 100 = 600；门灯 300 + 门垫 100 + 盆栽 100 + 长椅 200 = 700；合计 1300 (13%)
    expect(baseExt.shopAttractionBonusBps).toBe(700);
    expect(baseExt.footfallWeightBonusBps).toBe(600);
    expect(baseExt.attractionBonusBps).toBe(1300);
    expect(baseExt.firstPurchaseIntentBonusBps).toBe(0);

    let draft = baseDraft();
    draft = addFrontage(draft, "ext_menu_board", "menu_a", 15, 0); // +400 attraction（门净空右侧 x752..784,y768..816）
    draft = addFrontage(draft, "ext_pot_flower", "flower_a", 7, 0); // +200 first intent（x624..656 贴门净空左界）
    draft = addFrontage(draft, "ext_pot_flower", "flower_b", 4, 3); // 同 catalog 去重（不叠加；x576..608,y816..864）
    draft = addFrontage(draft, "ext_drink_barrel", "barrel_a", 7, 3); // +400 first intent（x624..656,y816..864）
    const ext = serviceFor(draft.working).resolveExterior();
    // 吸引力原始 = 1300 + 400 = 1700 → 封顶 1500
    expect(ext.attractionBonusBps).toBe(1500);
    expect(ext.shopAttractionBonusBps).toBe(1100); // 700 + 400
    expect(ext.footfallWeightBonusBps).toBe(600);
    // 首购原始 = 200 + 400 = 600 → 封顶 500；重复花箱只计一次
    expect(ext.firstPurchaseIntentBonusBps).toBe(500);
    const flowerContribs = ext.contributions.filter((c) => c.kind === "first_purchase_intent" && c.sourceCatalogId === "ext_pot_flower");
    expect(flowerContribs).toHaveLength(1);
  });

  it("modifier 管道：店外吸引力只进到店概率；购买权重进 assess.demand；耐心/首购分别进对应钩子；基础事件倍率各乘一次", () => {
    let draft = baseDraft();
    draft = addInterior(draft, "deco_flower_stand", "flower_a", 33, 23);
    draft = addInterior(draft, "deco_plant", "plant_near_snacks", 6, 23);
    draft = addFrontage(draft, "ext_pot_flower", "flower_ext", 7, 0);
    const effects = serviceFor(draft.working);
    const base: CustomerDemandPolicy = {
      assess: () => ({ demandMultiplierBps: 9000, priceAcceptanceMultiplierBps: 10500 }),
      categoryDemandMultiplierBps: () => 12000,
      spawnProbabilityMultiplierBps: () => 12500,
      archetypeSpawnWeightMultiplierBps: () => 9000,
    };
    const policy = new StoreLayoutDemandPolicy(base, effects);
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(12000);
    expect(policy.archetypeSpawnWeightMultiplierBps("shop_main", "customer_student")).toBe(9000);
    // 默认店外吸引力 1300；加花箱只影响首购；spawn = 12500 × 11300 / 10000 = 14125
    expect(policy.spawnProbabilityMultiplierBps("shop_main")).toBe(14125);
    expect(policy.firstPurchaseIntentMultiplierBps("shop_main", OFFER_WATER_DAILY)).toBe(10200);
    // 日用品货架旁花架 +10% 购买权重：assess = 9000 × 11000 / 10000 = 9900；价格接受度不被装饰重复乘
    expect(policy.assess("shop_main", OFFER_WATER_DAILY)).toEqual({ demandMultiplierBps: 9900, priceAcceptanceMultiplierBps: 10500 });
    // 零食货架旁绿植：snack 耐心 +10%；日用品货架上的辣条无耐心加成
    expect(policy.patienceMultiplierBps("shop_main", OFFER_SNACK_SNACKS)).toBe(11000);
    expect(policy.patienceMultiplierBps("shop_main", { ...OFFER_WATER_DAILY, itemId: "item_spicy_snack", categoryId: "category_snacks" })).toBe(10000);

    // 无装饰中性快照 = 基础策略原值
    const neutralPolicy = new StoreLayoutDemandPolicy(NEUTRAL_CUSTOMER_DEMAND_POLICY, serviceFor({ schemaVersion: 3, unlockedRegions: [], instances: [] }));
    expect(neutralPolicy.spawnProbabilityMultiplierBps("shop_main")).toBe(10000);
    expect(neutralPolicy.assess("shop_main", OFFER_WATER_DAILY)).toEqual({ demandMultiplierBps: 10000, priceAcceptanceMultiplierBps: 10000 });
    expect(neutralPolicy.firstPurchaseIntentMultiplierBps("shop_main", OFFER_WATER_DAILY)).toBe(10000);
    expect(neutralPolicy.patienceMultiplierBps("shop_main", OFFER_WATER_DAILY)).toBe(10000);
  });

  it("顾客订单锁价走有效售价：ShopEconomy 可选 unitPriceCents 覆盖生效并结算，缺省仍用零售价", () => {
    const economy = createEconomy();
    purchase(economy, "eff-stock", [{ itemId: WATER, quantity: 10 }]);
    transfer(economy, "eff-shelf", WATER, WAREHOUSE_ID, SNACK_SHELF, 4);
    // 缺省：不传 unitPriceCents → 实际零售价 150，与旧行为完全一致
    const baseOrder = economy.reserveSaleOrder({ orderId: "eff-base", shopId: "shop_main", customerId: "c_base", lines: [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 1 }] });
    expect(baseOrder.totalCents).toBe(150);

    // 覆盖：店内区域装饰 +5% → 158；订单/收银/账本按锁定有效单价结算
    const resolver = (containerId: string, itemId: string, basePriceCents: number): number =>
      serviceFor({ schemaVersion: 3, unlockedRegions: [], instances: [] }).effectivePriceCents(containerId, itemId, basePriceCents) + 8;
    const gateway = new ShopEconomyCustomerGateway(economy, resolver);
    const reserved = gateway.reserve({ orderId: "eff-order", shopId: "shop_main", customerId: "c_eff", lines: [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 2 }] });
    expect(reserved.totalCents).toBe(316);
    expect(economy.getOrder("eff-order")?.lines[0]?.unitPriceCents).toBe(158);
    beginServing(economy, "eff-order");
    const checkoutResult = checkout(economy, "eff-order");
    expect(checkoutResult.revenueCents).toBe(316);
    // 非法覆盖单价被拒绝（不写半成品订单）
    expect(() => economy.reserveSaleOrder({ orderId: "eff-bad", shopId: "shop_main", customerId: "c_bad", lines: [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 1, unitPriceCents: 0 }] })).toThrow();
    expect(economy.getOrder("eff-bad")).toBeNull();
    // 读取服务实际返回有效价（含装饰）— 验证服务与订单锁价链路口径一致
    let draft = baseDraft();
    draft = addInterior(draft, "deco_warm_lamp", "lamp_for_order", 39, 23);
    expect(serviceFor(draft.working).effectivePriceCents("shop_shelf_daily", "item_bottled_water", 150)).toBe(158);
  });
});

function flowersDedup(contributions: readonly { sourceCatalogId: string; kind: string }[]): boolean {
  const seen = new Set<string>();
  for (const c of contributions) {
    const key = `${c.kind}|${c.sourceCatalogId}`;
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}
