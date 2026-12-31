import type { CalendarConfig } from "../time/GameCalendar";
import type { GameTime } from "../time/GameTime";
import type { CustomerArchetype } from "../customer/CustomerSimulation";
import type { CustomerRoutesConfig } from "../customer/CustomerRoutes";
import type { CheckoutRulesConfig } from "../shop/CheckoutRules";
import type { EmployeesConfig, EmployeeDefinition } from "../employee/Employee";
import type { FinanceRulesConfig } from "../shop/FinanceRules";
import type { GrowthRulesConfig } from "../shop/GrowthRules";

export const CONFIG_SCHEMA_VERSION = 1;

export const CONFIG_COLLECTION_NAMES = [
  "balance",
  "categories",
  "items",
  "suppliers",
  "equipment",
  "shop_levels",
  "shops",
  "locations",
  "customer_archetypes",
  "customer_spawn_rules",
  "customer_routes",
  "checkout_rules",
  "employees",
  "finance_rules",
  "growth_rules",
] as const;

export type { CustomerRoutesConfig, CheckoutRulesConfig, EmployeesConfig, EmployeeDefinition, FinanceRulesConfig, GrowthRulesConfig };

export type ConfigCollectionName = (typeof CONFIG_COLLECTION_NAMES)[number];

export interface ConfigManifest {
  readonly schemaVersion: 1;
  readonly contentVersion: string;
  readonly collections: readonly ConfigCollectionName[];
}

export interface CustomerArchetypesConfig {
  readonly schemaVersion: 1;
  readonly archetypes: readonly CustomerArchetype[];
}

/** TASK-008D 咨询有效期/回答后行为加成的默认值与合法范围（与 ConfigValidator 保持一致）。 */
export const CONSULTATION_PATIENCE_MINUTES_DEFAULT = 12;
export const CONSULTATION_ANSWER_BONUS_MINUTES_DEFAULT = 6;
export const CONSULTATION_PATIENCE_MINUTES_LIMITS = { min: 1, max: 60 } as const;
export const CONSULTATION_ANSWER_BONUS_MINUTES_LIMITS = { min: 0, max: 60 } as const;

export interface CustomerSpawnRulesConfig {
  readonly schemaVersion: 1;
  readonly shopId: string;
  readonly checkIntervalMinutes: number;
  readonly spawnProbabilityBps: number;
  readonly openingTraffic?: { readonly firstCheckBps:number; readonly dailyStepBps:number; readonly ceilingBps:number };
  readonly maxActiveCustomers: number;
  readonly visitStartMinuteOfDay: number;
  readonly visitEndMinuteOfDay: number;
  readonly maxSpawnPerCheck: number;
  /** 咨询从提出到自动过期的有效分钟数；缺省按默认值解释，兼容旧内容与旧测试字面量。 */
  readonly consultationPatienceMinutes?: number;
  /** 成功回答咨询后，为该顾客当前等待/浏览截止时间增加的游戏分钟数；0 表示不额外延长。 */
  readonly consultationAnswerBonusMinutes?: number;
}

export interface BalanceDefinition {
  readonly initialTime: GameTime;
  readonly calendar: CalendarConfig;
  readonly realMillisecondsPerGameMinute: number;
  readonly initialFundsCents: number;
  readonly moveSpeedUnitsPerSecond: number;
  readonly tileSize: number;
  readonly collisionHalfWidth: number;
  readonly collisionHalfHeight: number;
  readonly initialRegionId: string;
  readonly initialSpawnId: string;
  readonly initialRandomSeed: number;
}

export interface CategoryDefinition {
  readonly id: string;
  readonly name: string;
  readonly displayName: string;
  readonly parentId: string | null;
  readonly sortOrder: number;
}

export interface ItemDefinition {
  readonly id: string;
  readonly name: string;
  readonly categoryId: string;
  readonly tags: readonly string[];
  readonly unit: string;
  readonly basePurchasePriceCents: number;
  readonly referenceRetailPriceCents: number;
  readonly unlockShopLevel: number;
  readonly requiredEquipmentIds: readonly string[];
  readonly supplierIds: readonly string[];
  readonly shelfType: string;
  readonly shelfLifeDays: number | null;
  readonly seasonTags: readonly string[];
  readonly festivalIds: readonly string[];
  readonly assetKey?: string;
}

export interface SupplierDefinition {
  readonly id: string;
  readonly name: string;
  readonly regionId: string;
  readonly interactionPointId: string;
  readonly itemIds: readonly string[];
}

export interface EquipmentDefinition {
  readonly id: string;
  readonly name: string;
  readonly description: string;
}

export interface ShopLevelDefinition {
  readonly level: number;
  readonly name: string;
}

/** 具体门店的静态定义；资金/库存/售价/订单等实际经营状态只在 ShopEconomy。 */
export interface ShopDefinition {
  readonly id: string;
  readonly name: string;
  readonly regionId: string;
  readonly level: number;
  readonly initialEquipmentIds: readonly string[];
  readonly warehouseContainerId: string;
  readonly shelfContainerIds: readonly string[];
  readonly warehouseCapacity: number;
  readonly shelfCapacity: number;
  readonly retailPriceMinCents: number;
  readonly retailPriceMaxCents: number;
}
