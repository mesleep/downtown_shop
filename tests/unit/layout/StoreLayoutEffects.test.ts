import { describe, expect, it } from "vitest";
import { getBuiltinStoreLayoutDefinition } from "../../../assets/scripts/domain/layout/DefaultStoreLayout";
import {
  STORE_EXTERIOR_EFFECT_KINDS,
  STORE_INTERIOR_EFFECT_KINDS,
  StoreLayoutEffects,
  isStoreExteriorEffectKind,
  isStoreInteriorEffectKind,
  type StoreExteriorEffectResult,
  type StoreInteriorEffectResult,
  type StoreLayoutEffectContribution,
} from "../../../assets/scripts/domain/layout/StoreLayoutEffects";
import {
  STORE_DECORATION_EFFECT_KINDS,
  STORE_LAYOUT_SCHEMA_VERSION,
  type StoreDecorationEffect,
  type StoreLayoutDefinition,
  type StoreLayoutSnapshot,
  type StoreModuleCatalogEntry,
  type StoreModuleInstance,
  type StoreModuleRotation,
} from "../../../assets/scripts/domain/layout/StoreLayoutTypes";

/**
 * TASK-011D / TASK-012E — StoreLayoutEffects 纯解析器单测。
 *
 * 几何基准（默认资源，16px 网格 = 1 格）：
 * - 零食货架 shelf_snacks_main：x=144..352, y=416..480（13×4 格）。
 * - 日用品货架 shelf_daily_main：x=480..704, y=416..480（14×4 格）。
 * - 文具货架 shelf_stationery_main：x=752..912, y=416..480（10×4 格）。
 * - 默认室内装饰（1 格 = 16px；radiusCells=3 → 48px，radiusCells=4 → 64px）：
 *   deco_warm_lamp（1×1）local_price_multiplier 500/1500 targets ["drink"] radius 4；
 *   deco_flower_stand（2×2）local_purchase_weight 1000/2000 targets ["drink","snack"] radius 3；
 *   deco_drink_display（2×3）local_purchase_weight 1000/2000 targets ["drink"] radius 3；
 *   deco_plant（2×2）local_patience_bonus 1000/2000 targets ["snack","drink"] radius 3。
 * - 默认店外（全部实例）：footfall_weight 500（ext_sign_warm）+100（ext_bike）=600；
 *   shop_attraction 300（ext_lamp_lantern）+200（ext_bench）+100（ext_pot_plant）+100（ext_door_mat）=700
 *   → 合并原始 1300（< 1500 上限）。
 * - 店外 TUNING（2026-12-25 lead 调整：bench 200 / menu_board 400 / drink_barrel 400，使真实目录可达上限）：
 *   全量外景目录原始 attraction = 招牌 500×3 + 门灯 300×2 + 门垫 100 + 盆栽 100 + 长椅 200 + 菜单牌 400 + 自行车 100
 *   = 3000 → 封顶 1500；全量首购 = 花箱 200 + 饮料桶 400 = 600 → 封顶 500。
 */

const baseDefinition = getBuiltinStoreLayoutDefinition();
const defaultInteriorInstances = baseDefinition.defaultLayout.instances.filter((instance) => instance.area === "interior");
const defaultExteriorInstances = baseDefinition.defaultLayout.instances.filter((instance) => instance.area === "exterior");

const ZERO_INTERIOR: StoreInteriorEffectResult = {
  priceBonusBps: 0,
  purchaseWeightBonusBps: 0,
  patienceBonusBps: 0,
  contributions: [],
};
const ZERO_EXTERIOR: StoreExteriorEffectResult = {
  attractionBonusBps: 0,
  footfallWeightBonusBps: 0,
  shopAttractionBonusBps: 0,
  firstPurchaseIntentBonusBps: 0,
  contributions: [],
};

const SNACKS_DRINK = { containerId: "shop_shelf_snacks", itemTags: ["drink"] } as const;

function snapshot(instances: readonly StoreModuleInstance[]): StoreLayoutSnapshot {
  return { schemaVersion: STORE_LAYOUT_SCHEMA_VERSION, unlockedRegions: [], instances };
}

function defaultSnapshotWith(...extras: readonly StoreModuleInstance[]): StoreLayoutSnapshot {
  return snapshot([...baseDefinition.defaultLayout.instances, ...extras]);
}

function interiorSnapshotWith(...extras: readonly StoreModuleInstance[]): StoreLayoutSnapshot {
  return snapshot([...defaultInteriorInstances, ...extras]);
}

function interiorDeco(id: string, catalogId: string, gridX: number, gridY: number, rotation: StoreModuleRotation = 0): StoreModuleInstance {
  return { id, catalogId, kind: "decoration", area: "interior", spaceId: "shop_floor", slotId: null, gridX, gridY, rotation, level: 1 };
}

function frontageDeco(id: string, catalogId: string, gridX: number, gridY: number, rotation: StoreModuleRotation = 0): StoreModuleInstance {
  return { id, catalogId, kind: "decoration", area: "exterior", spaceId: "shop_frontage", slotId: null, gridX, gridY, rotation, level: 1 };
}

function facadeDeco(id: string, catalogId: string, slotId: string): StoreModuleInstance {
  const slot = baseDefinition.exterior.facadeSlots.find((candidate) => candidate.id === slotId);
  if (slot === undefined) throw new Error(`unknown facade slot: ${slotId}`);
  return { id, catalogId, kind: "decoration", area: "exterior", spaceId: "shop_facade", slotId: slot.id, gridX: slot.gridX, gridY: slot.gridY, rotation: 0, level: 1 };
}

interface CustomDecorationOptions {
  readonly cellsX?: number;
  readonly cellsY?: number;
  readonly tags?: readonly string[];
}

function customDecoration(
  id: string,
  area: "interior" | "exterior",
  effects: readonly StoreDecorationEffect[],
  options: CustomDecorationOptions = {},
): StoreModuleCatalogEntry {
  return {
    id,
    kind: "decoration",
    area,
    spaceId: area === "interior" ? "shop_floor" : "shop_frontage",
    slotIds: [],
    displayName: `测试装饰-${id}`,
    footprint: { cellsX: options.cellsX ?? 1, cellsY: options.cellsY ?? 1 },
    spriteAssetId: `test/${id}`,
    artKey: id,
    rotatable: true,
    productCategories: [],
    shelfContainerId: null, shelfCapacity: null, shelfSpecCostCents: null, shelfEnforceCategories: false,
    interactionPoint: null,
    tags: [...(options.tags ?? ["test"])],
    effects: [...effects],
  };
}

function effect(
  kind: StoreDecorationEffect["kind"],
  valueBps: number,
  capBps: number,
  targetTags: readonly string[] = ["drink"],
  radiusCells = 4,
): StoreDecorationEffect {
  return { kind, targetTags: [...targetTags], radiusCells, valueBps, capBps };
}

function definitionWithExtraModules(...extra: readonly StoreModuleCatalogEntry[]): StoreLayoutDefinition {
  return { ...baseDefinition, modules: [...baseDefinition.modules, ...extra] };
}

/** 默认目录里 16 个外景目录各放一份（10 facade + 6 frontage；facade 用各自首个合法槽位）。 */
function allExteriorCatalogInstances(): readonly StoreModuleInstance[] {
  const instances: StoreModuleInstance[] = [];
  const frontageModules = baseDefinition.modules.filter((entry) => entry.area === "exterior" && entry.spaceId === "shop_frontage");
  frontageModules.forEach((entry, index) => {
    instances.push(frontageDeco(`all_frontage_${entry.id}`, entry.id, 1 + index * 4, 0));
  });
  const facadeModules = baseDefinition.modules.filter((entry) => entry.area === "exterior" && entry.spaceId === "shop_facade");
  for (const entry of facadeModules) {
    const slotId = entry.slotIds[0]!;
    instances.push(facadeDeco(`all_facade_${entry.id}`, entry.id, slotId));
  }
  return instances;
}

describe("TASK-011D/012E kind 常量与类型守卫", () => {
  it("室内/店外 kind 列表恰好覆盖 STORE_DECORATION_EFFECT_KINDS，互不重叠，守卫函数可判定", () => {
    expect([...STORE_INTERIOR_EFFECT_KINDS, ...STORE_EXTERIOR_EFFECT_KINDS].sort()).toEqual([...STORE_DECORATION_EFFECT_KINDS].sort());
    expect(STORE_INTERIOR_EFFECT_KINDS).toEqual(["local_price_multiplier", "local_purchase_weight", "local_patience_bonus"]);
    expect(STORE_EXTERIOR_EFFECT_KINDS).toEqual(["shop_attraction", "footfall_weight", "first_purchase_intent"]);
    for (const kind of STORE_INTERIOR_EFFECT_KINDS) {
      expect(isStoreInteriorEffectKind(kind)).toBe(true);
      expect(isStoreExteriorEffectKind(kind)).toBe(false);
    }
    for (const kind of STORE_EXTERIOR_EFFECT_KINDS) {
      expect(isStoreExteriorEffectKind(kind)).toBe(true);
      expect(isStoreInteriorEffectKind(kind)).toBe(false);
    }
    expect(isStoreInteriorEffectKind("global_teleport")).toBe(false);
    expect(isStoreExteriorEffectKind("global_teleport")).toBe(false);
  });
});

describe("TASK-011D 室内局部增益：默认快照、范围、标签与容器筛选", () => {
  it("默认布局（无室内装饰）对任何 offer 都返回全 0 与空贡献；未知容器/缺货架/空商品标签安全返回全 0", () => {
    const resolver = new StoreLayoutEffects(baseDefinition);
    for (const [containerId, itemTags] of [
      ["shop_shelf_snacks", ["drink"]],
      ["shop_shelf_daily", ["drink", "food"]],
      ["shop_shelf_stationery", ["stationery"]],
      ["shop_shelf_unknown", ["drink"]],
    ] as const) {
      expect(resolver.resolveInteriorForOffer(baseDefinition.defaultLayout, { containerId, itemTags })).toEqual(ZERO_INTERIOR);
    }
    const withDeco = defaultSnapshotWith(interiorDeco("deco_lamp", "deco_warm_lamp", 12, 24));
    // 商品标签为空 / 未命中 → 0。
    expect(resolver.resolveInteriorForOffer(withDeco, { containerId: "shop_shelf_snacks", itemTags: [] })).toEqual(ZERO_INTERIOR);
    expect(resolver.resolveInteriorForOffer(withDeco, { containerId: "shop_shelf_snacks", itemTags: ["stationery"] })).toEqual(ZERO_INTERIOR);
    // 未知容器 / 快照里缺少该 containerId 的货架实例 → 0（即使装饰摆在原货架位置）。
    expect(resolver.resolveInteriorForOffer(withDeco, { containerId: "shop_shelf_unknown", itemTags: ["drink"] })).toEqual(ZERO_INTERIOR);
    expect(resolver.resolveInteriorForOffer(withDeco, { containerId: "shelf_snacks_main", itemTags: ["drink"] })).toEqual(ZERO_INTERIOR);
    const withoutSnacks = snapshot([...defaultInteriorInstances.filter((instance) => instance.id !== "shelf_snacks_main"), interiorDeco("deco_lamp", "deco_warm_lamp", 12, 24)]);
    expect(resolver.resolveInteriorForOffer(withoutSnacks, { containerId: "shop_shelf_snacks", itemTags: ["drink"] })).toEqual(ZERO_INTERIOR);
  });

  it("室内暖灯：仅当同容器货架 footprint 在 radiusCells 内且 itemTags 命中 drink 时给 500 bps 价格加值", () => {
    const resolver = new StoreLayoutEffects(baseDefinition);
    // 暖灯 (12,24) → x192..208, y384..400；零食货架 x144..352,y416..480 → dy=16px ≤ 64px（radius 4*16）。
    const near = defaultSnapshotWith(interiorDeco("deco_lamp_near", "deco_warm_lamp", 12, 24));
    const result = resolver.resolveInteriorForOffer(near, SNACKS_DRINK);
    expect(result).toEqual({
      priceBonusBps: 500,
      purchaseWeightBonusBps: 0,
      patienceBonusBps: 0,
      contributions: [
        {
          kind: "local_price_multiplier",
          sourceInstanceId: "deco_lamp_near",
          sourceCatalogId: "deco_warm_lamp",
          sourceDisplayName: "暖灯",
          targetTags: ["drink"],
          valueBps: 500,
          capBps: 1500,
          radiusCells: 4,
          capped: false,
        },
      ],
    });
    // 货架/容器不符：同一暖灯对日用品、文具货架不在半径内 → 0。
    expect(resolver.resolveInteriorForOffer(near, { containerId: "shop_shelf_daily", itemTags: ["drink"] })).toEqual(ZERO_INTERIOR);
    expect(resolver.resolveInteriorForOffer(near, { containerId: "shop_shelf_stationery", itemTags: ["drink"] })).toEqual(ZERO_INTERIOR);
    // 标签不符：只作用于 drink；只带 snack 不命中，同时带 drink 才命中。
    expect(resolver.resolveInteriorForOffer(near, { containerId: "shop_shelf_snacks", itemTags: ["snack"] })).toEqual(ZERO_INTERIOR);
    expect(resolver.resolveInteriorForOffer(near, { containerId: "shop_shelf_snacks", itemTags: ["snack", "drink"] }).priceBonusBps).toBe(500);
  });

  it("半径闭区间（warm lamp 4 格=64px）：gap 16/64px 命中、80px 不命中；dx=64+dy=16 的欧氏 65.97px 不命中（非切比雪夫）", () => {
    const resolver = new StoreLayoutEffects(baseDefinition);
    const priceAt = (gridX: number, gridY: number, id: string): number =>
      resolver.resolveInteriorForOffer(defaultSnapshotWith(interiorDeco(id, "deco_warm_lamp", gridX, gridY)), SNACKS_DRINK).priceBonusBps;
    // 零食货架 rect x144..352, y416..480；暖灯 1×1。
    // (12,24) x192..208,y384..400 → dy=16 → 命中。
    expect(priceAt(12, 24, "gap16")).toBe(500);
    // (12,21) y336..352 → dy=64 → 恰好等于半径 → 命中（闭区间）。
    expect(priceAt(12, 21, "gap64")).toBe(500);
    // (12,20) y320..336 → dy=80 → 不命中。
    expect(priceAt(12, 20, "gap80")).toBe(0);
    // 左侧：(5,25) x80..96,y400..416 → dx=48, dy=0 → 48px 命中；(4,25) → dx=64 → 恰好边界命中；(3,25) → dx=80 → 不命中。
    expect(priceAt(5, 25, "dx48")).toBe(500);
    expect(priceAt(4, 25, "dx64")).toBe(500);
    expect(priceAt(3, 25, "dx80")).toBe(0);
    // 非切比雪夫：dx=64, dy=16 → √(64²+16²)=√4352≈65.97 > 64 → 不命中（max(dx,dy)=64 的切比雪夫近似会误判）。
    expect(priceAt(4, 24, "chebyshev_trap")).toBe(0);
  });

  it("自定义 radiusCells=3（48px）：边到边 gap 恰 48px 命中、64px 不命中；对角 48+64=80px 恰等于 radiusCells 5 命中", () => {
    const resolver = new StoreLayoutEffects(
      definitionWithExtraModules(
        customDecoration("test_radius3", "interior", [effect("local_price_multiplier", 111, 1500, ["drink"], 3)]),
        customDecoration("test_diag5", "interior", [effect("local_price_multiplier", 222, 1500, ["drink"], 5)]),
      ),
    );
    const offer = (id: string, catalogId: string, gridX: number, gridY: number) =>
      resolver.resolveInteriorForOffer(defaultSnapshotWith(interiorDeco(id, catalogId, gridX, gridY)), SNACKS_DRINK);
    // 1×1 at (5,25) → x80..96,y400..416；零食货架 x144..352,y416..480 → dx=48, dy=0 → 48px == 3*16 → 命中。
    expect(offer("r3_exact", "test_radius3", 5, 25).priceBonusBps).toBe(111);
    // (4,25) → dx=64 > 48 → 不命中。
    expect(offer("r3_out", "test_radius3", 4, 25)).toEqual(ZERO_INTERIOR);
    // 对角：(5,21) → x80..96,y336..352 → dx=48, dy=64 → √(2304+4096)=80 == 5*16 → 命中。
    const exactDiagonal = offer("diag5_exact", "test_diag5", 5, 21);
    expect(exactDiagonal.priceBonusBps).toBe(222);
    expect(exactDiagonal.contributions).toHaveLength(1);
    // (4,21) → dx=64, dy=64 → √8192≈90.51 > 80 → 不命中。
    expect(offer("diag5_out", "test_diag5", 4, 21)).toEqual(ZERO_INTERIOR);
  });

  it("矩形来自 getStoreModuleRect：旋转后的货架（4×13 格）与旋转后的装饰（1×4 格）都按旋转后 footprint 算距离", () => {
    const resolver = new StoreLayoutEffects(baseDefinition);
    // 零食货架 (13×4) rotation=90 → 4×13 格 = 64×208；gridX=9, gridY=20 → x144..208, y320..528。
    const rotatedShelf: StoreModuleInstance = {
      ...defaultInteriorInstances.find((instance) => instance.id === "shelf_snacks_main")!,
      rotation: 90,
      gridX: 9,
      gridY: 20,
    };
    const rotatedShelfSnapshot = snapshot([
      ...defaultInteriorInstances.filter((instance) => instance.id !== "shelf_snacks_main"),
      rotatedShelf,
      interiorDeco("lamp_by_rotated_shelf", "deco_warm_lamp", 14, 31), // x224..240,y496..512 → dx=16,dy=0 → 16px ≤ 64 命中
    ]);
    expect(resolver.resolveInteriorForOffer(rotatedShelfSnapshot, SNACKS_DRINK).priceBonusBps).toBe(500);
    // 若忽略旋转（货架仍 208×64 即 y320..384），同一暖灯 dy=496-384=112 → 会不命中；这里用未旋转货架 + 等价暖灯位置验证位置本身。
    const unrotatedSnapshot = defaultSnapshotWith(interiorDeco("lamp_by_default_shelf", "deco_warm_lamp", 14, 24));
    const unrotated = resolver.resolveInteriorForOffer(unrotatedSnapshot, SNACKS_DRINK);
    expect(unrotated.priceBonusBps).toBe(500);
    expect(unrotated.contributions[0]!.sourceInstanceId).toBe("lamp_by_default_shelf");

    // 旋转装饰：自定义 4×1 效果 radius=3（48px），rotation=90 → 1×4 格；gridX=7,gridY=20 → x112..128, y320..384。
    // 零食货架 x144..352,y416..480 → dx=16, dy=32 → √(256+1024)≈35.78 ≤ 48 → 命中；未旋转 4×1 为 y320..336 → dy=80 → 不命中。
    const customResolver = new StoreLayoutEffects(
      definitionWithExtraModules(customDecoration("test_rot4x1", "interior", [effect("local_price_multiplier", 250, 1500, ["drink"], 3)], { cellsX: 4, cellsY: 1 })),
    );
    const rotatedDeco = customResolver.resolveInteriorForOffer(defaultSnapshotWith(interiorDeco("deco_rotated", "test_rot4x1", 7, 20, 90)), SNACKS_DRINK);
    expect(rotatedDeco.priceBonusBps).toBe(250);
    const notRotated = customResolver.resolveInteriorForOffer(defaultSnapshotWith(interiorDeco("deco_unrotated", "test_rot4x1", 7, 20, 0)), SNACKS_DRINK);
    expect(notRotated.priceBonusBps).toBe(0);
  });

  it("同一 containerId 的多个货架实例：任一在半径内即命中（第二组零食货架旁的暖灯生效；移除后不生效）", () => {
    const resolver = new StoreLayoutEffects(baseDefinition);
    // 第二组零食货架 gridX=35, gridY=35 → x560..768, y560..624（同为 shelf_snacks → containerId shop_shelf_snacks）。
    const secondShelf: StoreModuleInstance = {
      id: "shelf_snacks_second",
      catalogId: "shelf_snacks",
      kind: "shelf",
      area: "interior",
      spaceId: "shop_floor",
      slotId: null,
      gridX: 35,
      gridY: 35,
      rotation: 0,
      level: 1,
    };
    const lamp = interiorDeco("lamp_by_second", "deco_warm_lamp", 38, 33); // x608..624,y528..544 → 距第二组货架 dy=16 → 命中
    const withSecond = snapshot([...defaultInteriorInstances, secondShelf, lamp]);
    expect(resolver.resolveInteriorForOffer(withSecond, SNACKS_DRINK).priceBonusBps).toBe(500);
    const withoutSecond = snapshot([...defaultInteriorInstances, lamp]);
    // 该暖灯距默认零食货架 dx=256、距日用品货架 dy=48 但容器不符 → 仅剩第二组货架时才对零食 offer 生效。
    expect(resolver.resolveInteriorForOffer(withoutSecond, SNACKS_DRINK)).toEqual(ZERO_INTERIOR);
  });

  it("默认室内装饰组合：不同 catalogId 相加、按目标标签与容器过滤；权重原始 2000 == 上限不算裁剪", () => {
    const resolver = new StoreLayoutEffects(baseDefinition);
    const allNearSnacks = defaultSnapshotWith(
      interiorDeco("deco_flower", "deco_flower_stand", 7, 24), // x112..144,y384..416 贴零食货架角 → 0px
      interiorDeco("deco_drink", "deco_drink_display", 10, 23), // x160..192,y368..416 贴零食货架底 → 0px
      interiorDeco("deco_plant_near", "deco_plant", 14, 24), // x224..256,y384..416 贴底 → 0px
      interiorDeco("deco_lamp_near", "deco_warm_lamp", 18, 24), // x288..304,y384..400 → dy=16 ≤ 64
    );
    const drink = resolver.resolveInteriorForOffer(allNearSnacks, SNACKS_DRINK);
    expect(drink.priceBonusBps).toBe(500);
    expect(drink.purchaseWeightBonusBps).toBe(2000);
    expect(drink.patienceBonusBps).toBe(1000);
    expect(drink.contributions.map((c) => [c.kind, c.sourceCatalogId, c.sourceInstanceId, c.valueBps, c.capped])).toEqual([
      ["local_price_multiplier", "deco_warm_lamp", "deco_lamp_near", 500, false],
      ["local_purchase_weight", "deco_drink_display", "deco_drink", 1000, false],
      ["local_purchase_weight", "deco_flower_stand", "deco_flower", 1000, false],
      ["local_patience_bonus", "deco_plant", "deco_plant_near", 1000, false],
    ]);
    // snack：价格（仅 drink）不命中；权重仅 flower_stand（drink+snack）；耐心 plant（snack+drink）。
    const snack = resolver.resolveInteriorForOffer(allNearSnacks, { containerId: "shop_shelf_snacks", itemTags: ["snack"] });
    expect(snack.priceBonusBps).toBe(0);
    expect(snack.purchaseWeightBonusBps).toBe(1000);
    expect(snack.patienceBonusBps).toBe(1000);
    expect(snack.contributions.map((c) => [c.kind, c.sourceCatalogId])).toEqual([
      ["local_purchase_weight", "deco_flower_stand"],
      ["local_patience_bonus", "deco_plant"],
    ]);
    // 无标签交集 / 其它容器（装饰离日用品、文具货架太远）→ 全 0。
    expect(resolver.resolveInteriorForOffer(allNearSnacks, { containerId: "shop_shelf_snacks", itemTags: ["stationery"] })).toEqual(ZERO_INTERIOR);
    expect(resolver.resolveInteriorForOffer(allNearSnacks, { containerId: "shop_shelf_snacks", itemTags: ["food"] })).toEqual(ZERO_INTERIOR);
    expect(resolver.resolveInteriorForOffer(allNearSnacks, { containerId: "shop_shelf_daily", itemTags: ["drink"] })).toEqual(ZERO_INTERIOR);
    expect(resolver.resolveInteriorForOffer(allNearSnacks, { containerId: "shop_shelf_stationery", itemTags: ["drink"] })).toEqual(ZERO_INTERIOR);
  });

  it("同 catalogId 多实例：取最大值但只计一次（不相加）；并列时取实例 id 码元升序，与快照顺序无关", () => {
    const resolver = new StoreLayoutEffects(baseDefinition);
    // 两盏暖灯均在零食货架半径内：(8,25) x128..144,y400..416 贴角；(20,25) x320..336,y400..416 贴底。
    const forward = defaultSnapshotWith(
      interiorDeco("deco_lamp_b", "deco_warm_lamp", 20, 25),
      interiorDeco("deco_lamp_a", "deco_warm_lamp", 8, 25),
    );
    const result = resolver.resolveInteriorForOffer(forward, SNACKS_DRINK);
    expect(result.priceBonusBps).toBe(500);
    expect(result.contributions).toHaveLength(1);
    expect(result.contributions[0]).toMatchObject({
      sourceInstanceId: "deco_lamp_a",
      sourceCatalogId: "deco_warm_lamp",
      valueBps: 500,
      capped: false,
    });
    // 反序输入 → 结果完全一致。
    const reversed = snapshot([...forward.instances].reverse());
    expect(resolver.resolveInteriorForOffer(reversed, SNACKS_DRINK)).toEqual(result);
    // 仅一盏在范围内（另一盏放远处）→ 仍 500，不会因远处实例变成 1000。
    const oneNear = defaultSnapshotWith(
      interiorDeco("deco_lamp_a", "deco_warm_lamp", 8, 25),
      interiorDeco("deco_lamp_far", "deco_warm_lamp", 40, 4),
    );
    const oneNearResult = resolver.resolveInteriorForOffer(oneNear, SNACKS_DRINK);
    expect(oneNearResult.priceBonusBps).toBe(500);
    expect(oneNearResult.contributions[0]!.sourceInstanceId).toBe("deco_lamp_a");
  });

  it("同一 catalogId 的同 kind 多条效果：对同一 offer 只取命中的最大 valueBps 一条（仍只计一次）", () => {
    const resolver = new StoreLayoutEffects(
      definitionWithExtraModules(
        customDecoration("test_multi_effect", "interior", [
          effect("local_price_multiplier", 300, 1500, ["drink"], 4),
          effect("local_price_multiplier", 600, 1500, ["drink", "snack"], 4),
          effect("local_price_multiplier", 900, 1500, ["food"], 4),
        ]),
      ),
    );
    const snap = defaultSnapshotWith(
      interiorDeco("multi_a", "test_multi_effect", 12, 24),
      interiorDeco("multi_b", "test_multi_effect", 13, 24),
    );
    const priceFor = (itemTags: readonly string[]) => resolver.resolveInteriorForOffer(snap, { containerId: "shop_shelf_snacks", itemTags });
    // drink：300 与 600 都命中 → 取 600（不是 900，900 只针对 food），仅一条，实例 id 并列取 multi_a。
    const drink = priceFor(["drink"]);
    expect(drink.priceBonusBps).toBe(600);
    expect(drink.contributions).toEqual([
      {
        kind: "local_price_multiplier",
        sourceInstanceId: "multi_a",
        sourceCatalogId: "test_multi_effect",
        sourceDisplayName: "测试装饰-test_multi_effect",
        targetTags: ["drink", "snack"],
        valueBps: 600,
        capBps: 1500,
        radiusCells: 4,
        capped: false,
      },
    ]);
    expect(priceFor(["snack"]).priceBonusBps).toBe(600);
    expect(priceFor(["food"]).priceBonusBps).toBe(900);
    const drinkAndFood = priceFor(["drink", "food"]);
    expect(drinkAndFood.priceBonusBps).toBe(900);
    expect(drinkAndFood.contributions).toHaveLength(1);
    expect(drinkAndFood.contributions[0]!.sourceInstanceId).toBe("multi_a");
  });
});

describe("TASK-011D 室内局部增益：封顶规则（目录最小值）", () => {
  it("价格封顶 1500：三个不同 catalogId 合计 1700 → priceBonusBps=1500；贡献保留原始值并标 capped=true；600+600 不裁剪", () => {
    const resolver = new StoreLayoutEffects(
      definitionWithExtraModules(
        customDecoration("test_price_a", "interior", [effect("local_price_multiplier", 600, 1500, ["drink"], 4)]),
        customDecoration("test_price_b", "interior", [effect("local_price_multiplier", 600, 1500, ["drink"], 4)]),
        customDecoration("test_price_c", "interior", [effect("local_price_multiplier", 500, 1500, ["drink"], 4)]),
      ),
    );
    const snap = defaultSnapshotWith(
      interiorDeco("price_a", "test_price_a", 10, 24),
      interiorDeco("price_b", "test_price_b", 11, 24),
      interiorDeco("price_c", "test_price_c", 12, 24),
    );
    const result = resolver.resolveInteriorForOffer(snap, SNACKS_DRINK);
    expect(result.priceBonusBps).toBe(1500);
    expect(result.purchaseWeightBonusBps).toBe(0);
    expect(result.patienceBonusBps).toBe(0);
    expect(result.contributions.map((c) => [c.sourceCatalogId, c.valueBps, c.capBps, c.capped])).toEqual([
      ["test_price_a", 600, 1500, true],
      ["test_price_b", 600, 1500, true],
      ["test_price_c", 500, 1500, true],
    ]);
    expect(result.contributions.reduce((sum, c) => sum + c.valueBps, 0)).toBe(1700);
    // 只摆两个（600+600=1200 < 1500）→ 不裁剪，capped=false。
    const twoOnly = defaultSnapshotWith(
      interiorDeco("price_a", "test_price_a", 10, 24),
      interiorDeco("price_b", "test_price_b", 11, 24),
    );
    const two = resolver.resolveInteriorForOffer(twoOnly, SNACKS_DRINK);
    expect(two.priceBonusBps).toBe(1200);
    expect(two.contributions.map((c) => c.capped)).toEqual([false, false]);
  });

  it("购买权重封顶 2000：默认两目录 1000+1000 恰好打满不裁剪；再加第三目录 3000 → 2000 且全部 capped", () => {
    const resolver = new StoreLayoutEffects(
      definitionWithExtraModules(
        customDecoration("test_weight_extra", "interior", [effect("local_purchase_weight", 1000, 2500, ["drink"], 4)]),
      ),
    );
    const two = defaultSnapshotWith(
      interiorDeco("weight_flower", "deco_flower_stand", 7, 24),
      interiorDeco("weight_drink", "deco_drink_display", 10, 23),
    );
    const atCap = resolver.resolveInteriorForOffer(two, SNACKS_DRINK);
    expect(atCap.purchaseWeightBonusBps).toBe(2000);
    expect(atCap.contributions.map((c) => [c.sourceCatalogId, c.valueBps, c.capped])).toEqual([
      ["deco_drink_display", 1000, false],
      ["deco_flower_stand", 1000, false],
    ]);
    const three = defaultSnapshotWith(
      interiorDeco("weight_flower", "deco_flower_stand", 7, 24),
      interiorDeco("weight_drink", "deco_drink_display", 10, 23),
      interiorDeco("weight_extra", "test_weight_extra", 12, 24),
    );
    const over = resolver.resolveInteriorForOffer(three, SNACKS_DRINK);
    expect(over.purchaseWeightBonusBps).toBe(2000);
    expect(over.contributions.map((c) => [c.sourceCatalogId, c.valueBps, c.capBps, c.capped])).toEqual([
      ["deco_drink_display", 1000, 2000, true],
      ["deco_flower_stand", 1000, 2000, true],
      ["test_weight_extra", 1000, 2500, true],
    ]);
    expect(over.contributions.reduce((sum, c) => sum + c.valueBps, 0)).toBe(3000);
  });

  it("耐心封顶 2000：默认绿植 1000 + 自定义 1500（cap 2500）→ 原始 2500 裁到 2000", () => {
    const resolver = new StoreLayoutEffects(
      definitionWithExtraModules(customDecoration("test_patience_big", "interior", [effect("local_patience_bonus", 1500, 2500, ["snack"], 4)])),
    );
    const snap = defaultSnapshotWith(
      interiorDeco("plant", "deco_plant", 14, 24),
      interiorDeco("patience_big", "test_patience_big", 12, 24),
    );
    const result = resolver.resolveInteriorForOffer(snap, { containerId: "shop_shelf_snacks", itemTags: ["snack"] });
    expect(result.patienceBonusBps).toBe(2000);
    expect(result.priceBonusBps).toBe(0);
    expect(result.purchaseWeightBonusBps).toBe(0);
    expect(result.contributions.map((c) => [c.sourceCatalogId, c.valueBps, c.capBps, c.capped])).toEqual([
      ["deco_plant", 1000, 2000, true],
      ["test_patience_big", 1500, 2500, true],
    ]);
    expect(result.contributions.reduce((sum, c) => sum + c.valueBps, 0)).toBe(2500);
  });

  it("室内 kind 上限 = 目录中该 kind 所有室内装饰 capBps 的最小值：未被摆放的严格上限目录也参与（900 拉低 1500）", () => {
    const resolver = new StoreLayoutEffects(
      definitionWithExtraModules(
        // 未被摆放的严格上限目录：cap 900 < 默认价格 1500。
        customDecoration("test_price_strict", "interior", [effect("local_price_multiplier", 100, 900, ["drink"], 4)]),
        customDecoration("test_price_a", "interior", [effect("local_price_multiplier", 600, 1500, ["drink"], 4)]),
        customDecoration("test_price_b", "interior", [effect("local_price_multiplier", 600, 1500, ["drink"], 4)]),
      ),
    );
    // 只摆两个 600 目录（原始 1200）。若上限只看贡献者应是 min(1500,1500)=1500 → 1200；按目录最小值应为 900。
    const snap = defaultSnapshotWith(
      interiorDeco("price_a", "test_price_a", 10, 24),
      interiorDeco("price_b", "test_price_b", 11, 24),
    );
    const result = resolver.resolveInteriorForOffer(snap, SNACKS_DRINK);
    expect(result.priceBonusBps).toBe(900);
    expect(result.contributions.map((c) => [c.sourceCatalogId, c.valueBps, c.capBps, c.capped])).toEqual([
      ["test_price_a", 600, 1500, true],
      ["test_price_b", 600, 1500, true],
    ]);
    // 对照：没有严格目录时同样的 600+600=1200 不被裁剪。
    const looseResolver = new StoreLayoutEffects(
      definitionWithExtraModules(
        customDecoration("test_price_a", "interior", [effect("local_price_multiplier", 600, 1500, ["drink"], 4)]),
        customDecoration("test_price_b", "interior", [effect("local_price_multiplier", 600, 1500, ["drink"], 4)]),
      ),
    );
    expect(looseResolver.resolveInteriorForOffer(snap, SNACKS_DRINK).priceBonusBps).toBe(1200);
  });
});

describe("TASK-012E 店外吸引力：默认布局与默认目录全量", () => {
  it("默认布局（3 前坪 + 6 facade 实例）：footfall 600 + shop_attraction 700 → attractionBonusBps=1300（未触顶），firstPurchase=0", () => {
    const resolver = new StoreLayoutEffects(baseDefinition);
    const result = resolver.resolveExterior(baseDefinition.defaultLayout);
    expect(result).toEqual({
      attractionBonusBps: 1300,
      footfallWeightBonusBps: 600,
      shopAttractionBonusBps: 700,
      firstPurchaseIntentBonusBps: 0,
      contributions: [
        { kind: "shop_attraction", sourceInstanceId: "ext_default_bench", sourceCatalogId: "ext_bench", sourceDisplayName: "木长椅", targetTags: ["customer"], valueBps: 200, capBps: 1500, radiusCells: 8, capped: false },
        { kind: "shop_attraction", sourceInstanceId: "facade_door_mat", sourceCatalogId: "ext_door_mat", sourceDisplayName: "欢迎门垫", targetTags: ["customer"], valueBps: 100, capBps: 1500, radiusCells: 8, capped: false },
        { kind: "shop_attraction", sourceInstanceId: "facade_doorlamp", sourceCatalogId: "ext_lamp_lantern", sourceDisplayName: "灯笼门灯", targetTags: ["shop"], valueBps: 300, capBps: 1500, radiusCells: 8, capped: false },
        { kind: "shop_attraction", sourceInstanceId: "ext_default_plant", sourceCatalogId: "ext_pot_plant", sourceDisplayName: "盆栽绿植", targetTags: ["customer"], valueBps: 100, capBps: 1500, radiusCells: 8, capped: false },
        { kind: "footfall_weight", sourceInstanceId: "ext_default_bike", sourceCatalogId: "ext_bike", sourceDisplayName: "自行车", targetTags: ["shop"], valueBps: 100, capBps: 1500, radiusCells: 8, capped: false },
        { kind: "footfall_weight", sourceInstanceId: "facade_signboard", sourceCatalogId: "ext_sign_warm", sourceDisplayName: "暖色木招牌", targetTags: ["shop"], valueBps: 500, capBps: 1500, radiusCells: 8, capped: false },
      ],
    });
    // 默认 facade 中纯外观的 awning / windows 不产生贡献；前坪 bench/bike/plant 有贡献。
    expect(result.contributions.map((c) => c.sourceInstanceId)).not.toContain("facade_awning");
    expect(result.contributions.map((c) => c.sourceInstanceId)).not.toContain("facade_window_left");
    expect(result.contributions.map((c) => c.sourceInstanceId)).not.toContain("facade_window_right");
  });

  it("默认目录全量（10 facade + 6 frontage 各一份）：原始 footfall 1600 + shop 1400 = 3000 → 吸引力封顶 1500；首购 600 → 封顶 500", () => {
    const resolver = new StoreLayoutEffects(baseDefinition);
    const snap = snapshot(allExteriorCatalogInstances());
    expect(snap.instances.filter((instance) => instance.spaceId === "shop_facade")).toHaveLength(10);
    expect(snap.instances.filter((instance) => instance.spaceId === "shop_frontage")).toHaveLength(6);
    const result = resolver.resolveExterior(snap);
    expect(result.attractionBonusBps).toBe(1500);
    expect(result.footfallWeightBonusBps).toBe(1600);
    expect(result.shopAttractionBonusBps).toBe(1400);
    expect(result.firstPurchaseIntentBonusBps).toBe(500);
    expect(result.contributions).toHaveLength(12);
    // 吸引力两类原始合计 3000 > 1500 → 所有 attraction 贡献 capped=true；首购 600 > 500 → capped=true。
    expect(result.contributions.filter((c) => c.kind === "shop_attraction").map((c) => [c.sourceCatalogId, c.valueBps, c.capBps, c.capped])).toEqual([
      ["ext_bench", 200, 1500, true],
      ["ext_door_mat", 100, 1500, true],
      ["ext_lamp_lantern", 300, 1500, true],
      ["ext_lamp_sconce", 300, 1500, true],
      ["ext_menu_board", 400, 1500, true],
      ["ext_pot_plant", 100, 1500, true],
    ]);
    expect(result.contributions.filter((c) => c.kind === "footfall_weight").map((c) => [c.sourceCatalogId, c.valueBps, c.capBps, c.capped])).toEqual([
      ["ext_bike", 100, 1500, true],
      ["ext_sign_cloth", 500, 1500, true],
      ["ext_sign_lightbox", 500, 1500, true],
      ["ext_sign_warm", 500, 1500, true],
    ]);
    expect(result.contributions.filter((c) => c.kind === "first_purchase_intent").map((c) => [c.sourceCatalogId, c.valueBps, c.capBps, c.capped])).toEqual([
      ["ext_drink_barrel", 400, 500, true],
      ["ext_pot_flower", 200, 500, true],
    ]);
    // 贡献原始值合计 = 3000（attraction） + 600（首购）；每条均保留实际来源实例与 catalog 元数据。
    expect(
      result.contributions
        .filter((c) => c.kind === "shop_attraction" || c.kind === "footfall_weight")
        .reduce((sum, c) => sum + c.valueBps, 0),
    ).toBe(3000);
    expect(
      result.contributions
        .filter((c) => c.kind === "first_purchase_intent")
        .reduce((sum, c) => sum + c.valueBps, 0),
    ).toBe(600);
    for (const contribution of result.contributions) {
      expect(contribution.sourceInstanceId).toBe(`all_${contribution.kind === "first_purchase_intent" || baseDefinition.modules.find((entry) => entry.id === contribution.sourceCatalogId)!.spaceId === "shop_frontage" ? "frontage" : "facade"}_${contribution.sourceCatalogId}`);
      const entry = baseDefinition.modules.find((candidate) => candidate.id === contribution.sourceCatalogId)!;
      expect(contribution.sourceDisplayName).toBe(entry.displayName);
      const sourceEffect = entry.effects.find((candidate) => candidate.kind === contribution.kind)!;
      expect(contribution).toMatchObject({
        targetTags: sourceEffect.targetTags,
        radiusCells: sourceEffect.radiusCells,
        valueBps: sourceEffect.valueBps,
        capBps: sourceEffect.capBps,
      });
    }
    // 默认布局里没有首购意愿实例 → 0；一旦摆上花箱 200 + 饮料桶 400 → 原始 600 封顶 500。
    expect(resolver.resolveExterior(baseDefinition.defaultLayout).firstPurchaseIntentBonusBps).toBe(0);
    expect(resolver.resolveExterior(snapshot([facadeDeco("flower_inst", "ext_pot_flower", "door_mat"), frontageDeco("barrel_inst", "ext_drink_barrel", 1, 0)]))).toMatchObject({
      firstPurchaseIntentBonusBps: 500,
      attractionBonusBps: 0,
    });
    // 纯室内默认实例 → 全 0；默认店外实例里没有 awning/window 的贡献。
    expect(resolver.resolveExterior(snapshot(defaultInteriorInstances))).toEqual(ZERO_EXTERIOR);
    expect(defaultExteriorInstances).toHaveLength(9);
  });
});

describe("TASK-012E 店外吸引力：叠加、去重与封顶", () => {
  it("不同 catalogId 相加：三块招牌 500×3=1500 恰好等于上限不裁剪；再加门灯 300 → 原始 1800 裁到 1500 且全部 capped", () => {
    const resolver = new StoreLayoutEffects(baseDefinition);
    const signs = snapshot([
      facadeDeco("sign_warm", "ext_sign_warm", "signboard"),
      frontageDeco("sign_lightbox", "ext_sign_lightbox", 1, 0),
      frontageDeco("sign_cloth", "ext_sign_cloth", 2, 0),
    ]);
    const exactly = resolver.resolveExterior(signs);
    expect(exactly).toMatchObject({
      attractionBonusBps: 1500,
      footfallWeightBonusBps: 1500,
      shopAttractionBonusBps: 0,
      firstPurchaseIntentBonusBps: 0,
    });
    expect(exactly.contributions.map((c) => [c.sourceCatalogId, c.valueBps, c.capped])).toEqual([
      ["ext_sign_cloth", 500, false],
      ["ext_sign_lightbox", 500, false],
      ["ext_sign_warm", 500, false],
    ]);
    const over = resolver.resolveExterior(snapshot([...signs.instances, facadeDeco("lamp_lantern", "ext_lamp_lantern", "doorlamp")]));
    expect(over.attractionBonusBps).toBe(1500);
    expect(over.footfallWeightBonusBps).toBe(1500);
    expect(over.shopAttractionBonusBps).toBe(300);
    expect(over.contributions).toHaveLength(4);
    expect(over.contributions.every((c) => c.capped)).toBe(true);
  });

  it("同 catalogId 重复摆放只计一次：两盏灯笼门灯 + 两块暖招牌（任意槽位/前坪重复）→ 300+500=800，不相加", () => {
    const resolver = new StoreLayoutEffects(baseDefinition);
    const snap = snapshot([
      facadeDeco("lamp_z", "ext_lamp_lantern", "doorlamp"),
      facadeDeco("lamp_a", "ext_lamp_lantern", "doorlamp"),
      facadeDeco("sign_z", "ext_sign_warm", "signboard"),
      facadeDeco("sign_a", "ext_sign_warm", "signboard"),
      facadeDeco("win_left", "ext_window_goods", "window_left"),
      facadeDeco("win_right", "ext_window_goods", "window_right"),
    ]);
    const result = resolver.resolveExterior(snap);
    expect(result.attractionBonusBps).toBe(800);
    expect(result.footfallWeightBonusBps).toBe(500);
    expect(result.shopAttractionBonusBps).toBe(300);
    expect(result.firstPurchaseIntentBonusBps).toBe(0);
    expect(result.contributions).toHaveLength(2);
    // 并列时取实例 id 码元升序（"lamp_a" < "lamp_z"；"sign_a" < "sign_z"），与快照顺序无关；纯外观橱窗不产生贡献。
    expect(result.contributions.map((c) => [c.kind, c.sourceCatalogId, c.sourceInstanceId, c.valueBps])).toEqual([
      ["shop_attraction", "ext_lamp_lantern", "lamp_a", 300],
      ["footfall_weight", "ext_sign_warm", "sign_a", 500],
    ]);
    expect(resolver.resolveExterior(snapshot([...snap.instances].reverse()))).toEqual(result);
  });

  it("吸引力上限取参与贡献效果的最小 capBps：默认 1500，低 cap 自定义目录（1000）参与后拉低；原始 900 不裁、1400 裁到 1000", () => {
    const resolver = new StoreLayoutEffects(
      definitionWithExtraModules(customDecoration("ext_test_poster", "exterior", [effect("footfall_weight", 400, 1000, ["shop"], 8)])),
    );
    const onlySign = resolver.resolveExterior(snapshot([facadeDeco("sign_warm", "ext_sign_warm", "signboard")]));
    expect(onlySign.attractionBonusBps).toBe(500);
    const withPoster = resolver.resolveExterior(
      snapshot([facadeDeco("sign_warm", "ext_sign_warm", "signboard"), frontageDeco("poster", "ext_test_poster", 1, 0)]),
    );
    expect(withPoster.attractionBonusBps).toBe(900);
    expect(withPoster.footfallWeightBonusBps).toBe(900);
    expect(withPoster.shopAttractionBonusBps).toBe(0);
    expect(withPoster.contributions.every((c) => c.capped === false)).toBe(true);
    const over = resolver.resolveExterior(
      snapshot([
        facadeDeco("sign_warm", "ext_sign_warm", "signboard"),
        frontageDeco("poster", "ext_test_poster", 1, 0),
        frontageDeco("sign_light", "ext_sign_lightbox", 2, 0),
      ]),
    );
    expect(over.attractionBonusBps).toBe(1000);
    expect(over.footfallWeightBonusBps).toBe(1400);
    expect(over.contributions.map((c) => [c.sourceCatalogId, c.valueBps, c.capBps, c.capped])).toEqual([
      ["ext_sign_lightbox", 500, 1500, true],
      ["ext_sign_warm", 500, 1500, true],
      ["ext_test_poster", 400, 1000, true],
    ]);
  });

  it("first_purchase_intent：默认花箱 200 + 饮料桶 400 = 600 → 封顶 500；单放不裁剪；恰好 500 不裁剪；低 cap 参与者（400）拉低上限", () => {
    const resolver = new StoreLayoutEffects(
      definitionWithExtraModules(
        customDecoration("ext_test_flyer", "exterior", [effect("first_purchase_intent", 300, 500, ["customer"], 8)]),
        customDecoration("ext_test_flyer_low", "exterior", [effect("first_purchase_intent", 100, 400, ["customer"], 8)]),
      ),
    );
    const defaultPair = snapshot([frontageDeco("flower", "ext_pot_flower", 1, 0), frontageDeco("barrel", "ext_drink_barrel", 4, 0)]);
    const base = resolver.resolveExterior(defaultPair);
    expect(base).toMatchObject({
      attractionBonusBps: 0,
      footfallWeightBonusBps: 0,
      shopAttractionBonusBps: 0,
      firstPurchaseIntentBonusBps: 500,
    });
    expect(base.contributions.map((c) => [c.sourceCatalogId, c.valueBps, c.capped])).toEqual([
      ["ext_drink_barrel", 400, true],
      ["ext_pot_flower", 200, true],
    ]);
    // 单放：花箱 200 < 500、饮料桶 400 < 500 → 不触顶、不裁剪。
    const flowerOnly = resolver.resolveExterior(snapshot([frontageDeco("flower", "ext_pot_flower", 1, 0)]));
    expect(flowerOnly.firstPurchaseIntentBonusBps).toBe(200);
    expect(flowerOnly.contributions[0]!.capped).toBe(false);
    const barrelOnly = resolver.resolveExterior(snapshot([frontageDeco("barrel", "ext_drink_barrel", 4, 0)]));
    expect(barrelOnly.firstPurchaseIntentBonusBps).toBe(400);
    expect(barrelOnly.contributions[0]!.capped).toBe(false);
    // 花箱 200 + 自定义 300 = 恰好 500 → 打满但不裁剪（capped=false）。
    const withExact = resolver.resolveExterior(
      snapshot([frontageDeco("flower", "ext_pot_flower", 1, 0), frontageDeco("flyer", "ext_test_flyer", 7, 0)]),
    );
    expect(withExact.firstPurchaseIntentBonusBps).toBe(500);
    expect(withExact.contributions.map((c) => [c.sourceCatalogId, c.valueBps, c.capped])).toEqual([
      ["ext_pot_flower", 200, false],
      ["ext_test_flyer", 300, false],
    ]);
    // 花箱 200 + 饮料桶 400 + 自定义 300 = 原始 900 → 封顶 500，三条贡献均 capped。
    const withFlyer = resolver.resolveExterior(
      snapshot([
        frontageDeco("flower", "ext_pot_flower", 1, 0),
        frontageDeco("barrel", "ext_drink_barrel", 4, 0),
        frontageDeco("flyer", "ext_test_flyer", 7, 0),
      ]),
    );
    expect(withFlyer.firstPurchaseIntentBonusBps).toBe(500);
    expect(withFlyer.attractionBonusBps).toBe(0);
    expect(withFlyer.contributions.map((c) => [c.sourceCatalogId, c.valueBps, c.capped])).toEqual([
      ["ext_drink_barrel", 400, true],
      ["ext_pot_flower", 200, true],
      ["ext_test_flyer", 300, true],
    ]);
    expect(withFlyer.contributions.reduce((sum, c) => sum + c.valueBps, 0)).toBe(900);
    // 低 cap 参与者：原始 200+400+100=700；最小 cap=min(500,500,400)=400 → 400，三条贡献均 capped。
    const withLowCap = resolver.resolveExterior(
      snapshot([
        frontageDeco("flower", "ext_pot_flower", 1, 0),
        frontageDeco("barrel", "ext_drink_barrel", 4, 0),
        frontageDeco("low", "ext_test_flyer_low", 7, 0),
      ]),
    );
    expect(withLowCap.firstPurchaseIntentBonusBps).toBe(400);
    expect(withLowCap.contributions.every((c) => c.capped)).toBe(true);
    expect(withLowCap.contributions.reduce((sum, c) => sum + c.valueBps, 0)).toBe(700);
  });
});

describe("TASK-011D/012E：空、未知与畸形输入安全", () => {
  it("空快照、未知 catalogId、纯室内默认快照 → 安全返回全 0 与空列表（不抛异常）", () => {
    const resolver = new StoreLayoutEffects(baseDefinition);
    const empty = snapshot([]);
    expect(resolver.resolveExterior(empty)).toEqual(ZERO_EXTERIOR);
    expect(resolver.resolveInteriorForOffer(empty, SNACKS_DRINK)).toEqual(ZERO_INTERIOR);
    expect(resolver.describeInterior(empty)).toEqual([]);
    const unknown = snapshot([
      { id: "unknown_ext", catalogId: "catalog_does_not_exist", kind: "decoration", area: "exterior", spaceId: "shop_frontage", slotId: null, gridX: 1, gridY: 0, rotation: 0, level: 1 },
      { id: "unknown_int", catalogId: "catalog_does_not_exist", kind: "decoration", area: "interior", spaceId: "shop_floor", slotId: null, gridX: 12, gridY: 24, rotation: 0, level: 1 },
    ]);
    expect(resolver.resolveExterior(unknown)).toEqual(ZERO_EXTERIOR);
    expect(resolver.resolveInteriorForOffer(unknown, SNACKS_DRINK)).toEqual(ZERO_INTERIOR);
    expect(resolver.describeInterior(unknown)).toEqual([]);
    expect(() => resolver.resolveExterior(unknown)).not.toThrow();
    expect(resolver.resolveExterior(snapshot(defaultInteriorInstances))).toEqual(ZERO_EXTERIOR);
    expect(resolver.describeInterior(interiorSnapshotWith())).toEqual([]);
  });

  it("kind 与区域不匹配、未知 kind、缺失/畸形 effects 的目录条目被忽略（不抛异常、不影响上限）", () => {
    const noEffects = {
      ...customDecoration("bad_no_effects", "interior", []),
      effects: undefined,
    } as unknown as StoreModuleCatalogEntry;
    const unknownKind = {
      ...customDecoration("bad_unknown_kind", "interior", []),
      effects: [{ kind: "global_teleport", targetTags: ["drink"], radiusCells: 4, valueBps: 9999, capBps: 9999 }],
    } as unknown as StoreModuleCatalogEntry;
    // 室内目录带店外 kind；店外目录带室内 kind → 各自在对应解析中被忽略。
    const interiorWithExteriorKind = customDecoration("bad_interior_exterior_kind", "interior", [effect("shop_attraction", 999, 1500, ["drink"], 4)]);
    const exteriorWithInteriorKind = customDecoration("bad_exterior_interior_kind", "exterior", [effect("local_price_multiplier", 999, 1500, ["drink"], 4)]);
    const badNumbers = customDecoration("bad_nan", "interior", [
      effect("local_price_multiplier", Number.NaN, 1500, ["drink"], 4),
      effect("local_purchase_weight", 1000, -1, ["drink"], 4),
    ]);
    const resolver = new StoreLayoutEffects(
      definitionWithExtraModules(noEffects, unknownKind, interiorWithExteriorKind, exteriorWithInteriorKind, badNumbers),
    );
    const snap = interiorSnapshotWith(
      interiorDeco("bad_inst", "bad_no_effects", 12, 24),
      interiorDeco("unknown_kind_inst", "bad_unknown_kind", 12, 24),
      interiorDeco("wrong_kind_inst", "bad_interior_exterior_kind", 12, 24),
      interiorDeco("nan_inst", "bad_nan", 12, 24),
      // 店外 kind 的室内目录实例被放到前坪 → 两边都忽略（实例非室内；kind 非店外）。
      frontageDeco("wrong_area_ext", "bad_exterior_interior_kind", 1, 0),
      // 室内 kind 的店外目录实例被放到室内 → 两边都忽略（实例非店外；kind 非室内）。
      interiorDeco("wrong_area_int", "bad_interior_exterior_kind", 12, 24),
    );
    expect(() => resolver.resolveInteriorForOffer(snap, SNACKS_DRINK)).not.toThrow();
    expect(() => resolver.resolveExterior(snap)).not.toThrow();
    expect(() => resolver.describeInterior(snap)).not.toThrow();
    expect(resolver.resolveInteriorForOffer(snap, SNACKS_DRINK)).toEqual(ZERO_INTERIOR);
    expect(resolver.resolveExterior(snap)).toEqual(ZERO_EXTERIOR);
    expect(resolver.describeInterior(snap)).toEqual([]);
  });
});

describe("TASK-011D/012E：确定性、顺序无关与不可变性", () => {
  it("三种解析重复调用结果一致、与 instances 顺序无关；不修改快照与 definition", () => {
    const def = definitionWithExtraModules(
      customDecoration("test_bridge", "interior", [effect("local_price_multiplier", 100, 1500, ["drink"], 6)]),
    );
    const resolver = new StoreLayoutEffects(def);
    const complex = snapshot([
      ...baseDefinition.defaultLayout.instances,
      interiorDeco("bridge", "test_bridge", 23, 26),
      interiorDeco("lamp_far", "deco_warm_lamp", 40, 4),
      interiorDeco("plant_near", "deco_plant", 14, 24),
      interiorDeco("lamp_a", "deco_warm_lamp", 8, 25),
      frontageDeco("flower_extra", "ext_pot_flower", 3, 1),
      facadeDeco("lamp_extra", "ext_lamp_sconce", "doorlamp"),
    ]);
    const definitionBefore = JSON.stringify(def);
    const snapshotBefore = JSON.stringify(complex);
    const query = { containerId: "shop_shelf_snacks", itemTags: ["drink", "snack"] } as const;

    const interior1 = resolver.resolveInteriorForOffer(complex, query);
    const interior2 = resolver.resolveInteriorForOffer(complex, query);
    expect(interior1).toEqual(interior2);
    expect(interior1).not.toBe(interior2);
    expect(interior1.contributions).not.toBe(interior2.contributions);
    const exterior1 = resolver.resolveExterior(complex);
    const exterior2 = resolver.resolveExterior(complex);
    expect(exterior1).toEqual(exterior2);
    expect(exterior1).not.toBe(exterior2);
    expect(exterior1.contributions).not.toBe(exterior2.contributions);
    const described1 = resolver.describeInterior(complex);
    const described2 = resolver.describeInterior(complex);
    expect(described1).toEqual(described2);
    expect(described1).not.toBe(described2);
    expect(described1.length).toBeGreaterThan(0);

    // 反序快照：三种输出完全一致（只由集合内容决定，不依赖 instances 排列）。
    const reversed = snapshot([...complex.instances].reverse());
    expect(resolver.resolveInteriorForOffer(reversed, query)).toEqual(interior1);
    expect(resolver.resolveExterior(reversed)).toEqual(exterior1);
    expect(resolver.describeInterior(reversed)).toEqual(described1);

    // 入参未被修改。
    expect(JSON.stringify(complex)).toBe(snapshotBefore);
    expect(JSON.stringify(def)).toBe(definitionBefore);
  });

  it("返回值是独立拷贝：修改结果/贡献/tags/inRange 列表不会污染后续调用结果或目录定义", () => {
    const resolver = new StoreLayoutEffects(baseDefinition);
    const snap = defaultSnapshotWith(interiorDeco("lamp_a", "deco_warm_lamp", 12, 24));
    const query = { containerId: "shop_shelf_snacks", itemTags: ["drink"] } as const;
    const first = resolver.resolveInteriorForOffer(snap, query);
    // 绕过 readonly 类型恶意修改返回值。
    (first.contributions as StoreLayoutEffectContribution[]).length = 0;
    (first as { priceBonusBps: number }).priceBonusBps = 9999;
    const second = resolver.resolveInteriorForOffer(snap, query);
    expect(second.priceBonusBps).toBe(500);
    expect(second.contributions).toHaveLength(1);
    // targetTags 是拷贝：push 不会影响后续解析或目录原始效果。
    (second.contributions[0]!.targetTags as string[]).push("mutated");
    const third = resolver.resolveInteriorForOffer(snap, query);
    expect(third.contributions[0]!.targetTags).toEqual(["drink"]);
    expect(baseDefinition.modules.find((entry) => entry.id === "deco_warm_lamp")!.effects[0]!.targetTags).toEqual(["drink"]);

    // Exterior 同理：pop 贡献、改标量、push targetTags 均不影响后续。
    const ext = resolver.resolveExterior(baseDefinition.defaultLayout);
    (ext.contributions as StoreLayoutEffectContribution[]).pop();
    (ext as { attractionBonusBps: number }).attractionBonusBps = -1;
    const extAgain = resolver.resolveExterior(baseDefinition.defaultLayout);
    expect(extAgain.attractionBonusBps).toBe(1300);
    expect(extAgain.contributions).toHaveLength(6);
    (extAgain.contributions[0]!.targetTags as string[]).push("mutated");
    expect(resolver.resolveExterior(baseDefinition.defaultLayout).contributions[0]!.targetTags).toEqual(["customer"]);

    // describeInterior 返回全新数组/对象：截断/修改不影响后续。
    const described = resolver.describeInterior(snap);
    (described as unknown as unknown[]).length = 0;
    expect(described).toHaveLength(0);
    expect(resolver.describeInterior(snap)).toHaveLength(1);
    const describedAgain = resolver.describeInterior(snap);
    (describedAgain[0]!.tags as string[]).push("mutated");
    (describedAgain[0]!.effects[0]!.inRangeShelfInstanceIds as string[]).push("mutated");
    (describedAgain[0]!.effects[0]!.inRangeShelfContainerIds as string[]).push("mutated");
    const describedFinal = resolver.describeInterior(snap);
    expect(describedFinal[0]!.tags).toEqual(["light", "warm"]);
    expect(describedFinal[0]!.effects[0]!.inRangeShelfInstanceIds).toEqual(["shelf_snacks_main"]);
    expect(describedFinal[0]!.effects[0]!.inRangeShelfContainerIds).toEqual(["shop_shelf_snacks"]);
  });
});

describe("TASK-011D UI 辅助：describeInterior 来源、元数据与范围内货架", () => {
  it("默认布局无室内装饰 → []；只列出带室内效果的室内装饰（按 instanceId 升序），无效果装饰与店外装饰不出现", () => {
    const resolver = new StoreLayoutEffects(baseDefinition);
    expect(resolver.describeInterior(baseDefinition.defaultLayout)).toEqual([]);
    const snap = snapshot([
      ...defaultInteriorInstances,
      interiorDeco("z_lamp", "deco_warm_lamp", 12, 24),
      interiorDeco("a_rug", "deco_rug", 20, 24), // effects=[] → 不列出
      interiorDeco("m_plant", "deco_plant", 14, 24),
      facadeDeco("facade_sign", "ext_sign_warm", "signboard"), // 店外 → 不列出
    ]);
    const described = resolver.describeInterior(snap);
    expect(described.map((source) => source.instanceId)).toEqual(["m_plant", "z_lamp"]);
    expect(described[0]).toEqual({
      instanceId: "m_plant",
      catalogId: "deco_plant",
      displayName: "绿植",
      tags: ["green", "nature"],
      effects: [
        {
          kind: "local_patience_bonus",
          targetTags: ["snack", "drink"],
          radiusCells: 3,
          valueBps: 1000,
          capBps: 2000,
          inRangeShelfInstanceIds: ["shelf_snacks_main"],
          inRangeShelfContainerIds: ["shop_shelf_snacks"],
        },
      ],
    });
    expect(described[1]).toEqual({
      instanceId: "z_lamp",
      catalogId: "deco_warm_lamp",
      displayName: "暖灯",
      tags: ["light", "warm"],
      effects: [
        {
          kind: "local_price_multiplier",
          targetTags: ["drink"],
          radiusCells: 4,
          valueBps: 500,
          capBps: 1500,
          inRangeShelfInstanceIds: ["shelf_snacks_main"],
          inRangeShelfContainerIds: ["shop_shelf_snacks"],
        },
      ],
    });
    // 半径内没有货架时仍列出该来源（inRange 为空），供 UI 提示“范围内无货架”。
    const farOnly = defaultSnapshotWith(interiorDeco("far_lamp", "deco_warm_lamp", 40, 4));
    const farDescribed = resolver.describeInterior(farOnly);
    expect(farDescribed).toHaveLength(1);
    expect(farDescribed[0]!.effects[0]!.inRangeShelfInstanceIds).toEqual([]);
    expect(farDescribed[0]!.effects[0]!.inRangeShelfContainerIds).toEqual([]);
  });

  it("跨两个货架：inRange 实例/容器按升序返回（96px=6 格恰等于边界命中）；对两个容器的 offer 都生效、对文具不生效", () => {
    const resolver = new StoreLayoutEffects(
      definitionWithExtraModules(customDecoration("test_bridge", "interior", [effect("local_price_multiplier", 100, 1500, ["drink"], 6)])),
    );
    // 1×1 at (23,26) → x368..384, y416..432：距零食货架 x352 为 16px；距日用品货架 x480 为 96px == 6*16 → 恰好命中。
    const snap = defaultSnapshotWith(interiorDeco("bridge", "test_bridge", 23, 26));
    const bridge = resolver.describeInterior(snap).find((source) => source.instanceId === "bridge")!;
    expect(bridge.displayName).toBe("测试装饰-test_bridge");
    expect(bridge.tags).toEqual(["test"]);
    expect(bridge.effects).toEqual([
      {
        kind: "local_price_multiplier",
        targetTags: ["drink"],
        radiusCells: 6,
        valueBps: 100,
        capBps: 1500,
        inRangeShelfInstanceIds: ["shelf_daily_main", "shelf_snacks_main"],
        inRangeShelfContainerIds: ["shop_shelf_daily", "shop_shelf_snacks"],
      },
    ]);
    expect(resolver.resolveInteriorForOffer(snap, { containerId: "shop_shelf_snacks", itemTags: ["drink"] }).priceBonusBps).toBe(100);
    expect(resolver.resolveInteriorForOffer(snap, { containerId: "shop_shelf_daily", itemTags: ["drink"] }).priceBonusBps).toBe(100);
    expect(resolver.resolveInteriorForOffer(snap, { containerId: "shop_shelf_stationery", itemTags: ["drink"] }).priceBonusBps).toBe(0);
    // 多效果目录：describeInterior 保留目录内全部室内效果顺序（此处同一 catalog 两条效果按目录顺序列出）。
    const multi = new StoreLayoutEffects(
      definitionWithExtraModules(
        customDecoration("test_two_effects", "interior", [
          effect("local_price_multiplier", 300, 1500, ["drink"], 4),
          effect("local_patience_bonus", 200, 2000, ["snack"], 4),
        ]),
      ),
    );
    const two = multi.describeInterior(defaultSnapshotWith(interiorDeco("two", "test_two_effects", 12, 24)));
    expect(two).toHaveLength(1);
    expect(two[0]!.effects.map((item) => [item.kind, item.valueBps, item.inRangeShelfInstanceIds])).toEqual([
      ["local_price_multiplier", 300, ["shelf_snacks_main"]],
      ["local_patience_bonus", 200, ["shelf_snacks_main"]],
    ]);
  });
});
