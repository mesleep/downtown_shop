import type {DailyOperationsMode} from "../shop/ShopOperation";
import type {EquipmentGrowthCatalog} from "../shop/CheckoutDeviceCatalog";
import type { RegionDefinition, RegionRegistry } from "../world/RegionDefinition";
import type { CustomerArchetype } from "../customer/CustomerSimulation";
import type { CustomerRouteDefinition, CustomerRoutesConfig } from "../customer/CustomerRoutes";
import { getBuiltinStoreLayoutDefinition } from "../layout/DefaultStoreLayout";
import type { StoreLayoutDefinition, StoreLayoutDiagnostic } from "../layout/StoreLayoutTypes";
import { DEFAULT_CHECKOUT_RULES, type CheckoutRulesConfig } from "../shop/CheckoutRules";
import type { EmployeeDefinition } from "../employee/Employee";
import { DEFAULT_FINANCE_RULES, type FinanceRulesConfig } from "../shop/FinanceRules";
import { DEFAULT_GROWTH_RULES, type GrowthRule, type GrowthRulesConfig } from "../shop/GrowthRules";
import type {
  BalanceDefinition,
  CategoryDefinition,
  ConfigManifest,
  EquipmentDefinition,
  ItemDefinition,
  ShopDefinition,
  ShopLevelDefinition,
  SupplierDefinition,
  CustomerArchetypesConfig,
  CustomerSpawnRulesConfig,
} from "./ConfigTypes";
import {
  CONSULTATION_ANSWER_BONUS_MINUTES_DEFAULT,
  CONSULTATION_PATIENCE_MINUTES_DEFAULT,
} from "./ConfigTypes";

function deepFreeze<T>(value: T): T {
  if (typeof value !== "object" || value === null) {
    return value;
  }
  Object.freeze(value);
  for (const child of Object.values(value as Record<string, unknown>)) {
    deepFreeze(child);
  }
  return value;
}

function indexById<T extends { readonly id: string }>(records: readonly T[]): ReadonlyMap<string, T> {
  return new Map(records.map((record) => [record.id, record]));
}

/**
 * 经过完整验证的只读内容注册表。查询返回的对象/数组均被冻结，调用方不能修改其内部状态。
 * 本类不依赖 Cocos、文件系统或网络；加载由 application/config 的用例协调。
 */
export class GameConfigRegistry {
  private readonly manifest: ConfigManifest;
  private readonly balance: BalanceDefinition;
  private readonly categories: readonly CategoryDefinition[];
  private readonly items: readonly ItemDefinition[];
  private readonly suppliers: readonly SupplierDefinition[];
  private readonly equipment: readonly EquipmentDefinition[];
  private readonly shopLevels: readonly ShopLevelDefinition[];
  private readonly shops: readonly ShopDefinition[];
  private readonly regions: readonly RegionDefinition[];
  private readonly categoryById: ReadonlyMap<string, CategoryDefinition>;
  private readonly itemById: ReadonlyMap<string, ItemDefinition>;
  private readonly supplierById: ReadonlyMap<string, SupplierDefinition>;
  private readonly equipmentById: ReadonlyMap<string, EquipmentDefinition>;
  private readonly shopLevelByLevel: ReadonlyMap<number, ShopLevelDefinition>;
  private readonly shopById: ReadonlyMap<string, ShopDefinition>;
  private readonly customerArchetypes: CustomerArchetypesConfig;
  private readonly customerSpawnRules: CustomerSpawnRulesConfig;
  private readonly customerRoutes: CustomerRoutesConfig;
  private readonly checkoutRules: CheckoutRulesConfig;
  private readonly employees: readonly EmployeeDefinition[];
  private readonly financeRules: FinanceRulesConfig;
  private readonly growthRules: GrowthRulesConfig;
  /** TASK-011A：default-store-layout.json 校验后的布局定义（默认布局 + 模块目录 + 固定区域）。 */
  private readonly storeLayout: StoreLayoutDefinition;
  /** TASK-011A：布局资源回退/缺失诊断（正常读取 JSON 时为空）。 */
  private readonly storeLayoutDiagnostics: readonly StoreLayoutDiagnostic[];

  public constructor(
    manifest: ConfigManifest,
    balance: BalanceDefinition,
    categories: readonly CategoryDefinition[],
    items: readonly ItemDefinition[],
    suppliers: readonly SupplierDefinition[],
    equipment: readonly EquipmentDefinition[],
    shopLevels: readonly ShopLevelDefinition[],
    shops: readonly ShopDefinition[],
    private readonly regionRegistry: RegionRegistry,
    customerArchetypes: CustomerArchetypesConfig = { schemaVersion: 1, archetypes: [] },
    customerSpawnRules: CustomerSpawnRulesConfig = { schemaVersion: 1, shopId: "shop_main", checkIntervalMinutes: 15, spawnProbabilityBps: 7000, maxActiveCustomers: 6, visitStartMinuteOfDay: 480, visitEndMinuteOfDay: 1200, maxSpawnPerCheck: 1, consultationPatienceMinutes: CONSULTATION_PATIENCE_MINUTES_DEFAULT, consultationAnswerBonusMinutes: CONSULTATION_ANSWER_BONUS_MINUTES_DEFAULT },
    customerRoutes: CustomerRoutesConfig = { schemaVersion: 1, routes: [] },
    checkoutRules: CheckoutRulesConfig = DEFAULT_CHECKOUT_RULES,
    employees: readonly EmployeeDefinition[] = [],
    financeRules: FinanceRulesConfig = DEFAULT_FINANCE_RULES,
    growthRules: GrowthRulesConfig = DEFAULT_GROWTH_RULES,
    storeLayout: StoreLayoutDefinition = getBuiltinStoreLayoutDefinition(),
    storeLayoutDiagnostics: readonly StoreLayoutDiagnostic[] = [],
    private readonly equipmentGrowthCatalog?:EquipmentGrowthCatalog,
    private readonly dailyOperationsMode?:DailyOperationsMode,
    private readonly procurementMode?:"employee-procurement-v1",
  ) {
    this.manifest = deepFreeze({
      schemaVersion: manifest.schemaVersion,
      contentVersion: manifest.contentVersion,
      collections: [...manifest.collections],
    });
    this.balance = deepFreeze({ ...balance });
    this.categories = deepFreeze(categories.map((record) => ({ ...record })));
    this.items = deepFreeze(
      items.map((record) => ({
        ...record,
        tags: [...record.tags],
        requiredEquipmentIds: [...record.requiredEquipmentIds],
        supplierIds: [...record.supplierIds],
        seasonTags: [...record.seasonTags],
        festivalIds: [...record.festivalIds],
      })),
    );
    this.suppliers = deepFreeze(
      suppliers.map((record) => ({ ...record, itemIds: [...record.itemIds] })),
    );
    this.equipment = deepFreeze(equipment.map((record) => ({ ...record })));
    this.shopLevels = deepFreeze(shopLevels.map((record) => ({ ...record })));
    this.shops = deepFreeze(
      shops.map((record) => ({
        ...record,
        initialEquipmentIds: [...record.initialEquipmentIds],
        shelfContainerIds: [...record.shelfContainerIds],
      })),
    );
    this.regions = deepFreeze([...regionRegistry.getAll()]);
    this.categoryById = indexById(this.categories);
    this.itemById = indexById(this.items);
    this.supplierById = indexById(this.suppliers);
    this.equipmentById = indexById(this.equipment);
    this.shopLevelByLevel = new Map(this.shopLevels.map((record) => [record.level, record]));
    this.shopById = indexById(this.shops);
    this.customerArchetypes = deepFreeze({ schemaVersion: customerArchetypes.schemaVersion, archetypes: customerArchetypes.archetypes.map((a) => ({ ...a, preferredCategoryWeights: { ...a.preferredCategoryWeights } })) });
    // 旧调用方/旧测试可能直接构造缺少 TASK-008D 字段的规则；注册表统一补齐默认值，保证 getter 始终可读。
    this.customerSpawnRules = deepFreeze({
      ...customerSpawnRules,
      consultationPatienceMinutes: customerSpawnRules.consultationPatienceMinutes ?? CONSULTATION_PATIENCE_MINUTES_DEFAULT,
      consultationAnswerBonusMinutes: customerSpawnRules.consultationAnswerBonusMinutes ?? CONSULTATION_ANSWER_BONUS_MINUTES_DEFAULT,
    });
    this.customerRoutes = deepFreeze({ schemaVersion: customerRoutes.schemaVersion, routes: customerRoutes.routes.map((r) => ({ ...r, queuePointIds: [...r.queuePointIds], waitingPointIds: [...r.waitingPointIds], shelfAccessPoints: r.shelfAccessPoints.map((x) => ({ ...x })), points: r.points.map((p) => ({ id: p.id, position: { ...p.position } })), edges: r.edges.map((e) => ({ ...e })) })) });
    this.checkoutRules = deepFreeze({ ...checkoutRules });
    this.employees = deepFreeze(employees.map((employee) => ({ ...employee })));
    this.financeRules = deepFreeze({ ...financeRules });
    this.growthRules = deepFreeze({ schemaVersion: growthRules.schemaVersion, rules: growthRules.rules.map((r) => ({ ...r, unlockEquipmentIds: [...r.unlockEquipmentIds] })) });
    this.storeLayout = deepFreeze(storeLayout);
    this.storeLayoutDiagnostics = deepFreeze(storeLayoutDiagnostics.map((diagnostic) => ({
      ...diagnostic,
      issues: diagnostic.issues.map((layoutIssue) => ({ ...layoutIssue })),
    })));
  }

  public getManifest(): ConfigManifest {
    return this.manifest;
  }

  public getContentVersion(): string {
    return this.manifest.contentVersion;
  }

  public getBalance(): BalanceDefinition {
    return this.balance;
  }

  public getCategories(): readonly CategoryDefinition[] {
    return this.categories;
  }

  public getCategory(id: string): CategoryDefinition {
    return this.requireValue(this.categoryById.get(id), `Unknown category: ${id}`);
  }

  /** 两级分类稳定查询（配置顺序）；一级分类 parentId=null。 */
  public getPrimaryCategories(): readonly CategoryDefinition[] {
    return this.categories.filter((record) => record.parentId === null);
  }
  public getChildCategories(parentId: string): readonly CategoryDefinition[] {
    this.getCategory(parentId);
    return this.categories.filter((record) => record.parentId === parentId);
  }
  public getItemsByCategory(categoryId: string): readonly ItemDefinition[] {
    const category = this.getCategory(categoryId);
    if (category.parentId === null) {
      const children = new Set(this.getChildCategories(categoryId).map((record) => record.id));
      return this.items.filter((item) => children.has(item.categoryId));
    }
    return this.items.filter((item) => item.categoryId === categoryId);
  }
  public getItemCategoryPath(itemId: string): readonly CategoryDefinition[] {
    const leaf = this.getCategory(this.getItem(itemId).categoryId);
    return leaf.parentId === null ? [leaf] : [this.getCategory(leaf.parentId), leaf];
  }

  public getItems(): readonly ItemDefinition[] {
    return this.items;
  }

  public getItem(id: string): ItemDefinition {
    return this.requireValue(this.itemById.get(id), `Unknown item: ${id}`);
  }

  public getItemCount(): number {
    return this.items.length;
  }

  public getSuppliers(): readonly SupplierDefinition[] {
    return this.suppliers;
  }

  public getSupplier(id: string): SupplierDefinition {
    return this.requireValue(this.supplierById.get(id), `Unknown supplier: ${id}`);
  }

  public getEquipment(): readonly EquipmentDefinition[] {
    return this.equipment;
  }

  public getEquipmentById(id: string): EquipmentDefinition {
    return this.requireValue(this.equipmentById.get(id), `Unknown equipment: ${id}`);
  }

  public getShopLevels(): readonly ShopLevelDefinition[] {
    return this.shopLevels;
  }

  public getShopLevel(level: number): ShopLevelDefinition {
    return this.requireValue(this.shopLevelByLevel.get(level), `Unknown shop level: ${level}`);
  }

  public getShops(): readonly ShopDefinition[] {
    return this.shops;
  }

  public getShop(id: string): ShopDefinition {
    return this.requireValue(this.shopById.get(id), `Unknown shop: ${id}`);
  }

  /** 当前原型唯一主门店的显式入口；所有经营状态仍携带 shopId，不假定永远只有一家。 */
  public getPrimaryShop(): ShopDefinition {
    const first = this.shops[0];
    if (first === undefined) {
      throw new Error("No shop is configured.");
    }
    return first;
  }

  public getRegions(): readonly RegionDefinition[] {
    return this.regions;
  }

  public getRegion(id: string): RegionDefinition {
    return this.regionRegistry.get(id);
  }

  public getRegionRegistry(): RegionRegistry {
    return this.regionRegistry;
  }

  public getCustomerArchetypes(): readonly CustomerArchetype[] { return this.customerArchetypes.archetypes; }
  public getCustomerArchetype(id: string): CustomerArchetype {
    return this.requireValue(this.customerArchetypes.archetypes.find((a) => a.id === id), `Unknown customer archetype: ${id}`);
  }
  public getCustomerSpawnRules(): CustomerSpawnRulesConfig { return this.customerSpawnRules; }
  public getCustomerRoutes(): CustomerRoutesConfig { return this.customerRoutes; }
  public getCustomerRoute(shopId: string): CustomerRouteDefinition {
    return this.requireValue(this.customerRoutes.routes.find((route) => route.shopId === shopId), `Unknown customer route: ${shopId}`);
  }
  public getCheckoutRules(): CheckoutRulesConfig { return this.checkoutRules; }
  public getEmployees(): readonly EmployeeDefinition[] { return this.employees; }
  public getEmployee(id: string): EmployeeDefinition {
    return this.requireValue(this.employees.find((employee) => employee.id === id), `Unknown employee: ${id}`);
  }
  public getFinanceRules(): FinanceRulesConfig { return this.financeRules; }
  public getGrowthRules(): GrowthRulesConfig { return this.growthRules; }
  public getDailyOperationsMode():DailyOperationsMode|undefined{return this.dailyOperationsMode;}
  public getProcurementMode():"employee-procurement-v1"|undefined{return this.procurementMode;}
  public getEquipmentGrowthCatalog():EquipmentGrowthCatalog|undefined{return this.equipmentGrowthCatalog;}
  public getGrowthRule(fromLevel: number): GrowthRule | null {
    return this.growthRules.rules.find((rule) => rule.fromLevel === fromLevel) ?? null;
  }
  /**
   * TASK-011A 布局定义（默认布局 + 模块目录 + 固定区域）。**故意不进入 configFingerprint**：
   * v3 旧档的指纹不含布局，必须仍能通过指纹校验并迁移到 v4；布局目录变化导致的不可用
   * 布局由布局校验回退默认 + 诊断处理（见 StoreLayoutService.resolveStoreLayoutSectionForSave）。
   */
  public getStoreLayout(): StoreLayoutDefinition { return this.storeLayout; }
  /** 布局资源加载回退诊断（正常从 default-store-layout.json 读取时为空）。不进入指纹。 */
  public getStoreLayoutDiagnostics(): readonly StoreLayoutDiagnostic[] { return this.storeLayoutDiagnostics; }
  private requireValue<T>(value: T | undefined, message: string): T {
    if (value === undefined) {
      throw new Error(message);
    }
    return value;
  }
}
