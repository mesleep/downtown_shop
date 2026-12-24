import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { ConfigSource } from "../../../assets/scripts/application/config/ConfigSource";
import { LoadGameConfig } from "../../../assets/scripts/application/config/LoadGameConfig";
import {
  canonicalJson,
  collectConfigFingerprintData,
  computeConfigFingerprint,
} from "../../../assets/scripts/application/save/ConfigFingerprint";
import {
  buildGameConfigRegistry,
  ConfigValidationError,
} from "../../../assets/scripts/domain/config/ConfigValidator";
import {
  BUILTIN_STORE_LAYOUT_RESOURCE,
  getBuiltinStoreLayoutDefinition,
} from "../../../assets/scripts/domain/layout/DefaultStoreLayout";
import {
  getStoreModuleInteractionPoint,
  getStoreModuleRect,
  storeRectsOverlap,
  validateStoreLayoutResource,
  validateStoreLayoutSnapshot,
} from "../../../assets/scripts/domain/layout/StoreLayoutRules";
import {
  STORE_LAYOUT_RESOURCE_NAME,
  type StoreLayoutDefinition,
} from "../../../assets/scripts/domain/layout/StoreLayoutTypes";
import {
  PRODUCTION_CONFIG_DIR,
  PRODUCTION_GAME_CONFIG,
  readProductionConfigRaw,
} from "../../fixtures/config/ProductionConfigFixture";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function productionLayoutRaw(): Record<string, unknown> {
  return JSON.parse(readFileSync(resolve(PRODUCTION_CONFIG_DIR, `${STORE_LAYOUT_RESOURCE_NAME}.json`), "utf8")) as Record<string, unknown>;
}

function buildFromRaw(
  mutate: (raw: { manifest: Record<string, unknown>; collections: Map<string, unknown> }) => void,
): { registry: ReturnType<typeof buildGameConfigRegistry>; raw: ReturnType<typeof readProductionConfigRaw> } {
  const source = readProductionConfigRaw();
  const raw = {
    manifest: clone(source.manifest) as Record<string, unknown>,
    collections: new Map<string, unknown>([...source.collections].map(([name, value]) => [name, clone(value)])),
  };
  mutate(raw);
  return { registry: buildGameConfigRegistry(raw.manifest, raw.collections), raw };
}

function expectConfigError(action: () => unknown, code: string, collection = "default-store-layout"): ConfigValidationError {
  let caught: unknown;
  try {
    action();
  } catch (error: unknown) {
    caught = error;
  }
  expect(caught, `expected ConfigValidationError ${code}`).toBeInstanceOf(ConfigValidationError);
  const validationError = caught as ConfigValidationError;
  expect(
    validationError.issues.some((issue) => issue.code === code && issue.collection === collection),
    validationError.message,
  ).toBe(true);
  return validationError;
}

describe("TASK-011A default-store-layout.json 默认布局与目录", () => {
  it("正式资源与内置镜像逐字段一致，且生产 config 从 JSON 加载（无回退诊断）", () => {
    const rawLayout = productionLayoutRaw();
    expect(canonicalJson(rawLayout)).toBe(canonicalJson(BUILTIN_STORE_LAYOUT_RESOURCE));
    // 生产 config 的布局定义必须来自 JSON（包含引用校验后与内置镜像等价）。
    expect(canonicalJson(PRODUCTION_GAME_CONFIG.getStoreLayout())).toBe(canonicalJson(getBuiltinStoreLayoutDefinition()));
    expect(PRODUCTION_GAME_CONFIG.getStoreLayoutDiagnostics()).toEqual([]);
    const definition = PRODUCTION_GAME_CONFIG.getStoreLayout();
    expect(definition.schemaVersion).toBe(1);
    expect(definition.gridSize).toBe(16);
    expect(definition.world).toEqual({ width: 960, height: 704 });
    // 默认实例顺序 = 规范化排序（按 id）。
    expect(definition.defaultLayout.instances.map((instance) => instance.id)).toEqual([
      "shelf_daily_main", "shelf_snacks_main", "shelf_stationery_main",
    ]);
    expect(rawLayout.gridSize).toBe(16);
    expect(rawLayout.schemaVersion).toBe(1);
  });

  it("默认布局通过严格校验：3 个 level 1 货架，16px 对齐，与当前烘焙商店位置一致", () => {
    const definition = PRODUCTION_GAME_CONFIG.getStoreLayout();
    const validated = validateStoreLayoutSnapshot(definition.defaultLayout, definition);
    expect(validated.ok).toBe(true);
    if (!validated.ok) throw new Error("default layout invalid");
    expect(validated.snapshot).toEqual(definition.defaultLayout);
    expect(validated.snapshot.instances).toHaveLength(3);

    const shopRegion = PRODUCTION_GAME_CONFIG.getRegion("scene_shop");
    expect(definition.world.width).toBe(shopRegion.gridWidth * shopRegion.tileSize);
    expect(definition.world.height).toBe(shopRegion.gridHeight * shopRegion.tileSize);

    // 现有 baked 货架：x140..360 / x480..700 / x760..910，y420..480；baked 交互点来自 locations.json。
    const baked = [
      { id: "shelf_snacks_main", rect: { x: 140, y: 420, width: 220, height: 60 }, interaction: { x: 250, y: 390 } },
      { id: "shelf_daily_main", rect: { x: 480, y: 420, width: 220, height: 60 }, interaction: { x: 590, y: 390 } },
      { id: "shelf_stationery_main", rect: { x: 760, y: 420, width: 150, height: 60 }, interaction: { x: 835, y: 390 } },
    ] as const;
    for (const expected of baked) {
      const instance = definition.defaultLayout.instances.find((candidate) => candidate.id === expected.id);
      expect(instance, expected.id).toBeDefined();
      const entry = definition.modules.find((candidate) => candidate.id === instance!.catalogId);
      expect(entry, expected.id).toBeDefined();
      const rect = getStoreModuleRect(entry!, instance!);
      // 16px 网格对齐（gridX/gridY 整数 → 世界坐标 16 的倍数）。
      expect(rect.x % 16).toBe(0);
      expect(rect.y % 16).toBe(0);
      expect(rect.width % 16).toBe(0);
      expect(rect.height % 16).toBe(0);
      expect(instance).toMatchObject({ kind: "shelf", rotation: 0, level: 1 });
      // 默认占地与烘焙区域边缘偏差 ≤ 16px，中心与交互点偏差 ≤ 16px。
      expect(Math.abs(rect.x - expected.rect.x)).toBeLessThanOrEqual(16);
      expect(Math.abs(rect.y - expected.rect.y)).toBeLessThanOrEqual(16);
      expect(Math.abs(rect.width - expected.rect.width)).toBeLessThanOrEqual(16);
      expect(Math.abs(rect.height - expected.rect.height)).toBeLessThanOrEqual(16);
      const interaction = getStoreModuleInteractionPoint(entry!, instance!);
      expect(interaction).not.toBeNull();
      expect(Math.abs(interaction!.x - expected.interaction.x)).toBeLessThanOrEqual(16);
      expect(Math.abs(interaction!.y - expected.interaction.y)).toBeLessThanOrEqual(16);
      // 货架必须避开所有固定区域。
      for (const fixed of definition.fixedRegions) {
        expect(storeRectsOverlap(rect, fixed.rect), `${expected.id} vs ${fixed.id}`).toBe(false);
      }
    }
    // 关键坐标（文档/测试锁定；改默认布局时必须同步更新并说明原因）：
    expect(getStoreModuleRect(definition.modules.find((entry) => entry.id === "shelf_snacks")!, definition.defaultLayout.instances.find((instance) => instance.id === "shelf_snacks_main")!))
      .toEqual({ x: 144, y: 416, width: 208, height: 64 });
    expect(getStoreModuleInteractionPoint(definition.modules.find((entry) => entry.id === "shelf_snacks")!, definition.defaultLayout.instances.find((instance) => instance.id === "shelf_snacks_main")!))
      .toEqual({ x: 248, y: 390, radius: 70 });
  });

  it("固定区域与 locations.json 对齐：墙/收银台/库存区矩形逐值一致，入口覆盖门洞与出口", () => {
    const definition = PRODUCTION_GAME_CONFIG.getStoreLayout();
    const locations = JSON.parse(readFileSync(resolve(PRODUCTION_CONFIG_DIR, "locations.json"), "utf8")) as {
      locations: Array<{ id: string; obstacles: Array<{ id: string; x: number; y: number; width: number; height: number; kind: string }>; exits: Array<{ id: string; position: { x: number; y: number }; interactionRadius: number }>; interactions: Array<{ id: string; position: { x: number; y: number }; interactionRadius: number }> }>;
    };
    const shop = locations.locations.find((location) => location.id === "scene_shop")!;

    const expectedFixedIds = [
      "wall_top", "wall_left", "wall_right", "wall_bottom_left", "wall_bottom_right",
      "entrance", "checkout_counter", "storage_rack",
    ];
    expect(definition.fixedRegions.map((region) => region.id).sort()).toEqual([...expectedFixedIds].sort());

    for (const region of definition.fixedRegions) {
      if (region.kind === "wall" || region.kind === "checkout" || region.kind === "storage") {
        const obstacle = shop.obstacles.find((candidate) => candidate.id === region.id);
        expect(obstacle, `location obstacle ${region.id}`).toBeDefined();
        expect(region.rect).toEqual({ x: obstacle!.x, y: obstacle!.y, width: obstacle!.width, height: obstacle!.height });
      }
    }
    // 入口 = 南墙门洞 x=400..560 向店内延伸 6 格（y=0..96）；accessPoint = 出口位置 (480,32,r55)。
    const entrance = definition.fixedRegions.find((region) => region.kind === "entrance")!;
    expect(entrance.id).toBe("entrance");
    expect(entrance.rect).toEqual({ x: 400, y: 0, width: 160, height: 96 });
    const exit = shop.exits.find((candidate) => candidate.id === "shop_to_street")!;
    expect(entrance.accessPoint).toEqual({ x: exit.position.x, y: exit.position.y, radius: exit.interactionRadius });
    expect(entrance.accessPoint!.y + entrance.accessPoint!.radius).toBeLessThanOrEqual(entrance.rect.y + entrance.rect.height);

    // 收银台 / 库存区 accessPoint 复用 locations.json 的烘焙交互点。
    const checkout = definition.fixedRegions.find((region) => region.id === "checkout_counter")!;
    const checkoutInteraction = shop.interactions.find((interaction) => interaction.id === "shop_checkout")!;
    expect(checkout.accessPoint).toEqual({ x: checkoutInteraction.position.x, y: checkoutInteraction.position.y, radius: checkoutInteraction.interactionRadius });
    const storage = definition.fixedRegions.find((region) => region.id === "storage_rack")!;
    const storageInteraction = shop.interactions.find((interaction) => interaction.id === "shop_storage")!;
    expect(storage.accessPoint).toEqual({ x: storageInteraction.position.x, y: storageInteraction.position.y, radius: storageInteraction.interactionRadius });

    // 固定设施不可作为模块放置：固定区域的 id 不是目录模块；尝试把它当 catalogId 添加会被拒绝。
    for (const region of definition.fixedRegions) {
      expect(definition.modules.some((entry) => entry.id === region.id)).toBe(false);
    }
    const attempted = validateStoreLayoutSnapshot({
      schemaVersion: 1,
      instances: [{ id: "move_checkout", catalogId: "checkout_counter", kind: "shelf", gridX: 30, gridY: 10, rotation: 0, level: 1 }],
    }, definition);
    expect(attempted.ok).toBe(false);
    if (!attempted.ok) expect(attempted.issues.some((issue) => issue.code === "LAYOUT_UNKNOWN_CATALOG_ID")).toBe(true);
  });

  it("目录包含 3 种货架 + 6 种装饰，并带齐 011B/011C/011D 所需元数据", () => {
    const definition = PRODUCTION_GAME_CONFIG.getStoreLayout();
    const shelves = definition.modules.filter((entry) => entry.kind === "shelf");
    const decorations = definition.modules.filter((entry) => entry.kind === "decoration");
    expect(shelves.map((entry) => entry.id)).toEqual(["shelf_snacks", "shelf_daily", "shelf_stationery"]);
    expect(decorations.map((entry) => entry.id)).toEqual([
      "deco_plant", "deco_warm_lamp", "deco_flower_stand", "deco_signboard", "deco_rug", "deco_drink_display",
    ]);
    expect(definition.modules).toHaveLength(9);

    const shop = PRODUCTION_GAME_CONFIG.getPrimaryShop();
    const categoryIds = new Set(PRODUCTION_GAME_CONFIG.getCategories().map((category) => category.id));
    const itemTags = new Set(PRODUCTION_GAME_CONFIG.getItems().flatMap((item) => item.tags));
    for (const entry of shelves) {
      expect(entry.footprint.cellsX).toBeGreaterThan(0);
      expect(entry.footprint.cellsY).toBeGreaterThan(0);
      expect(entry.spriteAssetId.trim()).not.toBe("");
      expect(entry.rotatable).toBe(true);
      expect(entry.productCategories.length).toBeGreaterThan(0);
      for (const categoryId of entry.productCategories) expect(categoryIds.has(categoryId), categoryId).toBe(true);
      expect(entry.shelfContainerId).not.toBeNull();
      expect(shop.shelfContainerIds).toContain(entry.shelfContainerId);
      expect(entry.interactionPoint).not.toBeNull();
      expect(entry.interactionPoint!.radius).toBeGreaterThan(0);
      expect(entry.tags).toEqual([]);
      expect(entry.effects).toEqual([]);
    }
    // 三种货架分别承接现有 3 个经济货架容器，避免 011C 接线时丢商品。
    expect(shelves.map((entry) => entry.shelfContainerId)).toEqual(shop.shelfContainerIds);
    expect(shelves.find((entry) => entry.id === "shelf_snacks")!.productCategories).toEqual(["category_snacks"]);
    expect(new Set(shelves.find((entry) => entry.id === "shelf_daily")!.productCategories)).toEqual(new Set(["category_drinks", "category_food"]));
    expect(shelves.find((entry) => entry.id === "shelf_stationery")!.productCategories).toEqual(["category_stationery"]);

    const effectKinds = new Set<string>();
    for (const entry of decorations) {
      expect(entry.footprint.cellsX).toBeGreaterThan(0);
      expect(entry.footprint.cellsY).toBeGreaterThan(0);
      expect(entry.spriteAssetId.trim()).not.toBe("");
      expect(entry.tags.length).toBeGreaterThan(0);
      expect(entry.productCategories).toEqual([]);
      expect(entry.shelfContainerId).toBeNull();
      expect(entry.interactionPoint).toBeNull();
      for (const effect of entry.effects) {
        effectKinds.add(effect.kind);
        expect(effect.radiusCells).toBeGreaterThanOrEqual(1);
        expect(effect.radiusCells).toBeLessThanOrEqual(64);
        expect(effect.valueBps).toBeGreaterThan(0);
        expect(effect.capBps).toBeGreaterThanOrEqual(effect.valueBps);
        // TASK-011D：按商品标签而非具体商品名；首批标签必须来自真实 item.tags。
        for (const tag of effect.targetTags) expect(itemTags.has(tag), tag).toBe(true);
      }
    }
    // 首批至少 2 种增益类型 + 有/无可旋转装饰 + 占位 sprite（011E 落地前允许资源不存在）。
    expect(effectKinds.size).toBeGreaterThanOrEqual(2);
    expect(effectKinds.has("local_price_multiplier")).toBe(true);
    expect(effectKinds.has("local_purchase_weight")).toBe(true);
    expect(decorations.find((entry) => entry.id === "deco_plant")!.rotatable).toBe(false);
    expect(decorations.find((entry) => entry.id === "deco_warm_lamp")!.rotatable).toBe(false);
    expect(decorations.find((entry) => entry.id === "deco_rug")!.rotatable).toBe(true);
  });
});

describe("TASK-011A 布局资源加载、校验与指纹边界", () => {
  it("布局定义/加载诊断不进入 configFingerprint：不含 layout 的旧 config 与含 layout 的生产 config 指纹相同", () => {
    const fingerprint = computeConfigFingerprint(PRODUCTION_GAME_CONFIG);
    // v3 旧档（v02-alpha-save.json）的指纹即旧配置指纹；若本断言失败说明曾把布局折进指纹，
    // 会导致所有 v3 旧档在迁移前被 SAVE_CONFIG_FINGERPRINT_MISMATCH 拒绝。
    const alphaFixture = JSON.parse(readFileSync(resolve(__dirname, "../../fixtures/save/v02-alpha-save.json"), "utf8")) as { configFingerprint: string };
    expect(fingerprint).toBe(alphaFixture.configFingerprint);

    const fingerprintData = collectConfigFingerprintData(PRODUCTION_GAME_CONFIG);
    expect(Object.keys(fingerprintData)).not.toContain("getStoreLayout");
    expect(Object.keys(fingerprintData)).not.toContain("getStoreLayoutDiagnostics");

    // 不提供布局资源 → 内置镜像回退（带诊断），指纹仍然完全一致。
    const { registry } = buildFromRaw((raw) => {
      raw.collections.delete(STORE_LAYOUT_RESOURCE_NAME);
    });
    expect(registry.getStoreLayoutDiagnostics().map((diagnostic) => diagnostic.code)).toEqual(["LAYOUT_RESOURCE_MISSING_BUILTIN_FALLBACK"]);
    expect(canonicalJson(registry.getStoreLayout())).toBe(canonicalJson(PRODUCTION_GAME_CONFIG.getStoreLayout()));
    expect(computeConfigFingerprint(registry)).toBe(fingerprint);

    // 改动布局默认实例不影响指纹（布局变化由读档布局校验回退默认 + 诊断处理，而不是整档拒绝）。
    const { registry: movedRegistry } = buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { defaultLayout: { instances: Array<{ id: string; gridY: number }> } };
      layout.defaultLayout.instances.find((instance) => instance.id === "shelf_daily_main")!.gridY = 20;
    });
    expect(computeConfigFingerprint(movedRegistry)).toBe(fingerprint);
    expect(movedRegistry.getStoreLayout().defaultLayout.instances.find((instance) => instance.id === "shelf_daily_main")!.gridY).toBe(20);
  });

  it("布局资源缺失 → 内置镜像 + 诊断；提供但不合法 → ConfigValidationError（fail-fast，不静默修复）", () => {
    const missing = buildFromRaw((raw) => {
      raw.collections.delete(STORE_LAYOUT_RESOURCE_NAME);
    }).registry;
    expect(missing.getStoreLayoutDiagnostics()).toHaveLength(1);
    expect(missing.getStoreLayoutDiagnostics()[0]!.code).toBe("LAYOUT_RESOURCE_MISSING_BUILTIN_FALLBACK");
    expect(missing.getStoreLayoutDiagnostics()[0]!.issues).toEqual([]);
    expect(missing.getStoreLayout().modules).toHaveLength(9);

    // 网格不是 16。
    expectConfigError(() => buildFromRaw((raw) => {
      (raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as Record<string, unknown>).gridSize = 8;
    }).registry, "LAYOUT_DEFINITION_GRID_MISMATCH");

    // 世界尺寸与初始区域不一致。
    expectConfigError(() => buildFromRaw((raw) => {
      ((raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as Record<string, unknown>).world as Record<string, unknown>).height = 720;
    }).registry, "LAYOUT_WORLD_MISMATCH_REGION");

    // 货架目录引用不存在的类别 / 货架容器。
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { modules: Array<{ id: string; productCategories?: string[] }> };
      layout.modules.find((entry) => entry.id === "shelf_snacks")!.productCategories = ["category_missing"];
    }).registry, "LAYOUT_DEFINITION_UNKNOWN_CATEGORY_REFERENCE");
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { modules: Array<{ id: string; shelfContainerId?: string }> };
      layout.modules.find((entry) => entry.id === "shelf_snacks")!.shelfContainerId = "shop_shelf_missing";
    }).registry, "LAYOUT_DEFINITION_UNKNOWN_SHELF_CONTAINER_REFERENCE");

    // 默认布局越界 / 浮点坐标 / 未知模块 → 作为布局资源非法 fail-fast。
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { defaultLayout: { instances: Array<{ id: string; gridX: number }> } };
      layout.defaultLayout.instances.find((instance) => instance.id === "shelf_daily_main")!.gridX = 58;
    }).registry, "LAYOUT_DEFINITION_INVALID_DEFAULT_LAYOUT");
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { defaultLayout: { instances: Array<Record<string, unknown>> } };
      layout.defaultLayout.instances.find((instance) => instance.id === "shelf_daily_main")!.gridX = 30.5;
    }).registry, "LAYOUT_DEFINITION_INVALID_DEFAULT_LAYOUT");
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { defaultLayout: { instances: Array<Record<string, unknown>> } };
      layout.defaultLayout.instances.find((instance) => instance.id === "shelf_daily_main")!.catalogId = "shelf_unknown";
    }).registry, "LAYOUT_DEFINITION_INVALID_DEFAULT_LAYOUT");

    // 目录重复 id / footprint 非整数 / 未知装饰增益 kind。
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { modules: Array<Record<string, unknown>> };
      layout.modules.push({ ...layout.modules[0] });
    }).registry, "LAYOUT_DEFINITION_DUPLICATE_MODULE_ID");
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { modules: Array<{ id: string; footprint: Record<string, unknown> }> };
      layout.modules.find((entry) => entry.id === "shelf_snacks")!.footprint.cellsX = 1.5;
    }).registry, "LAYOUT_DEFINITION_INVALID_FOOTPRINT");
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { modules: Array<{ id: string; effects: Array<Record<string, unknown>> }> };
      layout.modules.find((entry) => entry.id === "deco_warm_lamp")!.effects[0]!.kind = "global_teleport";
    }).registry, "LAYOUT_DEFINITION_INVALID_EFFECT");
  });

  it("LoadGameConfig 额外读取 default-store-layout.json；读取失败回退内置并带原因诊断", async () => {
    const source = readProductionConfigRaw();
    const collections = new Map<string, unknown>([...source.collections].filter(([name]) => name !== STORE_LAYOUT_RESOURCE_NAME));

    class ExtraLayoutSource implements ConfigSource {
      public constructor(private readonly layout: unknown, private readonly failLayout: boolean) {}
      public async loadCollection(collectionName: string): Promise<unknown> {
        if (collectionName === "manifest") return source.manifest;
        if (collectionName === STORE_LAYOUT_RESOURCE_NAME) {
          if (this.failLayout) throw new Error("resource default-store-layout missing");
          return this.layout;
        }
        if (!collections.has(collectionName)) throw new Error(`Missing ${collectionName}`);
        return collections.get(collectionName);
      }
    }

    const loaded = await new LoadGameConfig(new ExtraLayoutSource(productionLayoutRaw(), false)).execute();
    expect(loaded.getStoreLayoutDiagnostics()).toEqual([]);
    expect(canonicalJson(loaded.getStoreLayout())).toBe(canonicalJson(PRODUCTION_GAME_CONFIG.getStoreLayout()));

    // 资源读取失败（旧构建/未导入）→ 内置镜像回退，消息带失败原因，不是静默 catch。
    const fallback = await new LoadGameConfig(new ExtraLayoutSource(undefined, true)).execute();
    expect(fallback.getStoreLayoutDiagnostics()).toHaveLength(1);
    expect(fallback.getStoreLayoutDiagnostics()[0]!.code).toBe("LAYOUT_RESOURCE_MISSING_BUILTIN_FALLBACK");
    expect(fallback.getStoreLayoutDiagnostics()[0]!.message).toContain("resource default-store-layout missing");
    expect(canonicalJson(fallback.getStoreLayout())).toBe(canonicalJson(PRODUCTION_GAME_CONFIG.getStoreLayout()));

    // 资源存在但内容非法 → 读取阶段即 fail-fast。
    const invalid = productionLayoutRaw();
    (invalid.modules as Array<Record<string, unknown>>)[0]!.footprint = { cellsX: 0, cellsY: 4 };
    let caught: unknown;
    try {
      await new LoadGameConfig(new ExtraLayoutSource(invalid, false)).execute();
    } catch (error: unknown) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ConfigValidationError);
    expect((caught as ConfigValidationError).issues.some((issue) => issue.collection === STORE_LAYOUT_RESOURCE_NAME)).toBe(true);
  });

  it("validateStoreLayoutResource 对目录/固定区域/默认布局的非法输入给出稳定问题码", () => {
    const base = productionLayoutRaw() as {
      fixedRegions: Array<Record<string, unknown>>;
      modules: Array<Record<string, unknown>>;
      defaultLayout: { instances: Array<Record<string, unknown>> };
    };
    const definitions: StoreLayoutDefinition[] = [];
    const collect = (mutate: (raw: typeof base) => void): string[] => {
      const raw = clone(base);
      mutate(raw);
      const result = validateStoreLayoutResource(raw);
      if (result.definition !== null) definitions.push(result.definition);
      return result.issues.map((issue) => issue.code);
    };
    expect(definitions).toHaveLength(0);
    expect(collect((raw) => { raw.fixedRegions = []; })).toContain("LAYOUT_DEFINITION_INVALID_FIXED_REGIONS");
    expect(collect((raw) => { raw.modules = []; })).toContain("LAYOUT_DEFINITION_INVALID_MODULES");
    expect(collect((raw) => { raw.fixedRegions[0]!.kind = "portal"; })).toContain("LAYOUT_DEFINITION_INVALID_FIXED_REGION");
    expect(collect((raw) => { delete raw.fixedRegions[0]!.rect; })).toContain("LAYOUT_DEFINITION_INVALID_FIXED_REGION");
    expect(collect((raw) => { raw.modules.find((entry) => entry.id === "shelf_snacks")!.rotatable = "yes"; })).toContain("LAYOUT_DEFINITION_INVALID_MODULE");
    expect(collect((raw) => { (raw.modules.find((entry) => entry.id === "deco_warm_lamp")!.effects as Array<{ capBps: number }>)[0]!.capBps = 100; })).toContain("LAYOUT_DEFINITION_INVALID_EFFECT");
    expect(collect((raw) => { raw.defaultLayout.instances.push(clone(raw.defaultLayout.instances[0]!)); })).toContain("LAYOUT_DEFINITION_INVALID_DEFAULT_LAYOUT");
    expect(collect((raw) => { (raw as unknown as Record<string, unknown>).extra = 1; })).toContain("LAYOUT_UNKNOWN_FIELD");
    // 以上全部非法输入都不得产出 definition；合法原始资源仍能解析。
    expect(definitions).toHaveLength(0);
    expect(validateStoreLayoutResource(base).definition).not.toBeNull();
    // 单独确认网格合法但默认布局重复 id 的错误来自快照校验（被前缀为 defaultLayout 问题）。
    const duplicated = clone(base);
    duplicated.defaultLayout.instances.push(clone(duplicated.defaultLayout.instances[0]!));
    const dupResult = validateStoreLayoutResource(duplicated);
    expect(dupResult.definition).toBeNull();
    expect(dupResult.issues.some((issue) => issue.path.startsWith("$.defaultLayout") && issue.message.includes("LAYOUT_DUPLICATE_ID"))).toBe(true);
  });
});
