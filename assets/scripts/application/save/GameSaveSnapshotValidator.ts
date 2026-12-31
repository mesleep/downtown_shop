import { FIRST_SALE, withFirstSaleConfig } from "../../domain/config/FlexibleBackroomConfig";
import {withFlexibleBackroomConfig} from "../../domain/config/FlexibleBackroomConfig";
import {isFlexibleBackroom,readFlexibleBackroomPlan,resolveFlexibleBackroom} from "../../domain/layout/FlexibleBackroomProfile";
import {withProcurementConfig} from "../../domain/config/ProcurementConfig";
import {withBackroomRestConfig} from "../../domain/config/BackroomLayoutConfig";
import {isControlledBackroomRest,restMarker} from "../../domain/layout/BackroomRestControlledProfile";
import {withBackroomLayoutConfig} from "../../domain/config/BackroomLayoutConfig";
import {BACKROOM_MARKER,isControlledBackroom,matchesControlledBackroomFloor} from "../../domain/layout/BackroomControlledProfile";
import {DAILY_OPERATIONS_MARKER} from "../../domain/shop/ShopOperation";
import {withEquipmentGrowthConfig,withDailyOperationsConfig} from "../../domain/config/ConfigValidator";
import { withPreparedFoodConfig } from "../../domain/prepared-food/PreparedFoodCatalog";
import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { StoreLayoutDiagnostic } from "../../domain/layout/StoreLayoutTypes";
import { resolveProfiledShopDefinition, isMarkedCoarseShopLayout, deriveCrowdShopDefinition } from "../../domain/layout/CoarseShopSpace";
import { buildShopRuntimeRegion } from "../layout/StoreRuntimeRegion";
import type { StoreLayoutSnapshot } from "../../domain/layout/StoreLayoutTypes";
import { resolveStoreLayoutSectionForSave } from "../layout/StoreLayoutService";
import { canonicalJson, computeConfigFingerprint } from "./ConfigFingerprint";
import {
  migrateGameSaveV1ToV5,
  migrateGameSaveV2ToV5,
  migrateGameSaveV3ToV5,
  migrateGameSaveV4ToV5,
} from "./GameSaveMigrations";
import { GameSaveValidationError } from "./GameSaveErrors";
import {
  describeValue,
  GAME_SAVE_SCHEMA_VERSION,
  GAME_SAVE_SCHEMA_VERSION_COARSE,
  GAME_SAVE_SCHEMA_VERSION_PHYSICAL_EMPLOYEE,
  GAME_SAVE_SCHEMA_VERSION_CROWD, GAME_SAVE_SCHEMA_VERSION_MANAGEMENT, GAME_SAVE_SCHEMA_VERSION_PREPARED_FOOD, GAME_SAVE_SCHEMA_VERSION_MANUAL_WORK, GAME_SAVE_SCHEMA_VERSION_SOLO_START,GAME_SAVE_SCHEMA_VERSION_SCHEDULED_WORK,GAME_SAVE_SCHEMA_VERSION_ENDURANCE,GAME_SAVE_SCHEMA_VERSION_EQUIPMENT_GROWTH,GAME_SAVE_SCHEMA_VERSION_BACKROOM,GAME_SAVE_SCHEMA_VERSION_BACKROOM_REST,GAME_SAVE_SCHEMA_VERSION_DAILY_OPERATIONS,GAME_SAVE_SCHEMA_VERSION_PROCUREMENT,GAME_SAVE_SCHEMA_VERSION_FLEXIBLE_BACKROOM,
  GAME_SAVE_SCHEMA_VERSION_V2,
  GAME_SAVE_SCHEMA_VERSION_V3,
  GAME_SAVE_SCHEMA_VERSION_V4,
  GAME_SAVE_SCHEMA_VERSION_V5,
  LEGACY_GAME_SAVE_SCHEMA_VERSION,
  isPlainRecord,
  isValidIsoUtcTimestamp,
  isValidSaveId,
  UI_SEQUENCE_FIELDS,
  validateUiSequences,
  type GameSaveSections,
  type GameSaveSnapshot,
  type UiSequencesSnapshot,
} from "./GameSaveSnapshot";
import {
  captureGameSaveSections,
  createRestoredSaveComponents,
  GameSaveRestoreStageError,
  type RestoredSaveComponents,
} from "./GameSaveService";

export { GameSaveValidationError } from "./GameSaveErrors";
export type { GameSaveValidationErrorCode } from "./GameSaveErrors";
export { validateUiSequences } from "./GameSaveSnapshot";
export { computeConfigFingerprint } from "./ConfigFingerprint";

const SECTION_KEYS = [
  "session",
  "navigation",
  "economy",
  "customerSimulation",
  "checkout",
  "employee",
  "finance",
  "consultation",
  "worldEvents",
  "weather",
  "layout",
  "shopOperation",
] as const;
const MANAGEMENT_SECTIONS=["employment","employeeRoster","storeEnvironment"] as const;
type SectionKey = (typeof SECTION_KEYS)[number]|(typeof MANAGEMENT_SECTIONS)[number]|"preparedFood"|"playerWork"|"workClaims"|"workScheduler"|"employeeEndurance"|"backroom"|"backroomRest"|"dailyOperations"|"procurement"|"flexibleBackroom";
const LAYOUT_SECTION_KEY = "layout" as const;
/** v5 必填根字段：除 layout 外的全部 section + 元数据。layout 缺失/非法走默认布局回退 + 诊断。 */
const ROOT_REQUIRED_KEYS: readonly string[] = [
  "schemaVersion", "saveId", "contentVersion", "configFingerprint", "savedAt",
  ...SECTION_KEYS.filter((key) => key !== LAYOUT_SECTION_KEY),
];
const ROOT_OPTIONAL_KEYS: readonly string[] = ["uiSequences", LAYOUT_SECTION_KEY];
/** v5 及更早档不含 shopOperation；读入后统一补 {schemaVersion:1,state:"open"} 并升为 v6。 */
const V5_REQUIRED_KEYS: readonly string[] = ROOT_REQUIRED_KEYS.filter((key) => key !== "shopOperation");
function withDefaultShopOperation(raw: Record<string, unknown>): Record<string, unknown> {
  // 旧档默认 open；若调用方提供的旧档已带 shopOperation（迁移再校验/测试夹具），保留并由下方严格校验。
  return { ...raw, schemaVersion: GAME_SAVE_SCHEMA_VERSION, shopOperation: raw.shopOperation ?? { schemaVersion: 1, state: "open" } };
}
/** v1/v2/v3 旧档根字段：只允许 uiSequences / shopOperation（待严格校验）可选；其它新 section 偷带一律拒绝。 */
const LEGACY_OPTIONAL_KEYS: readonly string[] = ["uiSequences", "shopOperation"];
const DIRECTIONS = ["up", "down", "left", "right", "up_left", "up_right", "down_left", "down_right"] as const;
const POSITION_EPSILON = 1e-6;

function fail(code: GameSaveValidationError["code"], path: string, detail: string): never {
  throw new GameSaveValidationError(code, path, detail);
}

function absMinute(time: { readonly dayIndex: number; readonly minuteOfDay: number }): number {
  return time.dayIndex * 1440 + time.minuteOfDay;
}

function errorDetail(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Semantic navigation validation beyond shape: the region must exist in the current config,
 * the player must be inside walkable bounds and outside obstacles, and facing must be known.
 * Matches the region collision extents used by WorldNavigation (touching an obstacle is legal).
 */
function validateNavigationSection(raw: unknown, config: GameConfigRegistry, layout?:StoreLayoutSnapshot,crowd=false, flexiblePlan?:unknown): void {
  if (!isPlainRecord(raw)) fail("INVALID_SAVE_SECTION", "$.navigation", "navigation must be an object.");
  if (typeof raw.regionId !== "string" || raw.regionId.trim() === "") {
    fail("INVALID_SAVE_SECTION", "$.navigation.regionId", "navigation.regionId must be a non-empty string.");
  }
  const regionId = raw.regionId;
  let region;
  try {
    region = config.getRegion(regionId);
    if (regionId==="scene_shop" && layout?.roomProfile === "coarse80-v1"){
      let definition=crowd?deriveCrowdShopDefinition(config.getStoreLayout()):resolveProfiledShopDefinition(layout,config.getStoreLayout());
      if(flexiblePlan!==undefined){const proof=resolveFlexibleBackroom(layout,definition,flexiblePlan);if(!proof.ok)throw Error("invalid warehouse geometry");definition=proof.physicalDefinition;}
      region=buildShopRuntimeRegion(region,layout,definition);
    }
  } catch {
    fail("INVALID_SAVE_SECTION", "$.navigation.regionId", `navigation references region "${regionId}" which is not in the current config.`);
  }
  const position = raw.position;
  if (!isPlainRecord(position) || typeof position.x !== "number" || typeof position.y !== "number" || !Number.isFinite(position.x) || !Number.isFinite(position.y)) {
    fail("INVALID_SAVE_SECTION", "$.navigation.position", "navigation.position must contain finite x and y numbers.");
  }
  if (typeof raw.facing !== "string" || !(DIRECTIONS as readonly string[]).includes(raw.facing)) {
    fail("INVALID_SAVE_SECTION", "$.navigation.facing", `navigation.facing must be one of ${DIRECTIONS.join(", ")}.`);
  }
  const x = position.x;
  const y = position.y;
  const width = region.gridWidth * region.tileSize;
  const height = region.gridHeight * region.tileSize;
  const { halfWidth, halfHeight } = region.collision;
  if (x < halfWidth - POSITION_EPSILON || x > width - halfWidth + POSITION_EPSILON
    || y < halfHeight - POSITION_EPSILON || y > height - halfHeight + POSITION_EPSILON) {
    fail("INVALID_SAVE_SECTION", "$.navigation.position", `navigation position (${x}, ${y}) is outside the walkable bounds of region ${regionId}.`);
  }
  for (const obstacle of region.obstacles) {
    if (x + halfWidth > obstacle.x + POSITION_EPSILON && x - halfWidth < obstacle.x + obstacle.width - POSITION_EPSILON
      && y + halfHeight > obstacle.y + POSITION_EPSILON && y - halfHeight < obstacle.y + obstacle.height - POSITION_EPSILON) {
      fail("INVALID_SAVE_SECTION", "$.navigation.position", `navigation position (${x}, ${y}) overlaps obstacle ${regionId}.${obstacle.id}.`);
    }
  }
}

function firstDifference(expected: unknown, actual: unknown, path: string): string | null {
  if (Object.is(expected, actual)) return null;
  if (Array.isArray(expected) && Array.isArray(actual)) {
    if (expected.length !== actual.length) return `${path}.length: snapshot has ${expected.length}, restored state has ${actual.length}`;
    for (let index = 0; index < expected.length; index += 1) {
      const difference = firstDifference(expected[index], actual[index], `${path}[${index}]`);
      if (difference !== null) return difference;
    }
    return null;
  }
  if (isPlainRecord(expected) && isPlainRecord(actual)) {
    const keys = Array.from(new Set([...Object.keys(expected), ...Object.keys(actual)])).sort();
    for (const key of keys) {
      if (!Object.prototype.hasOwnProperty.call(expected, key)) {
        return `${path}.${key}: unexpected field in restored state (${describeValue(actual[key])})`;
      }
      if (!Object.prototype.hasOwnProperty.call(actual, key)) {
        return `${path}.${key}: missing from restored state (snapshot has ${describeValue(expected[key])})`;
      }
      const difference = firstDifference(expected[key], actual[key], `${path}.${key}`);
      if (difference !== null) return difference;
    }
    return null;
  }
  return `${path}: snapshot has ${describeValue(expected)}, restored state has ${describeValue(actual)}`;
}

/**
 * Every section must round-trip exactly through its strict restore/export pair. This catches
 * unknown nested fields (never silently dropped), normalizations accepted by a subsystem
 * validator, and fields that would be lost on the next save.
 */
function assertSectionRoundTrips(section: SectionKey, rawSection: unknown, restoredSection: unknown): void {
  if (canonicalJson(rawSection) === canonicalJson(restoredSection)) return;
  const difference = firstDifference(rawSection, restoredSection, `$.${section}`) ?? `$.${section}`;
  fail(
    "INVALID_SAVE_SECTION",
    `$.${section}`,
    `${section} snapshot does not round-trip through strict restore: ${difference}. Unknown, missing or normalized data is rejected rather than silently dropped.`,
  );
}

/** Builds restored components from an ALREADY shape-checked snapshot and maps failures to readable paths. */
function restoreComponentsOrFail(snapshot: GameSaveSnapshot, config: GameConfigRegistry, weatherRulesRaw?: unknown): RestoredSaveComponents {
  try {
    return createRestoredSaveComponents(snapshot, config, undefined, weatherRulesRaw);
  } catch (error: unknown) {
    if (error instanceof GameSaveRestoreStageError) {
      fail("INVALID_SAVE_SECTION", `$.${error.section}`, `${error.section} snapshot failed strict restore: ${errorDetail(error.originalError)}`);
    }
    fail("INVALID_SAVE_SECTION", "$", `Restored state could not be constructed: ${errorDetail(error)}`);
  }
}

function validateCrossDomain(snapshot: GameSaveSnapshot, components: RestoredSaveComponents, config: GameConfigRegistry): void {
  const cross = (path: string, detail: string): never => fail("SAVE_CROSS_DOMAIN_INCONSISTENT", path, detail);

  // ---- TASK-015D：closed 存档必须已排空；不静默删除/重置顾客、订单、预留或收银 -----------------
  if (snapshot.shopOperation.state === "closed") {
    const drain = {
      activeCustomers: components.customerSimulation.getActiveCustomers().length,
      queueLength: components.customerSimulation.getQueueEntries().length,
      checkoutActive: components.checkoutService.getView().busy,
      reservedOrders: components.economy.getOrders().filter((o) => o.status === "reserved").length,
      servingOrders: components.economy.getOrders().filter((o) => o.status === "serving").length,
      pendingConsultations: components.consultationService.getPendingCount(),
    };
    const dirty = Object.entries(drain).filter(([, value]) => (typeof value === "boolean" ? value : value > 0));
    if (dirty.length > 0) {
      cross("$.shopOperation.state", `closed save must be fully drained; found ${dirty.map(([key, value]) => `${key}=${String(value)}`).join(", ")}. Refusing to silently drop guests/orders/reservations.`);
    }
  }

  // ---- Session/config/time alignment ------------------------------------------------------
  const balance = config.getBalance();
  const now = absMinute(snapshot.session.clock.time);
  const initialAbs = absMinute(balance.initialTime);
  if (now < initialAbs) cross("$.session.clock.time", `Session current minute ${now} is before the configured initial minute ${initialAbs}.`);
  if (canonicalJson(snapshot.session.config.calendar) !== canonicalJson(balance.calendar)) {
    cross("$.session.config.calendar", "Session calendar config does not match the current config's balance.calendar.");
  }
  if (snapshot.session.config.timeSpeed.realMillisecondsPerGameMinute !== balance.realMillisecondsPerGameMinute) {
    cross("$.session.config.timeSpeed.realMillisecondsPerGameMinute", `Session time speed ${snapshot.session.config.timeSpeed.realMillisecondsPerGameMinute} does not match current config ${balance.realMillisecondsPerGameMinute}.`);
  }
  const processedMinutes: readonly (readonly [string, number])[] = [
    ["$.customerSimulation.lastProcessedMinute", snapshot.customerSimulation.lastProcessedMinute],
    ["$.consultation.lastProcessedMinute", snapshot.consultation.lastProcessedMinute],
    ...(snapshot.employee?[["$.employee.lastProcessedMinute", snapshot.employee.lastProcessedMinute] as const]:[]),
    ...(snapshot.employeeRoster?.schemaVersion===2?[["$.employeeRoster.lastProcessedMinute",snapshot.employeeRoster.lastProcessedMinute] as const]:[]),
    ["$.checkout.currentMinute", snapshot.checkout.currentMinute],
    ["$.finance.lastProcessedMinute", snapshot.finance.lastProcessedMinute],
    ["$.worldEvents.lastProcessedMinute", snapshot.worldEvents.lastProcessedMinute],
    ["$.weather.lastProcessedMinute", snapshot.weather.lastProcessedMinute],
  ];
  for (const [path, value] of processedMinutes) {
    if (value !== now) {
      cross(path, `${path.slice(2)} is ${value} but the session clock minute is ${now}. A unified save must be captured after all time-based services advanced to the same minute; refusing a partially advanced snapshot.`);
    }
  }
  for (let index = 0; index < snapshot.economy.ledger.length; index += 1) {
    const entry = snapshot.economy.ledger[index]!;
    const entryMinute = absMinute(entry.gameTime);
    if (entryMinute < initialAbs || entryMinute > now) {
      cross(`$.economy.ledger[${index}].gameTime`, `Ledger entry time ${entryMinute} is outside the valid range ${initialAbs}..${now}.`);
    }
  }

  // ---- Customer simulation statistics / reservation links --------------------------------
  const stats = snapshot.customerSimulation.statistics;
  const activeCustomers = snapshot.customerSimulation.active;
  const leftTotal = Object.values(stats.leftByReason).reduce((sum, count) => sum + count, 0);
  if (stats.arrivals !== snapshot.customerSimulation.nextCustomerSequence - 1) {
    cross("$.customerSimulation.statistics.arrivals", `statistics.arrivals ${stats.arrivals} must equal nextCustomerSequence - 1 (${snapshot.customerSimulation.nextCustomerSequence - 1}).`);
  }
  // A served customer stays in `active` as `status: "leaving"` for a while after `served`
  // was already incremented; likewise a left customer's exit walk is still active. Only
  // customers that have not yet reached a terminal outcome are uncounted.
  const activeInProgress = activeCustomers.filter((customer) => customer.status !== "leaving"&&!customer.foodJourney?.mealPaid).length;
  if (stats.arrivals !== stats.served + leftTotal + activeInProgress) {
    cross("$.customerSimulation.statistics", `arrivals ${stats.arrivals} must equal served ${stats.served} + left ${leftTotal} + active customers still in progress ${activeInProgress}.`);
  }
  const addonSaleCount=snapshot.economy.orders.filter(order=>order.status==="completed"&&order.orderId.startsWith("food_addon_")).length;
  if (stats.served !== snapshot.checkout.completedCount-addonSaleCount) {
    cross("$.checkout.completedCount", `checkout.completedCount ${snapshot.checkout.completedCount} must equal customerSimulation.statistics.served ${stats.served}.`);
  }
  const orders = snapshot.economy.orders;
  const activeById = new Map(activeCustomers.map((customer) => [customer.id, customer]));
  const completedStoreOrders = orders.filter((order) => order.status === "completed" && order.customerId.startsWith("customer_"));
  if (completedStoreOrders.length !== snapshot.checkout.completedCount) {
    cross("$.checkout.completedCount", `checkout.completedCount ${snapshot.checkout.completedCount} must equal the number of completed store-customer orders (${completedStoreOrders.length}).`);
  }
  const servingOrders = orders.filter((order) => order.status === "serving");
  const activeCheckout = snapshot.checkout.active;
  if (activeCheckout === null) {
    if (servingOrders.length > 0) {
      cross("$.checkout.active", `Economy has serving order(s) ${servingOrders.map((order) => order.orderId).join(", ")} but checkout.active is null.`);
    }
  } else if (servingOrders.length !== 1 || servingOrders[0]!.orderId !== activeCheckout.orderId) {
    cross("$.checkout.active", `checkout.active must be the only serving order in the economy; serving orders are [${servingOrders.map((order) => order.orderId).join(", ")}].`);
  }
  for (let index = 0; index < orders.length; index += 1) {
    const order = orders[index]!;
    if (!order.customerId.startsWith("customer_")) continue;
    if (order.status === "reserved") {
      const customer = activeById.get(order.customerId);
      if (customer === undefined || customer.orderId !== order.orderId || (customer.status !== "walking_to_queue" && customer.status !== "queued" && !(snapshot.preparedFood&&customer.status==="waiting_for_food"&&customer.foodJourney))) {
        cross(`$.economy.orders[${index}]`, `Reserved store-customer order ${order.orderId} has no matching active customer link (walking_to_queue/queued).`);
      }
    } else if (order.status === "serving") {
      const customer = activeById.get(order.customerId);
      if (customer === undefined || customer.orderId !== order.orderId || customer.status !== "queued") {
        cross(`$.economy.orders[${index}]`, `Serving order ${order.orderId} must belong to the queued active checkout customer ${order.customerId}.`);
      }
    }
  }

  // ---- Checkout result/first-sale consistency with the sale ledger -----------------------
  const saleEntries = snapshot.economy.ledger.filter((entry) => entry.type === "sale");
  const saleDetails: { readonly orderId: string; readonly isStoreCustomer: boolean }[] = [];
  for (const entry of saleEntries) {
    if (!entry.transactionId.startsWith("sale:")) {
      cross("$.economy.ledger", `Sale ledger entry ${entry.entryId} has unexpected transaction id ${entry.transactionId}.`);
    }
    const orderId = entry.transactionId.slice("sale:".length);
    const order = components.economy.getOrder(orderId);
    saleDetails.push({ orderId, isStoreCustomer: order !== null && order.status === "completed" && order.customerId.startsWith("customer_") });
  }
  const storeSaleDetails = saleDetails.filter((detail) => detail.isStoreCustomer);
  if (storeSaleDetails.length !== snapshot.checkout.completedCount) {
    cross("$.checkout.completedCount", `checkout.completedCount ${snapshot.checkout.completedCount} must equal completed store-customer sales in the ledger (${storeSaleDetails.length}).`);
  }
  const lastResult = snapshot.checkout.lastResult;
  if (snapshot.checkout.completedCount > 0) {
    const lastStoreSale = storeSaleDetails[storeSaleDetails.length - 1];
    if (lastResult === null || lastStoreSale === undefined || lastResult.orderId !== lastStoreSale.orderId) {
      cross("$.checkout.lastResult", `lastResult.orderId must be the most recent completed store-customer sale (${lastStoreSale?.orderId ?? "none"}).`);
    }
    const lastSaleEntry = saleEntries.find((entry) => entry.transactionId === `sale:${lastStoreSale!.orderId}`);
    if (lastSaleEntry === undefined || lastResult === null || absMinute(lastSaleEntry.gameTime) !== lastResult.completedAtMinute) {
      cross("$.checkout.lastResult.completedAtMinute", "lastResult.completedAtMinute must match the sale ledger game time of its order.");
    }
  } else if (lastResult !== null) {
    cross("$.checkout.lastResult", "lastResult must be null when completedCount is 0.");
  }
  const expectedFirstSale = storeSaleDetails.length > 0 && saleDetails[0] !== undefined && saleDetails[0].isStoreCustomer;
  if (snapshot.checkout.firstSale !== expectedFirstSale) {
    cross("$.checkout.firstSale", `firstSale ${String(snapshot.checkout.firstSale)} is inconsistent with the sale ledger (expected ${String(expectedFirstSale)}: the very first sale must be a store-customer checkout sale for firstSale to be true).`);
  }

  if(snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_EQUIPMENT_GROWTH||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_BACKROOM||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_BACKROOM_REST||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_DAILY_OPERATIONS||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_PROCUREMENT||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_FLEXIBLE_BACKROOM){
    const active=snapshot.checkout.active;
    if(active&&snapshot.economy.transactions.some(t=>t.type==="equipment_purchase"&&absMinute(t.gameTime)>active.startedAtMinute))cross("$.checkout.active","Equipment cannot be installed during an active checkout.");
  }
  // ---- Employee operator / restock sequence consistency ----------------------------------
  const solo=snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_SOLO_START||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_SCHEDULED_WORK||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_ENDURANCE||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_EQUIPMENT_GROWTH||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_BACKROOM||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_BACKROOM_REST||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_DAILY_OPERATIONS||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_PROCUREMENT||snapshot.schemaVersion===GAME_SAVE_SCHEMA_VERSION_FLEXIBLE_BACKROOM;
  const employees=snapshot.employeeRoster?.schemaVersion===2?snapshot.employeeRoster.workers:
    [...(snapshot.employee?[snapshot.employee]:[]),...(snapshot.employeeRoster?.schemaVersion===1?snapshot.employeeRoster.additional:[])];
  const operatorId = snapshot.checkout.occupiedBy;
  if (operatorId !== null && operatorId !== "player" && !employees.some(e=>e.employeeId===operatorId)) {
    cross("$.checkout.occupiedBy", `Checkout operator "${operatorId}" is neither "player" nor an actual employee.`);
  }
  const checkoutEmployee=employees.find(e=>e.employeeId===operatorId);
  if (checkoutEmployee && (checkoutEmployee.task !== "cashier" || !checkoutEmployee.onDuty || (checkoutEmployee.schemaVersion===2&&checkoutEmployee.work?.phase!=="cashier_ready"))) {
    cross("$.checkout.occupiedBy", `Employee ${checkoutEmployee.employeeId} occupies the checkout station but is not an on-duty cashier.`);
  }
  for(const employee of employees){
    const path=employee===snapshot.employee?"$.employee.nextRestockSequence":"$.employeeRoster.workers.nextRestockSequence";
    const prefix=`transfer:employee_${employee.employeeId}_`;
    let maxUsed=0;
    for(const transaction of snapshot.economy.transactions){
      if(transaction.type!=="transfer"||!transaction.transactionId.startsWith(prefix))continue;
      const suffix=transaction.transactionId.slice(prefix.length),match=/^(\d+):transfer:\d+$/.exec(suffix);
      if(!match)cross(path,`Unexpected employee restock transaction id ${transaction.transactionId}; expected ${prefix}<sequence>:transfer:<index>.`);
      maxUsed=Math.max(maxUsed,Number(match![1]));
    }
    if(employee.nextRestockSequence<=maxUsed)cross(path,`nextRestockSequence ${employee.nextRestockSequence} must be greater than the highest already-used employee restock sequence ${maxUsed}.`);
  }
  if(solo){
    const contracts=snapshot.employment?.contracts??[];
    if(employees.some(e=>e.lastProcessedMinute!==now||!contracts.some(c=>c.employeeId===e.employeeId))||contracts.some(c=>!employees.some(e=>e.employeeId===c.employeeId)))cross("$.employeeRoster","Real worker and contract identities/clocks must match.");
    for(const r of snapshot.consultation.requests)if(r.answeredBy!==null&&r.answeredBy!=="player"&&!contracts.some(c=>c.employeeId===r.answeredBy&&r.answeredAtMinute!==null&&c.hiredAtMinute<=r.answeredAtMinute&&(c.resignedAtMinute===null||r.answeredAtMinute<=c.resignedAtMinute)))cross("$.consultation.requests","Answer references a nonexistent employee at the answer minute.");
    for(const v of snapshot.preparedFood?.visits??[])if(v.workerId!==null&&!employees.some(e=>e.employeeId===v.workerId&&e.onDuty&&e.task==="cook"&&e.work?.phase==="cook_ready"&&e.work.targetStationId===v.stationId))cross("$.preparedFood.visits","Cooking needs an actual on-duty cook at its station.");
  }

  // ---- Finance bills vs expense transactions / ledger ------------------------------------
  const finance = snapshot.finance;
  const financeRules = config.getFinanceRules();
  const initialDay = Math.floor(initialAbs / 1440);
  const lastBillDay = Math.floor(finance.lastProcessedMinute / 1440);
  const expectedBillKeys = new Set<string>();
  for (let day = financeRules.firstBillDayIndex; day <= lastBillDay; day += 1) {
    // OperatingFinance's constructor does not create bills; the very first advanceTo does.
    // A snapshot taken at the untouched initial minute may therefore have none for the initial day.
    if (finance.lastProcessedMinute === initialAbs && day === initialDay) continue;
    if(!snapshot.employment)expectedBillKeys.add(`wage:${day}`);
    expectedBillKeys.add(`rent:${day}`);
  }
  const expenseTxByBillId = new Map<string, { readonly category: string; readonly amountCents: number }>();
  for (const transaction of snapshot.economy.transactions) {
    if (transaction.type === "expense") expenseTxByBillId.set(transaction.expenseId, { category: transaction.category, amountCents: transaction.amountCents });
  }
  const expenseLedgerByBillId = new Map<string, { readonly paidMinute: number; readonly operatingExpenseCents: number }>();
  for (const entry of snapshot.economy.ledger) {
    if (entry.type !== "expense" || !entry.transactionId.startsWith("expense:")) continue;
    expenseLedgerByBillId.set(entry.transactionId.slice("expense:".length), {
      paidMinute: absMinute(entry.gameTime), operatingExpenseCents: entry.operatingExpenseCents,
    });
  }
  const seenBillKeys = new Set<string>();
  for (let index = 0; index < finance.bills.length; index += 1) {
    const bill = finance.bills[index]!;
    const day = Math.floor(bill.dueAtMinute / 1440);
    const expectedDueMinute = day * 1440 + (bill.kind === "wage" ? financeRules.wageDueMinuteOfDay : financeRules.rentDueMinuteOfDay);
    const expectedAmount = bill.kind === "wage" ? financeRules.employeeDailyWageCents : financeRules.dailyRentCents;
    if (bill.dueAtMinute !== expectedDueMinute) {
      cross(`$.finance.bills[${index}].dueAtMinute`, `Bill ${bill.billId} due minute ${bill.dueAtMinute} does not match configured ${bill.kind} due minute ${expectedDueMinute}.`);
    }
    if (bill.amountCents !== expectedAmount) {
      cross(`$.finance.bills[${index}].amountCents`, `Bill ${bill.billId} amount ${bill.amountCents} does not match configured ${bill.kind} amount ${expectedAmount}.`);
    }
    if (bill.graceUntilMinute !== bill.dueAtMinute + financeRules.graceMinutes) {
      cross(`$.finance.bills[${index}].graceUntilMinute`, `Bill ${bill.billId} grace end does not match dueAtMinute + graceMinutes.`);
    }
    const key = `${bill.kind}:${day}`;
    if (seenBillKeys.has(key)) cross(`$.finance.bills[${index}]`, `Duplicate ${bill.kind} bill for day ${day}.`);
    seenBillKeys.add(key);
    if (!expectedBillKeys.has(key)) {
      cross(`$.finance.bills[${index}]`, `Bill ${bill.billId} covers day ${day}, outside the expected billing range.`);
    }
    const transaction = expenseTxByBillId.get(bill.billId);
    const ledgerEntry = expenseLedgerByBillId.get(bill.billId);
    if (bill.status === "paid") {
      const paidAtMinute = bill.paidAtMinute;
      if (transaction === undefined || ledgerEntry === undefined || paidAtMinute === null) {
        cross(`$.finance.bills[${index}]`, `Paid bill ${bill.billId} is missing its expense transaction or ledger entry.`);
        continue;
      }
      if (transaction.category !== bill.kind || transaction.amountCents !== bill.amountCents) {
        cross(`$.finance.bills[${index}]`, `Paid bill ${bill.billId} does not match its expense transaction category/amount.`);
      }
      if (ledgerEntry.operatingExpenseCents !== bill.amountCents) {
        cross(`$.finance.bills[${index}]`, `Paid bill ${bill.billId} does not match its ledger operating expense amount.`);
      }
      if (ledgerEntry.paidMinute !== paidAtMinute) {
        cross(`$.finance.bills[${index}].paidAtMinute`, `Paid bill ${bill.billId} paidAtMinute must equal its expense ledger game time (${ledgerEntry.paidMinute}).`);
      }
      if (paidAtMinute > now) cross(`$.finance.bills[${index}].paidAtMinute`, `Bill ${bill.billId} is paid at a future minute ${paidAtMinute} > ${now}.`);
    } else {
      if (transaction !== undefined || ledgerEntry !== undefined) {
        cross(`$.finance.bills[${index}]`, `Unpaid ${bill.status} bill ${bill.billId} already has an expense transaction/ledger entry.`);
      }
      if (bill.status === "pending" && finance.lastProcessedMinute > bill.graceUntilMinute) {
        cross(`$.finance.bills[${index}].status`, `Bill ${bill.billId} is still pending after its grace end ${bill.graceUntilMinute} (processed minute ${finance.lastProcessedMinute}); it should be overdue.`);
      }
      if (bill.status === "overdue" && finance.lastProcessedMinute <= bill.graceUntilMinute) {
        cross(`$.finance.bills[${index}].status`, `Bill ${bill.billId} is overdue before its grace end ${bill.graceUntilMinute}.`);
      }
    }
  }
  for (const key of expectedBillKeys) {
    if (!seenBillKeys.has(key)) cross("$.finance.bills", `Missing expected ${key} bill for the configured billing range.`);
  }
  for (const [expenseId] of expenseTxByBillId) {
    const bill = [...finance.bills,...(snapshot.employment?.bills??[])].find((candidate) => candidate.billId === expenseId);
    if (bill === undefined || bill.status !== "paid") cross("$.finance.bills", `Expense transaction "${expenseId}" has no matching paid bill.`);
  }

  if(snapshot.preparedFood&&snapshot.preparedFood.minute!==now)cross("$.preparedFood.minute","Prepared food clock must match game minute.");
  if(snapshot.employment){
    if(snapshot.employment.lastProcessedMinute!==now)cross("$.employment.lastProcessedMinute","Employment clock must match game minute.");
    for(const bill of snapshot.employment.bills){const tx=expenseTxByBillId.get(bill.billId),row=expenseLedgerByBillId.get(bill.billId);if(bill.status==="paid"&&(!tx||!row||tx.category!=="wage"||tx.amountCents!==bill.amountCents||row.operatingExpenseCents!==bill.amountCents||row.paidMinute!==bill.paidAtMinute))cross("$.employment.bills","Paid wage must match real expense transaction and ledger."); if(bill.status!=="paid"&&(tx||row))cross("$.employment.bills","Unpaid wage must not have an expense transaction.");}
  }
  // ---- Consultation sequence/content sanity ----------------------------------------------
  if (snapshot.consultation.nextRequestSequence - 1 !== snapshot.consultation.requests.length) {
    cross("$.consultation.nextRequestSequence", `nextRequestSequence ${snapshot.consultation.nextRequestSequence} must equal requests.length + 1 (${snapshot.consultation.requests.length + 1}); request sequence gaps are not valid.`);
  }
}

function deriveUsedUiSequences(snapshot: GameSaveSnapshot): UiSequencesSnapshot {
  const used = { purchaseRequestSequence: 0, autoRestockSequence: 0, transferSequence: 0, trialOrderSequence: 0 };
  for (const transaction of snapshot.economy.transactions) {
    if (transaction.type === "purchase") {
      const match = /^purchase:ui_purchase_(\d+)$/.exec(transaction.transactionId);
      if (match !== null) used.purchaseRequestSequence = Math.max(used.purchaseRequestSequence, Number(match[1]));
    } else if (transaction.type === "transfer") {
      const autoRestock = /^transfer:ui_auto_restock_(\d+):transfer:\d+$/.exec(transaction.transactionId);
      if (autoRestock !== null) used.autoRestockSequence = Math.max(used.autoRestockSequence, Number(autoRestock[1]));
      const transfer = /^transfer:ui_transfer_(\d+)$/.exec(transaction.transactionId);
      if (transfer !== null) used.transferSequence = Math.max(used.transferSequence, Number(transfer[1]));
    }
  }
  for (const order of snapshot.economy.orders) {
    const match = /^trial_order_(\d+)$/.exec(order.orderId);
    if (match !== null) used.trialOrderSequence = Math.max(used.trialOrderSequence, Number(match[1]));
  }
  return used;
}

function validateUiSequenceCrossCheck(snapshot: GameSaveSnapshot, uiSequences: UiSequencesSnapshot | undefined): void {
  const used = deriveUsedUiSequences(snapshot);
  if (uiSequences === undefined) {
    const required = UI_SEQUENCE_FIELDS.filter((field) => used[field] > 0);
    if (required.length > 0) {
      fail(
        "INVALID_UI_SEQUENCES",
        "$.uiSequences",
        `uiSequences is required because the economy already contains UI-issued IDs (${required.map((field) => `${field}=${used[field]}`).join(", ")}). Omitting it would reset ShopUiController counters to 0 and reuse existing transaction/order IDs.`,
      );
    }
    return;
  }
  for (const field of UI_SEQUENCE_FIELDS) {
    if (uiSequences[field] < used[field]) {
      fail(
        "INVALID_UI_SEQUENCES",
        `$.uiSequences.${field}`,
        `${field} is ${uiSequences[field]} but the economy already uses UI-issued ID ordinal ${used[field]}; restoring it would reuse an existing ID.`,
      );
    }
  }
}

/**
 * Exact root-field checking: every required field must be present and nothing outside the
 * allowed set (particularly not newer sections) may sneak in. Legacy v1/v2/v3 inputs are checked
 * with only `uiSequences` optional; v4 inputs (and post-migration sources) allow `layout`.
 */
function assertRootFields(
  raw: Record<string, unknown>,
  required: readonly string[],
  optionalKeys: readonly string[],
  label: string,
): void {
  const allowed = new Set([...required, ...optionalKeys]);
  for (const key of required) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) fail("INVALID_SAVE_ROOT", `$.${key}`, `Required root field "${key}" is missing from the ${label} save.`);
  }
  for (const key of Object.keys(raw)) {
    if (!allowed.has(key)) fail("INVALID_SAVE_ROOT", `$.${key}`, `Unknown root field "${key}" in the ${label} save; refusing to silently drop data.`);
  }
}

/**
 * Full unified-save validation. Returns a detached pure-data copy of the snapshot.
 *
 * It (1) validates outer metadata/schema/content/fingerprint, (2) restores every section
 * through its own strict validator on throwaway services, (3) requires each section to
 * round-trip canonically, (4) checks cross-domain invariants (time alignment, customer/
 * reservation/serving/queue, checkout operator, employee restock sequence, finance vs
 * expense ledger, weather/clock alignment, UI counters) and (5) refuses incompatible Alpha
 * or unknown fields.
 *
 * `weatherRulesRaw` optionally supplies the weather rules resource (default: builtin mirror,
 * identical to the resource). It must be the same rule set the runtime was created with,
 * because the weather forecast is re-derived and compared against it.
 */
/** TASK-011A：可选校验上下文（不影响返回快照；仅用于收集布局回退诊断）。 */
export interface ValidateGameSaveOptions {
  /** 布局缺失/非法回退默认布局、或旧档迁移补默认布局时调用；每份快照最多一条。 */
  readonly onLayoutDiagnostic?: (diagnostic: StoreLayoutDiagnostic) => void;
}

/**
 * Full unified-save validation. Returns a detached pure-data copy of the snapshot.
 *
 * It (1) validates outer metadata/schema/content/fingerprint, (2) restores every section
 * through its own strict validator on throwaway services, (3) requires each section to
 * round-trip canonically, (4) checks cross-domain invariants (time alignment, customer/
 * reservation/serving/queue, checkout operator, employee restock sequence, finance vs
 * expense ledger, weather/clock alignment, UI counters) and (5) refuses incompatible Alpha
 * or unknown fields.
 *
 * TASK-011A v4 / TASK-012D v5: `layout` is additive. A missing or illegal layout section is
 * NOT fatal: the snapshot is normalized to the default layout from default-store-layout.json
 * and a StoreLayoutDiagnostic is reported via `options.onLayoutDiagnostic` (and the normalized
 * snapshot is what the returned snapshot / restored runtime contains). All other sections
 * stay strictly validated. Since v5 (layout schemaVersion 2) the fallback is partitioned:
 * a missing/illegal *exterior* only replaces the exterior with the default exterior (the
 * interior layout is kept); envelope/interior corruption falls back to the whole default layout.
 * v4 saves are migrated v4→v5 by keeping the v4 interior layout and adding the default exterior;
 * v1/v2/v3 chain through v4→v5.
 *
 * `weatherRulesRaw` optionally supplies the weather rules resource (default: builtin mirror,
 * identical to the resource). It must be the same rule set the runtime was created with,
 * because the weather forecast is re-derived and compared against it.
 */
export function validateGameSaveSnapshot(
  raw: unknown,
  config: GameConfigRegistry,
  weatherRulesRaw?: unknown,
  options: ValidateGameSaveOptions = {},
): GameSaveSnapshot {
  if (!isPlainRecord(raw)) fail("INVALID_SAVE_ROOT", "$", "Unified save snapshot must be a JSON object.");

  // Schema v5 (TASK-012D) upgrades layout to schemaVersion 2 (area/spaceId/slotId + exterior).
  // V1 (V0.2 Alpha, no worldEvents), v2 (TASK-009C, worldEvents but no weather), v3 (TASK-010A,
  // weather but no layout) and v4 (TASK-011A, interior-only layout v1) remain readable and are
  // upgraded additively in memory:
  //   v1 → v2: empty event scheduler pinned at the saved minute (no replay/re-roll)
  //   v2 → v3: deterministic weather bootstrap at the saved minute (no past weather replayed,
  //            no weather RNG roll retroactively; worldEvents is kept verbatim)
  //   v3 → v4: default interior layout v1 from default-store-layout.json (no random modules)
  //   v4 → v5: keep the v4 interior layout + backfill area/spaceId/slotId; add default exterior
  //            (6 facade slot selections + 3 frontage modules) — no random modules
  // Incompatible legacy Alpha (state/rngState/gameVersion) and future versions are still
  // rejected rather than guessed.
  let source: Record<string, unknown>;
  let migratedFromVersion: number | null = null;
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_FLEXIBLE_BACKROOM||raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_PROCUREMENT||raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_DAILY_OPERATIONS||raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_BACKROOM_REST||raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_BACKROOM || raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_EQUIPMENT_GROWTH || raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_ENDURANCE || raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_SCHEDULED_WORK || raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_SOLO_START || raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_MANUAL_WORK || raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_PREPARED_FOOD || raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_MANAGEMENT || raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_CROWD || raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_PHYSICAL_EMPLOYEE || raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_COARSE) {
    if (!isMarkedCoarseShopLayout(raw.layout)) fail("UNSUPPORTED_SAVE_SCHEMA_VERSION", "$.schemaVersion", "schemaVersion 7 requires a marked coarse layout v4.");
    source = raw;
  } else if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION) {
    source = raw;
  } else if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V5) {
    // TASK-015D：v5 根字段完整（含 layout 槽位，layout 仍可按既有策略缺失回退）；补 shopOperation=open → v6。
    assertRootFields(raw, V5_REQUIRED_KEYS, [...LEGACY_OPTIONAL_KEYS, "layout"], "schema v5");
    source = withDefaultShopOperation(raw);
    migratedFromVersion = GAME_SAVE_SCHEMA_VERSION_V5;
  } else if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V4) {
    // v4 根字段：all sections except layout 必填；可选 uiSequences + layout（layout 本身可为 v1）。
    assertRootFields(raw, V5_REQUIRED_KEYS, [...LEGACY_OPTIONAL_KEYS, "layout"], "schema v4");
    source = withDefaultShopOperation(migrateGameSaveV4ToV5(raw, config.getStoreLayout().defaultLayout));
    migratedFromVersion = GAME_SAVE_SCHEMA_VERSION_V4;
  } else if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V3) {
    assertRootFields(raw, V5_REQUIRED_KEYS, LEGACY_OPTIONAL_KEYS, "schema v3");
    source = withDefaultShopOperation(migrateGameSaveV3ToV5(raw, config.getStoreLayout().defaultLayout));
    migratedFromVersion = GAME_SAVE_SCHEMA_VERSION_V3;
  } else if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V2) {
    const v2Required = V5_REQUIRED_KEYS.filter((key) => key !== "weather");
    assertRootFields(raw, v2Required, LEGACY_OPTIONAL_KEYS, "schema v2");
    source = withDefaultShopOperation(migrateGameSaveV2ToV5(raw, config.getStoreLayout().defaultLayout, weatherRulesRaw));
    migratedFromVersion = GAME_SAVE_SCHEMA_VERSION_V2;
  } else if (raw.schemaVersion === LEGACY_GAME_SAVE_SCHEMA_VERSION) {
    const v1Required = V5_REQUIRED_KEYS.filter((key) => key !== "worldEvents" && key !== "weather");
    assertRootFields(raw, v1Required, LEGACY_OPTIONAL_KEYS, "schema v1");
    // 独立迁移函数：v1→v2（worldEvents）→v3（weather）→v4（默认室内 layout）→v5（+默认 exterior）
    // →v6（shopOperation=open），确定性、纯数据、可重复执行；随后仍走全部严格校验。
    source = withDefaultShopOperation(migrateGameSaveV1ToV5(raw, config.getStoreLayout().defaultLayout, weatherRulesRaw));
    migratedFromVersion = LEGACY_GAME_SAVE_SCHEMA_VERSION;
  } else {
    if (raw.schemaVersion === undefined && ("state" in raw || "rngState" in raw || "gameVersion" in raw)) {
      fail(
        "UNSUPPORTED_SAVE_SCHEMA_VERSION",
        "$.schemaVersion",
        "This looks like the legacy Alpha save layout (state / rngState / gameVersion). It has no unified schemaVersion 1/2/3/4/5/6 and no migration is defined; refusing to guess or drop data.",
      );
    }
    fail(
      "UNSUPPORTED_SAVE_SCHEMA_VERSION",
      "$.schemaVersion",
      `Unsupported save schemaVersion ${describeValue(raw.schemaVersion)}; expected ${GAME_SAVE_SCHEMA_VERSION} (v1/v2/v3/v4/v5 are accepted for automatic additive upgrade). No migration is defined for other versions.`,
    );
  }

  const flexible=source.schemaVersion===GAME_SAVE_SCHEMA_VERSION_FLEXIBLE_BACKROOM;
  const procurement=flexible||source.schemaVersion===GAME_SAVE_SCHEMA_VERSION_PROCUREMENT;
  const daily=procurement||source.schemaVersion===GAME_SAVE_SCHEMA_VERSION_DAILY_OPERATIONS;
  const rest=source.schemaVersion===GAME_SAVE_SCHEMA_VERSION_BACKROOM_REST;
  const backroom=rest||source.schemaVersion===GAME_SAVE_SCHEMA_VERSION_BACKROOM;
  const equipmentGrowth=daily||backroom||source.schemaVersion===GAME_SAVE_SCHEMA_VERSION_EQUIPMENT_GROWTH;
  const endurance=equipmentGrowth||source.schemaVersion===GAME_SAVE_SCHEMA_VERSION_ENDURANCE;
  const scheduled=endurance||source.schemaVersion===GAME_SAVE_SCHEMA_VERSION_SCHEDULED_WORK;
  const solo=scheduled||source.schemaVersion===GAME_SAVE_SCHEMA_VERSION_SOLO_START;
  const manual=solo||source.schemaVersion===GAME_SAVE_SCHEMA_VERSION_MANUAL_WORK;
  const food=manual||source.schemaVersion===GAME_SAVE_SCHEMA_VERSION_PREPARED_FOOD;
  if(food)config=withPreparedFoodConfig(config);
  if(equipmentGrowth)config=withEquipmentGrowthConfig(config);
  if(backroom)config=withBackroomLayoutConfig(config);
  if(rest)config=withBackroomRestConfig(config);
  if(daily)config=withDailyOperationsConfig(config);
  if(procurement)config=withProcurementConfig(config);
  if(flexible)config=withFlexibleBackroomConfig(config);
  if(flexible && typeof source.contentVersion==="string" && source.contentVersion.endsWith(FIRST_SALE))config=withFirstSaleConfig(config);
  if(flexible!==isFlexibleBackroom(config.getStoreLayout()))fail("INVALID_SAVE_SECTION","$.flexibleBackroom","Flexible backroom requires v21");
  if(procurement!==!!config.getProcurementMode())fail("INVALID_SAVE_SECTION","$.procurement","Procurement requires v20");
  if(daily!==!!config.getDailyOperationsMode())fail("INVALID_SAVE_SECTION","$.dailyOperations","Daily operations profile requires v19");
  if(!rest&&(!backroom&&isControlledBackroom(config.getStoreLayout())||isControlledBackroomRest(config.getStoreLayout())))fail("INVALID_SAVE_SECTION","$.backroom","Backroom profile requires v17");
  assertRootFields(
    source,
    solo?[...ROOT_REQUIRED_KEYS.filter(k=>k!=="employee"),...MANAGEMENT_SECTIONS,"preparedFood","playerWork",scheduled?"workScheduler":"workClaims",...(endurance?["employeeEndurance"]:[]),...(backroom?["backroom"]:[]),...(rest?["backroomRest"]:[]),...(daily?["dailyOperations"]:[]),...(procurement?["procurement"]:[]),...(flexible?["flexibleBackroom"]:[])]:manual?[...ROOT_REQUIRED_KEYS,...MANAGEMENT_SECTIONS,"preparedFood","playerWork","workClaims"]:food?[...ROOT_REQUIRED_KEYS,...MANAGEMENT_SECTIONS,"preparedFood"]:source.schemaVersion===GAME_SAVE_SCHEMA_VERSION_MANAGEMENT?[...ROOT_REQUIRED_KEYS,...MANAGEMENT_SECTIONS]:ROOT_REQUIRED_KEYS,
    ROOT_OPTIONAL_KEYS,
    migratedFromVersion === null ? `schema v${String(source.schemaVersion)}` : `migrated schema v${migratedFromVersion}→v6`,
  );
  if(flexible){try{if(canonicalJson(source.flexibleBackroom)!==canonicalJson(readFlexibleBackroomPlan(source.flexibleBackroom)))throw Error("noncanonical plan");}catch(e){fail("INVALID_SAVE_SECTION","$.flexibleBackroom",errorDetail(e));}}
  if(daily&&canonicalJson(source.dailyOperations)!==canonicalJson(DAILY_OPERATIONS_MARKER))fail("INVALID_SAVE_SECTION","$.dailyOperations","Invalid daily operations marker");
  if(rest){const marker=source.backroomRest as {installation?:{purchaseTransactionId?:unknown}|null}|undefined;const receipt=marker?.installation?.purchaseTransactionId;if((marker?.installation!==null&&(typeof receipt!=="string"||!receipt))||canonicalJson(marker)!==canonicalJson(restMarker(typeof receipt==="string"?receipt:null)))fail("INVALID_SAVE_SECTION","$.backroomRest","Invalid rest installation marker");}
  if(backroom&&canonicalJson(source.backroom)!==canonicalJson(BACKROOM_MARKER))fail("INVALID_SAVE_SECTION","$.backroom","v17 requires exact controlled backroom marker");
  if (!isValidSaveId(source.saveId)) fail("INVALID_SAVE_ROOT", "$.saveId", "saveId must be a non-empty string of at most 200 characters.");
  if (!isValidIsoUtcTimestamp(source.savedAt)) fail("INVALID_SAVE_TIMESTAMP", "$.savedAt", `savedAt must be a UTC ISO-8601 string such as 2026-12-20T12:00:00.000Z; got ${describeValue(source.savedAt)}.`);
  const expectedContentVersion = config.getContentVersion();
  if (source.contentVersion !== expectedContentVersion) {
    fail("SAVE_CONTENT_VERSION_MISMATCH", "$.contentVersion", `Save contentVersion ${describeValue(source.contentVersion)} does not match current config contentVersion "${expectedContentVersion}". No content migration is defined; refusing to load incompatible content.`);
  }
  const expectedFingerprint = computeConfigFingerprint(config);
  if (source.configFingerprint !== expectedFingerprint) {
    fail("SAVE_CONFIG_FINGERPRINT_MISMATCH", "$.configFingerprint", `Save configFingerprint ${describeValue(source.configFingerprint)} does not match the current config (${expectedFingerprint}). Balance, items, shops, growth, employees, finance, checkout, customer spawn/routes/archetypes or consultation settings may differ; refusing to restore against incompatible config.`);
  }
  for (const key of SECTION_KEYS) {
    if (key === LAYOUT_SECTION_KEY||(solo&&key==="employee")) continue;
    if (!isPlainRecord(source[key])) fail("INVALID_SAVE_SECTION", `$.${key}`, `Section "${key}" must be an object.`);
  }
  // TASK-015D：shopOperation 严格 {schemaVersion:1,state} 形状；state 只能是 open|closing|closed。
  {
    const op = source.shopOperation as Record<string, unknown>;
    const opKeys = Object.keys(op);
    if (op.schemaVersion !== 1 || opKeys.length !== 2 || !opKeys.includes("state")
      || (op.state !== "open" && op.state !== "closing" && op.state !== "closed")) {
      fail("INVALID_SAVE_SECTION", "$.shopOperation", "shopOperation must be {schemaVersion:1,state:open|closing|closed} with no extra fields.");
    }
  }
  // TASK-011A/012D：layout 是唯一允许“缺失/非法→默认+诊断”的 section（经营数据不受影响）。
  // resolveStoreLayoutSectionForSave 返回规范化 v2 快照（分区回退：exterior 独立回退）；
  // 缺失/非法/旧档迁移都会产生诊断并回调。
  const managed=food||source.schemaVersion===GAME_SAVE_SCHEMA_VERSION_MANAGEMENT;
  if(manual&&(!isPlainRecord(source.playerWork)||!isPlainRecord(scheduled?source.workScheduler:source.workClaims)))fail("INVALID_SAVE_SECTION","$.playerWork","Manual work sections required");
  if(endurance&&!isPlainRecord(source.employeeEndurance))fail("INVALID_SAVE_SECTION","$.employeeEndurance","Endurance section required");
  if(food&&!isPlainRecord(source.preparedFood))fail("INVALID_SAVE_SECTION","$.preparedFood","Prepared food section required");
  if(managed)for(const key of MANAGEMENT_SECTIONS)if(!isPlainRecord(source[key]))fail("INVALID_SAVE_SECTION",`$.${key}`,"management section must be an object");
  const crowd=managed||source.schemaVersion===GAME_SAVE_SCHEMA_VERSION_CROWD;
  const physical=crowd||source.schemaVersion===GAME_SAVE_SCHEMA_VERSION_PHYSICAL_EMPLOYEE;
  if(!isPlainRecord(source.customerSimulation)||(crowd?source.customerSimulation.schemaVersion!==(food?4:3)||source.customerSimulation.crowdMode!=="crowd-v1"||(food?source.customerSimulation.foodMode!=="prepared-food-v1":source.customerSimulation.foodMode!==undefined):source.customerSimulation.schemaVersion!==2||source.customerSimulation.crowdMode!==undefined)) fail("INVALID_SAVE_SECTION","$.customerSimulation","customer crowd profile mismatch");
  if(!solo&&(!isPlainRecord(source.employee)||(physical?(source.employee.schemaVersion!==2||!isMarkedCoarseShopLayout(source.layout)):(source.employee.schemaVersion!==1||Object.prototype.hasOwnProperty.call(source.employee,"work")))))fail("INVALID_SAVE_SECTION","$.employee","employee work version must match save schema");
  if(solo&&(!isPlainRecord(source.employeeRoster)||source.employeeRoster.schemaVersion!==2||!Array.isArray(source.employeeRoster.workers)))fail("INVALID_SAVE_SECTION","$.employeeRoster","Solo roster v2 required");
  if(!solo&&managed&&isPlainRecord(source.employeeRoster)&&source.employeeRoster.schemaVersion!==1)fail("INVALID_SAVE_SECTION","$.employeeRoster","Legacy roster v1 required");
  const legacyOuterVersion = source.schemaVersion !== GAME_SAVE_SCHEMA_VERSION_COARSE && !physical;
  if (legacyOuterVersion && isPlainRecord(source.layout) && Object.prototype.hasOwnProperty.call(source.layout,"roomProfile")) {
    fail("INVALID_SAVE_SECTION","$.layout","Coarse layout profile requires outer schemaVersion 7; do not reinterpret it as a legacy save.");
  }
  let layoutResolution;
  try { layoutResolution = resolveStoreLayoutSectionForSave(source.layout, crowd?deriveCrowdShopDefinition(config.getStoreLayout()):config.getStoreLayout(), { migratedFromVersion, legacyOuterVersion }); }
  catch (error) { fail("INVALID_SAVE_SECTION","$.layout",errorDetail(error)); }
  if(backroom&&!matchesControlledBackroomFloor(layoutResolution.snapshot,config.getStoreLayout()))fail("INVALID_SAVE_SECTION","$.layout","v17 controlled floor mismatch");
  if(manual&&layoutResolution.diagnostics.length)fail("INVALID_SAVE_SECTION","$.layout","Manual-work layout must restore exactly");
  for (const diagnostic of layoutResolution.diagnostics) options.onLayoutDiagnostic?.(diagnostic);
  source = { ...source, layout: layoutResolution.snapshot };
  const uiSequences = Object.prototype.hasOwnProperty.call(source, "uiSequences") ? validateUiSequences(source.uiSequences) : undefined;
  validateNavigationSection(source.navigation, config, layoutResolution.snapshot,crowd,flexible?source.flexibleBackroom:undefined);

  const snapshot = source as unknown as GameSaveSnapshot;
  const components = restoreComponentsOrFail(snapshot, config, weatherRulesRaw);
  const restoredSections: GameSaveSections = captureGameSaveSections({ config, ...components });
  for (const key of SECTION_KEYS) if(!(solo&&key==="employee"))assertSectionRoundTrips(key, snapshot[key], restoredSections[key]);
  if(managed)for(const key of MANAGEMENT_SECTIONS)assertSectionRoundTrips(key,snapshot[key],restoredSections[key]);
  if(food)assertSectionRoundTrips("preparedFood",snapshot.preparedFood,restoredSections.preparedFood);
  if(endurance)assertSectionRoundTrips("employeeEndurance",snapshot.employeeEndurance,restoredSections.employeeEndurance);
  if(backroom)assertSectionRoundTrips("backroom",snapshot.backroom,restoredSections.backroom);
  if(daily)assertSectionRoundTrips("dailyOperations",snapshot.dailyOperations,restoredSections.dailyOperations);
  if(procurement)assertSectionRoundTrips("procurement",snapshot.procurement,restoredSections.procurement);
  if(flexible)assertSectionRoundTrips("flexibleBackroom",snapshot.flexibleBackroom,restoredSections.flexibleBackroom);
  if(rest)assertSectionRoundTrips("backroomRest",snapshot.backroomRest,restoredSections.backroomRest);
  if(manual){assertSectionRoundTrips("playerWork",snapshot.playerWork,restoredSections.playerWork);if(scheduled)assertSectionRoundTrips("workScheduler",snapshot.workScheduler,restoredSections.workScheduler);else assertSectionRoundTrips("workClaims",snapshot.workClaims,restoredSections.workClaims);}
  validateCrossDomain(snapshot, components, config);
  validateUiSequenceCrossCheck(snapshot, uiSequences);

  try {
    return JSON.parse(JSON.stringify(source)) as GameSaveSnapshot;
  } catch (error: unknown) {
    fail("INVALID_SAVE_ROOT", "$", `Snapshot is not JSON-serializable: ${errorDetail(error)}`);
  }
}
