import {fixtureTarget} from "../../domain/layout/FlexibleBackroomProfile";
import {DAILY_OPERATIONS_MARKER} from "../../domain/shop/ShopOperation";
import {isWalkablePosition} from "../../domain/world/RegionDefinition";
import {isControlledBackroomRest,restMarker} from "../../domain/layout/BackroomRestControlledProfile";
import {BACKROOM_MARKER,isControlledBackroom,matchesControlledBackroomFloor} from "../../domain/layout/BackroomControlledProfile";
import {ManualWorkRuntime} from "../work/ManualWorkRuntime";
import {deriveCrowdShopDefinition} from "../../domain/layout/CoarseShopSpace";
import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { CustomerOrderLink, CustomerReservationGateway } from "../../domain/customer/CustomerStoreSimulation";
import { CustomerStoreSimulation } from "../../domain/customer/CustomerStoreSimulation";
import type { CustomerShopQuery, ShelfOffer } from "../../domain/customer/CustomerSimulation";
import { ShopEconomy } from "../../domain/shop/ShopEconomy";
import { readCustomerShelfOffers } from "../customer/CustomerShopOffers";
import { CustomerConsultationService } from "../customer/CustomerConsultationService";
import { ShopEconomyCustomerGateway } from "../customer/ShopEconomyCustomerGateway";
import { EmployeeAutomation } from "../employee/EmployeeAutomation";
import { OperatingFinance } from "../finance/OperatingFinance";
import { GameSession } from "../session/GameSession";
import { ShopOperationService } from "../../domain/shop/ShopOperation";
import { CheckoutService } from "../shop/CheckoutService";
import { WorldNavigation } from "../world/WorldNavigation";
import { EventAwareCustomerDemandPolicy } from "../events/EventAwareCustomerDemandPolicy";
import { restoreWorldEventRuntime } from "../events/WorldEventBootstrap";
import type { WorldEventRuntime } from "../events/WorldEventRuntime";
import { restoreWeatherRuntime } from "../weather/WeatherBootstrap";
import type { WeatherRuntime } from "../weather/WeatherRuntime";
import { resolveWeatherBusinessRules } from "../weather/DefaultWeatherBusinessRules";
import { WeatherSeasonCustomerDemandPolicy } from "../weather/WeatherSeasonCustomerDemandPolicy";
import type { WeatherBusinessRules } from "../../domain/weather/WeatherBusinessRules";
import { createWeatherSeasonResolver } from "../../domain/weather/WeatherSeason";
import { StoreLayoutService } from "../layout/StoreLayoutService";
import {
  buildStoreDynamicRoute,
  createCustomerPriceResolver,
  createStoreEffectsService,
  buildStoreShopRegion,
} from "../layout/StoreLayoutRuntimeFactory";
import { PreparedFoodRuntimeBridge } from "../prepared-food/PreparedFoodRuntimeBridge";
import type { PreparedFoodService } from "../prepared-food/PreparedFoodService";
import { EmploymentService } from "../employee/EmploymentService";
import { createEmploymentCandidates } from "../employee/EmploymentCandidateCatalog";
import { EmployeeWorkRoster } from "../employee/EmployeeWorkRoster";
import { StoreEnvironmentService } from "../environment/StoreEnvironmentService";
import { StoreLayoutDemandPolicy } from "../layout/StoreLayoutDemandPolicy";
import { resolveStoreShelfSpecs } from "../../domain/layout/StoreShelfSpecs";
import { computeConfigFingerprint } from "./ConfigFingerprint";
import { GameSaveValidationError } from "./GameSaveErrors";
import { SaveCompatibleCustomerStoreSimulation } from "./SaveCompatibleCustomerStoreSimulation";
import {
  GAME_SAVE_SCHEMA_VERSION,
  GAME_SAVE_SCHEMA_VERSION_COARSE,
  GAME_SAVE_SCHEMA_VERSION_PHYSICAL_EMPLOYEE,
  GAME_SAVE_SCHEMA_VERSION_CROWD,
  GAME_SAVE_SCHEMA_VERSION_MANAGEMENT,
  GAME_SAVE_SCHEMA_VERSION_PREPARED_FOOD,
  GAME_SAVE_SCHEMA_VERSION_MANUAL_WORK,
  GAME_SAVE_SCHEMA_VERSION_SOLO_START,GAME_SAVE_SCHEMA_VERSION_SCHEDULED_WORK,GAME_SAVE_SCHEMA_VERSION_ENDURANCE,GAME_SAVE_SCHEMA_VERSION_EQUIPMENT_GROWTH,GAME_SAVE_SCHEMA_VERSION_BACKROOM,GAME_SAVE_SCHEMA_VERSION_BACKROOM_REST,GAME_SAVE_SCHEMA_VERSION_DAILY_OPERATIONS,GAME_SAVE_SCHEMA_VERSION_PROCUREMENT,GAME_SAVE_SCHEMA_VERSION_FLEXIBLE_BACKROOM,
  isValidIsoUtcTimestamp,
  isValidSaveId,
  validateUiSequences,
  type CaptureGameSaveOptions,
  type GameSaveSections,
  type GameSaveSnapshot,
} from "./GameSaveSnapshot";

/** The live runtime services the unified capture reads. GameRuntime satisfies this structurally. */
export interface GameSaveCaptureSource {
  readonly config: GameConfigRegistry;
  readonly session: GameSession;
  readonly navigation: WorldNavigation;
  readonly economy: ShopEconomy;
  readonly customerSimulation: CustomerStoreSimulation;
  readonly checkoutService: CheckoutService;
  readonly legacyEmployeeAutomation: EmployeeAutomation|null;
  readonly operatingFinance: OperatingFinance;
  readonly consultationService: CustomerConsultationService;
  readonly worldEvents: WorldEventRuntime;
  readonly weather: WeatherRuntime;
  /** TASK-011A：已提交布局的唯一权威；草稿永不进入快照。 */
  readonly storeLayout: StoreLayoutService;
  /** TASK-015D：轻量营业状态（只存 open/closing/closed，不存计时器）。 */
  readonly shopOperation: ShopOperationService;
  readonly employment?:EmploymentService|undefined;
  readonly employeeRoster?:EmployeeWorkRoster|undefined;
  readonly storeEnvironment?:StoreEnvironmentService|undefined;
  readonly preparedFood?:PreparedFoodService|undefined;
  readonly foodBridge?:PreparedFoodRuntimeBridge|undefined;
  readonly manualWork?:ManualWorkRuntime|undefined;
}

/** Builds every pure-data section from the live services. No wall-clock or storage access. */
export function captureGameSaveSections(source: GameSaveCaptureSource): GameSaveSections {
  if(!matchesControlledBackroomFloor(source.storeLayout.getSnapshot(),source.storeLayout.getDefinition()))throw Error("BACKROOM_FIXED_FLOOR_REQUIRED");
  const restMode=isControlledBackroomRest(source.storeLayout.getDefinition()),receipt=source.economy.getRestChairReceipt();
  if(restMode&&!!source.storeLayout.getBackroomRestSpace()?.restSlots.length!==!!receipt)throw Error("REST_INSTALLATION_MISMATCH");
  return {
    ...(source.config.getDailyOperationsMode()?{dailyOperations:DAILY_OPERATIONS_MARKER}:{}),
    ...(source.manualWork?.procurement?{procurement:source.manualWork.procurement.exportSnapshot()}:{}),
    ...(source.storeLayout.getFlexibleBackroomPlan()?{flexibleBackroom:source.storeLayout.getFlexibleBackroomPlan()!}:{}),
    ...(restMode?{backroomRest:restMarker(receipt)}:{}),
    ...(isControlledBackroom(source.storeLayout.getDefinition())?{backroom:BACKROOM_MARKER}:{}),
    session: source.session.getSnapshot(),
    navigation: source.navigation.getLocationSnapshot(),
    economy: source.economy.exportSnapshot(),
    customerSimulation: source.customerSimulation.exportSnapshot(),
    checkout: source.checkoutService.exportSnapshot(),
    ...(source.legacyEmployeeAutomation?{employee:source.legacyEmployeeAutomation.exportSnapshot()}:{}),
    finance: source.operatingFinance.exportSnapshot(),
    consultation: source.consultationService.exportSnapshot(),
    worldEvents: source.worldEvents.exportSnapshot(),
    weather: source.weather.exportSnapshot(),
    layout: source.storeLayout.exportSnapshot(),
    shopOperation: source.shopOperation.exportSnapshot(),
    ...(source.employment?{employment:source.employment.exportSnapshot(),...(source.employment.hasEndurance()?{employeeEndurance:source.employment.exportEndurance()!}:{})}:{}),
    ...(source.employeeRoster?{employeeRoster:source.employeeRoster.exportSnapshot()}:{}),
    ...(source.storeEnvironment?{storeEnvironment:source.storeEnvironment.exportSnapshot()}:{}),
    ...(source.preparedFood?{preparedFood:source.preparedFood.exportSnapshot()}:{}),
    ...(source.manualWork?{playerWork:source.manualWork.playerWork.exportSnapshot(),...(source.manualWork.scheduler?{workScheduler:source.manualWork.scheduler.exportSnapshot()}:{workClaims:source.manualWork.claims.exportSnapshot()})}:{}),
  };
}

/** Deterministic fallback when the caller does not supply a save ID. */
export function createDefaultSaveId(savedAt: string): string {
  return `save-${savedAt}`;
}

/**
 * Captures the complete unified snapshot (pure JSON data). `savedAt` comes from the caller;
 * this module never reads the wall clock. `uiSequences` is optional only for callers that do
 * not use ShopUiController; once UI-issued IDs exist the validator requires it.
 */
export function captureGameSaveSnapshot(source: GameSaveCaptureSource, options: CaptureGameSaveOptions): GameSaveSnapshot {
  if (!isValidIsoUtcTimestamp(options.savedAt)) {
    throw new GameSaveValidationError("INVALID_SAVE_TIMESTAMP", "$.savedAt", `savedAt must be a UTC ISO-8601 string such as 2026-12-20T12:00:00.000Z; got ${String(options.savedAt)}.`);
  }
  const saveId = options.saveId ?? createDefaultSaveId(options.savedAt);
  if (!isValidSaveId(saveId)) {
    throw new GameSaveValidationError("INVALID_SAVE_ROOT", "$.saveId", "saveId must be a non-empty string of at most 200 characters.");
  }
  const uiSequences = options.uiSequences === undefined ? undefined : validateUiSequences(options.uiSequences);
  const sections = captureGameSaveSections(source);
  const snapshot: GameSaveSnapshot = {
    schemaVersion: sections.flexibleBackroom?GAME_SAVE_SCHEMA_VERSION_FLEXIBLE_BACKROOM:sections.procurement?GAME_SAVE_SCHEMA_VERSION_PROCUREMENT:sections.dailyOperations?GAME_SAVE_SCHEMA_VERSION_DAILY_OPERATIONS:sections.backroomRest?GAME_SAVE_SCHEMA_VERSION_BACKROOM_REST:sections.backroom?GAME_SAVE_SCHEMA_VERSION_BACKROOM:sections.economy.schemaVersion===3?GAME_SAVE_SCHEMA_VERSION_EQUIPMENT_GROWTH:sections.employeeEndurance?GAME_SAVE_SCHEMA_VERSION_ENDURANCE:sections.workScheduler?GAME_SAVE_SCHEMA_VERSION_SCHEDULED_WORK:sections.employeeRoster?.schemaVersion===2?GAME_SAVE_SCHEMA_VERSION_SOLO_START:sections.playerWork&&sections.workClaims?GAME_SAVE_SCHEMA_VERSION_MANUAL_WORK:sections.preparedFood?GAME_SAVE_SCHEMA_VERSION_PREPARED_FOOD:sections.employment&&sections.employeeRoster&&sections.storeEnvironment?GAME_SAVE_SCHEMA_VERSION_MANAGEMENT:sections.customerSimulation.schemaVersion===3?GAME_SAVE_SCHEMA_VERSION_CROWD:sections.employee?.schemaVersion===2?GAME_SAVE_SCHEMA_VERSION_PHYSICAL_EMPLOYEE:sections.layout.roomProfile === "coarse80-v1" ? GAME_SAVE_SCHEMA_VERSION_COARSE : GAME_SAVE_SCHEMA_VERSION,
    saveId,
    contentVersion: source.config.getContentVersion(),
    configFingerprint: computeConfigFingerprint(source.config),
    savedAt: options.savedAt,
    ...sections,
    ...(uiSequences === undefined ? {} : { uiSequences }),
  };
  // Round-trip guarantees JSON-only data and detaches every section from live internal references.
  return JSON.parse(JSON.stringify(snapshot)) as GameSaveSnapshot;
}

export type GameSaveComponentName =
  | "session"
  | "navigation"
  | "economy"
  | "customerSimulation"
  | "checkout"
  | "consultation"
  | "employee"
  | "finance"
  | "worldEvents"
  | "weather"
  | "layout"
  | "shopOperation" | "employment" | "employeeRoster" | "storeEnvironment" | "preparedFood" | "playerWork" | "workClaims" | "workScheduler" | "employeeEndurance";

export class GameSaveRestoreStageError extends Error {
  public constructor(
    public readonly section: GameSaveComponentName,
    public readonly originalError: unknown,
  ) {
    super(`Failed to restore ${section}: ${originalError instanceof Error ? originalError.message : String(originalError)}`);
    this.name = "GameSaveRestoreStageError";
  }
}

function stage<T>(section: GameSaveComponentName, build: () => T): T {
  try {
    return build();
  } catch (error: unknown) {
    if (error instanceof GameSaveRestoreStageError) throw error;
    throw new GameSaveRestoreStageError(section, error);
  }
}

/**
 * During `CustomerStoreSimulation.restoreSnapshot` the store only accepts order links whose
 * status is `reserved`. A mid-service unified snapshot legitimately also has one `serving`
 * order owned by the checkout snapshot. Mapping serving -> reserved for the duration of the
 * store restore lets its own strict validation run; unified validation then requires that the
 * set of serving orders is exactly the active checkout order. The mapping is switched off
 * before any gameplay method can use the gateway.
 */
class RestoringCustomerReservationGateway implements CustomerReservationGateway {
  private restoring = false;
  public constructor(private readonly inner: CustomerReservationGateway) {}
  public beginRestore(): void { this.restoring = true; }
  public endRestore(): void { this.restoring = false; }
  public reserve(command: Parameters<CustomerReservationGateway["reserve"]>[0]): { readonly orderId: string; readonly totalCents: number } {
    return this.inner.reserve(command);
  }
  public cancel(orderId: string): void { this.inner.cancel(orderId); }
  public inspect(orderId: string): CustomerOrderLink | null {
    const link = this.inner.inspect(orderId);
    if (!this.restoring || link === null || link.status !== "serving") return link;
    return { ...link, status: "reserved" };
  }
}

export interface RestoredSaveComponents {
  readonly session: GameSession;
  readonly navigation: WorldNavigation;
  readonly economy: ShopEconomy;
  readonly customerSimulation: CustomerStoreSimulation;
  readonly checkoutService: CheckoutService;
  readonly legacyEmployeeAutomation: EmployeeAutomation|null;
  readonly operatingFinance: OperatingFinance;
  readonly consultationService: CustomerConsultationService;
  readonly worldEvents: WorldEventRuntime;
  readonly weather: WeatherRuntime;
  /** TASK-011A：从已验证的 layout section 严格恢复的已提交布局服务。 */
  readonly storeLayout: StoreLayoutService;
  /** TASK-010C resolved weather/season TUNING rules (not persisted; loaded from resource/builtin mirror). */
  readonly weatherBusinessRules: WeatherBusinessRules;
  /** TASK-015D 恢复的轻量营业状态；不改动顾客/订单数据。 */
  readonly shopOperation: ShopOperationService;
  readonly employment?:EmploymentService|undefined;
  readonly employeeRoster?:EmployeeWorkRoster|undefined;
  readonly storeEnvironment?:StoreEnvironmentService|undefined;
  readonly preparedFood?:PreparedFoodService|undefined;
  readonly foodBridge?:PreparedFoodRuntimeBridge|undefined;
  readonly manualWork?:ManualWorkRuntime|undefined;
}

/**
 * Reconstructs a full service graph from a validated unified snapshot without touching
 * GameRuntime's static current. Order mirrors new-game construction, except that active
 * checkout state is restored verbatim (employee syncStation=false) so an in-progress
 * cashier service is neither cancelled nor duplicated.
 */
export function createRestoredSaveComponents(
  snapshot: GameSaveSnapshot,
  config: GameConfigRegistry,
  eventPackRaw?: unknown,
  weatherRulesRaw?: unknown,
  weatherBusinessRulesRaw?: unknown,
): RestoredSaveComponents {
  const session = stage("session", () => GameSession.restore(snapshot.session));
  const startTime = session.getTime();
  const startAbsMinute = startTime.dayIndex * 1440 + startTime.minuteOfDay;

  const navigation = stage("navigation", () => new WorldNavigation(session, config.getRegionRegistry(), {
    moveSpeedUnitsPerSecond: config.getBalance().moveSpeedUnitsPerSecond,
    initialLocation: snapshot.navigation,
  }));
  // TASK-025：布局先于经营恢复——货架容量/品类限制由同一已提交布局派生（layout v3）。
  const storeLayout = stage("layout", () => StoreLayoutService.restore(snapshot.layout, snapshot.customerSimulation.schemaVersion>=3?deriveCrowdShopDefinition(config.getStoreLayout()):config.getStoreLayout(),snapshot.flexibleBackroom));
  const shelfSpecs = stage("layout", () => resolveStoreShelfSpecs(snapshot.layout, storeLayout.getDefinition()));
  const economy = stage("economy", () => ShopEconomy.restore(snapshot.economy, config, shelfSpecs,snapshot.flexibleBackroom?storeLayout.getBackroomRestSpace()?.warehouse.capacity:undefined));
  if(snapshot.flexibleBackroom){
    const receipts=economy.exportSnapshot().transactions.filter(t=>t.type==="layout");
    const plan=storeLayout.getFlexibleBackroomPlan()!;
    for(const f of [...plan.racks,...plan.rest].filter(f=>f.id.includes("_paid_")))if(receipts.filter(t=>t.targetIds.includes(fixtureTarget(f))).length!==1)throw Error("WAREHOUSE_UNPAID_FIXTURE");
    if(receipts.flatMap(t=>t.targetIds).filter(id=>id.startsWith("warehouse-install:")).some(id=>Number(id.split(":")[1]?.split("_").at(-1))>=plan.nextSerial))throw Error("WAREHOUSE_RECEIPT_SEQUENCE");
    if(snapshot.navigation.regionId==="scene_shop"&&!isWalkablePosition(buildStoreShopRegion(config,storeLayout),snapshot.navigation.position))throw Error("WAREHOUSE_PLAYER_COLLISION");
  }
  if(snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_BACKROOM_REST){const receipt=economy.getRestChairReceipt();if(snapshot.backroomRest?.installation?.purchaseTransactionId!==(receipt??undefined))throw Error("REST_RECEIPT_MISMATCH");storeLayout.applyControlledRest(storeLayout.previewControlledRest(!!receipt,0));if(snapshot.navigation.regionId==="scene_shop"&&!isWalkablePosition(buildStoreShopRegion(config,storeLayout),snapshot.navigation.position))throw Error("REST_PLAYER_COLLISION");}
  // 事件调度状态先恢复（不触发、不抽随机），再构造引用它的顾客策略；未知 eventId 保留记录、忽略效果。
  const worldEvents = stage("worldEvents", () => restoreWorldEventRuntime(config, session, economy, snapshot.worldEvents, eventPackRaw));
  // TASK-010A：天气严格恢复（含独立 RNG/预报/影响），不重抽、不重放；先于顾客/收银构造。
  const weather = stage("weather", () => restoreWeatherRuntime(config, snapshot.weather, weatherRulesRaw));
  // TASK-011C/D/012E：布局派生效果/有效定价/动态路线与读档同一装配工厂；路由按恢复后的布局确定性重建。
  const storeLayoutEffects = createStoreEffectsService(config, storeLayout);
  const effectivePrice = createCustomerPriceResolver(config, economy, storeLayoutEffects);
  const storeEnvironment=snapshot.storeEnvironment?stage("storeEnvironment",()=>StoreEnvironmentService.restore(snapshot.storeEnvironment,storeLayout,economy,storeLayoutEffects)):undefined;
  const dynamicRoute = stage("layout", () => buildStoreDynamicRoute(config, storeLayout, economy.shopId));
  // TASK-010C：天气/季节经营 TUNING 与事件倍率只在唯一策略组合里相乘一次；规则不进快照。
  const weatherBusinessRules = resolveWeatherBusinessRules(weatherBusinessRulesRaw, {
    categoryIds: config.getCategories().map((category) => category.id),
  });
  const baseDemandPolicy = new WeatherSeasonCustomerDemandPolicy({
    events: new EventAwareCustomerDemandPolicy(worldEvents),
    weather,
    seasonAt: createWeatherSeasonResolver(config.getBalance().calendar),
    getAbsMinute: (): number => {
      const current = session.getTime();
      return current.dayIndex * 1440 + current.minuteOfDay;
    },
    rules: weatherBusinessRules,
  });
  const demandPolicy = new StoreLayoutDemandPolicy(baseDemandPolicy, storeLayoutEffects,storeEnvironment?(containerId,itemId)=>storeEnvironment.additionalOfferAttractionBonusBps(containerId,itemId):undefined);

  const customerQuery: CustomerShopQuery = { getShelfOffers: (shopId: string): readonly ShelfOffer[] => readCustomerShelfOffers(economy, config, shopId, effectivePrice) };
  const gateway = new RestoringCustomerReservationGateway(new ShopEconomyCustomerGateway(economy, effectivePrice));
  const customerSimulation = stage("customerSimulation", () => {
    const simulation = new SaveCompatibleCustomerStoreSimulation({
      shopId: economy.shopId,
      archetypes: config.getCustomerArchetypes(),
      spawnRules: config.getCustomerSpawnRules(),
      route: dynamicRoute,
      ...(snapshot.customerSimulation.schemaVersion>=3?{crowdMode:"crowd-v1" as const}:{}),
      ...(snapshot.customerSimulation.schemaVersion===4?{foodMode:"prepared-food-v1" as const}:{}),
      knownCategoryIds: config.getCategories().map((category) => category.id),
      knownItemIds: config.getItems().map((item) => item.id),
      knownContainerIds: config.getShop(economy.shopId).shelfContainerIds,
    }, {
      nextUint32: () => session.nextRandomUint32(),
      nextFloat: () => session.nextRandomFloat(),
      snapshot: () => session.getSnapshot().random,
    }, customerQuery, gateway, startAbsMinute, demandPolicy);
    gateway.beginRestore();
    try {
      simulation.restoreSnapshot(snapshot.customerSimulation);
    } finally {
      gateway.endRestore();
    }
    if(storeEnvironment)simulation.setExperiencePolicy({observeComfortAt:position=>storeEnvironment.observeComfortAt(position),scoreAdjustment:(_c,reason,comfort)=>reason===null?comfort:0});
    return simulation;
  });

  const endurance=snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_ENDURANCE||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_EQUIPMENT_GROWTH||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_BACKROOM||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_BACKROOM_REST||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_DAILY_OPERATIONS||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_PROCUREMENT||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_FLEXIBLE_BACKROOM;
  const employment=snapshot.employment?stage("employment",()=>{const s=new EmploymentService(economy,config.getFinanceRules(),createEmploymentCandidates(config,endurance),startAbsMinute,endurance?"endurance-v1":undefined,(snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_BACKROOM_REST||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_FLEXIBLE_BACKROOM));s.restoreSnapshot(snapshot.employment);if(endurance)s.restoreEndurance(snapshot.employeeEndurance);return s;}):undefined;
  const scheduled=endurance||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_SCHEDULED_WORK;
  const soloMode=scheduled||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_SOLO_START;
  const manualMode=soloMode||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_MANUAL_WORK;
  const manualWork=manualMode?stage("workClaims",()=>{
    if(!employment)throw Error("MANUAL_WORK_REQUIRES_EMPLOYMENT");
    const m=new ManualWorkRuntime(economy,config,session,navigation,storeLayout,employment.getContracts().filter(c=>c.status!=="resigned").map(c=>c.employeeId),startAbsMinute,scheduled?"scheduled-work-v1":undefined);
    navigation.setRegionOverride("scene_shop",buildStoreShopRegion(config,storeLayout));
    if(m.scheduler)m.scheduler.restoreSnapshot(snapshot.workScheduler);else m.claims.restoreSnapshot(snapshot.workClaims,startAbsMinute);
    return m;
  }):undefined;
  const checkoutService = stage("checkout", () => {
    const service = new CheckoutService(economy,customerSimulation,config,config.getCheckoutRules(),undefined,employment?(id,role)=>employment.speedBps(id,role):undefined,!!manualWork,manualWork?(id,minute)=>manualWork.canEnterCheckout(id,minute):undefined);
    service.restoreSnapshot(snapshot.checkout);
    return service;
  });
  const consultationService = stage("consultation", () => {
    const service = new CustomerConsultationService(economy, config, customerSimulation, economy.shopId, startAbsMinute, effectivePrice);
    service.restoreSnapshot(snapshot.consultation);
    return service;
  });
  const foodBridge=snapshot.preparedFood?new PreparedFoodRuntimeBridge(storeLayout,customerSimulation):undefined;
  if(soloMode)consultationService.enablePhysicalConsultation(storeLayout);
  const employeeAutomation = soloMode?null:stage("employee", () => {
    if(!snapshot.employee)throw Error("MISSING_LEGACY_EMPLOYEE");
    const definition = config.getEmployees()[0];
    if (definition === undefined) throw new Error("EMPLOYEE_CONFIG_MISSING");
    const automation = new EmployeeAutomation(economy, config, customerSimulation, checkoutService, definition, startAbsMinute, consultationService,snapshot.employee.schemaVersion===2?storeLayout:undefined,employment,foodBridge?.cookPort,manualWork?.employeeLane);
    automation.restoreSnapshot(snapshot.employee, false);
    return automation;
  });
  const employeeRoster=snapshot.employeeRoster&&employment?stage("employeeRoster",()=>{const roster=new EmployeeWorkRoster(employeeAutomation,employment,economy,config,customerSimulation,checkoutService,consultationService,storeLayout,2,foodBridge?.cookPort,manualWork?.employeeLane,soloMode?startAbsMinute:undefined);roster.restoreSnapshot(snapshot.employeeRoster);return roster;}):undefined;
  if(manualWork&&employeeRoster){
    manualWork.attachCheckout(checkoutService,employeeRoster);
    if(soloMode)manualWork.bindSoloConsultations(consultationService);
    if(snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_PROCUREMENT||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_FLEXIBLE_BACKROOM)stage("workClaims",()=>manualWork.enableProcurement(id=>worldEvents.isSupplierAvailable(id),snapshot.procurement));
    stage("playerWork",()=>{manualWork.playerWork.restoreSnapshot(snapshot.playerWork,true);manualWork.assertCrossDomain(employeeRoster.getAutomations().map(e=>e.exportSnapshot()),startAbsMinute);});
  }
  if(foodBridge&&employeeRoster)foodBridge.attachRoster(employeeRoster);
  const preparedFood=foodBridge?stage("preparedFood",()=>foodBridge.create(config,economy,startAbsMinute,snapshot.preparedFood)):undefined;
  const operatingFinance = stage("finance", () => {
    const finance = new OperatingFinance(economy, config.getFinanceRules(), startAbsMinute,employment);
    finance.restoreSnapshot(snapshot.finance);
    return finance;
  });
  // TASK-015D：营业状态独立于暂停令牌/时钟；仅恢复 open/closing/closed 意图。
  const shopOperation = stage("shopOperation", () => ShopOperationService.restore(snapshot.shopOperation));

  return { session, navigation, economy, customerSimulation, checkoutService, legacyEmployeeAutomation:employeeAutomation, operatingFinance, consultationService, worldEvents, weather, storeLayout, weatherBusinessRules, shopOperation,...(employment?{employment}:{}),...(employeeRoster?{employeeRoster}:{}),...(storeEnvironment?{storeEnvironment}:{}),...(preparedFood?{preparedFood}:{}),...(foodBridge?{foodBridge}:{}),...(manualWork?{manualWork}:{}) };
}
