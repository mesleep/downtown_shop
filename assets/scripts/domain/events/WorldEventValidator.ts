import {
  WORLD_EVENT_CATEGORIES,
  WORLD_EVENT_CONDITION_TYPES,
  WORLD_EVENT_EFFECT_TYPES,
  WORLD_EVENT_SCHEMA_VERSION,
  WORLD_EVENT_SEASONS,
  type ScheduledWorldEventTrigger,
  type RandomWorldEventTrigger,
  type WorldEventCondition,
  type WorldEventDefinition,
  type WorldEventEffect,
  type WorldEventEffectType,
  type WorldEventPack,
  type WorldEventTrigger,
  type WorldEventVisuals,
} from "./WorldEventTypes";
import { WEATHER_INFLUENCE_MAX_PRIORITY, WEATHER_KINDS } from "../weather/WeatherTypes";

export type WorldEventValidationCode =
  | "EVENT_ROOT_INVALID"
  | "EVENT_PACK_INVALID"
  | "EVENT_FIELD_INVALID"
  | "EVENT_ID_DUPLICATE"
  | "EVENT_EFFECT_TARGET_UNKNOWN"
  | "EVENT_SCRIPT_FORBIDDEN";

export class WorldEventValidationError extends Error {
  public constructor(
    public readonly code: WorldEventValidationCode,
    public readonly path: string,
    message: string,
  ) {
    super(`${code} at ${path}: ${message}`);
    this.name = "WorldEventValidationError";
  }
}

/** 校验所需的最小只读世界上下文；由配置/资产注册表提供，事件核心自身不读全局配置。 */
export interface WorldEventValidationContext {
  readonly categoryIds: readonly string[];
  readonly itemIds: readonly string[];
  readonly shopIds: readonly string[];
  readonly supplierIds: readonly string[];
  readonly archetypeIds: readonly string[];
  readonly daysPerSeason: number;
}

const EVENT_ID_PATTERN = /^[a-z][a-z0-9_]{2,63}$/;
const TAG_PATTERN = /^[a-z0-9_]{1,24}$/;
const VISUAL_ID_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;
const PACK_VERSION_PATTERN = /^\d+\.\d+\.\d+$/;
const ID_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;
// Event content must remain declarative data. These are rejected outright as a second
// line of defence (we never eval anyway); plain prose containing words like "event" is fine.
const SCRIPT_MARKERS = [/\beval\s*\(/i, /new\s+Function\b/i, /\bjavascript\s*:/i, /<\s*script\b/i, /\bimport\s*\(/i];

function fail(code: WorldEventValidationCode, path: string, message: string): never {
  throw new WorldEventValidationError(code, path, message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireKeys(raw: Record<string, unknown>, path: string, required: readonly string[], optional: readonly string[] = []): void {
  const allowed = new Set([...required, ...optional]);
  for (const key of Object.keys(raw)) {
    if (!allowed.has(key)) fail("EVENT_FIELD_INVALID", `${path}.${key}`, `Unknown field "${key}" is not allowed; event content is strict JSON data.`);
  }
  for (const key of required) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) fail("EVENT_FIELD_INVALID", `${path}.${key}`, `Required field "${key}" is missing.`);
  }
}

function requireString(raw: Record<string, unknown>, key: string, path: string, min: number, max: number): string {
  const value = raw[key];
  if (typeof value !== "string") fail("EVENT_FIELD_INVALID", `${path}.${key}`, `${key} must be a string.`);
  if (value.length < min || value.length > max) fail("EVENT_FIELD_INVALID", `${path}.${key}`, `${key} length must be ${min}..${max}; got ${value.length}.`);
  return value;
}

function requirePlainText(raw: Record<string, unknown>, key: string, path: string, min: number, max: number): string {
  const value = requireString(raw, key, path, min, max);
  if (value.trim().length === 0) fail("EVENT_FIELD_INVALID", `${path}.${key}`, `${key} must not be blank.`);
  for (const marker of SCRIPT_MARKERS) {
    if (marker.test(value)) fail("EVENT_SCRIPT_FORBIDDEN", `${path}.${key}`, "Event content is declarative data only; scripts/code are not allowed.");
  }
  return value;
}

function requireInteger(raw: Record<string, unknown>, key: string, path: string, min: number, max: number): number {
  const value = raw[key];
  if (typeof value !== "number" || !Number.isSafeInteger(value)) fail("EVENT_FIELD_INVALID", `${path}.${key}`, `${key} must be a safe integer.`);
  if (value < min || value > max) fail("EVENT_FIELD_INVALID", `${path}.${key}`, `${key} must be in ${min}..${max}; got ${value}.`);
  return value;
}

function requireEnum<T extends string>(raw: Record<string, unknown>, key: string, path: string, values: readonly T[]): T {
  const value = raw[key];
  if (typeof value !== "string" || !(values as readonly string[]).includes(value)) {
    fail("EVENT_FIELD_INVALID", `${path}.${key}`, `${key} must be one of ${values.join(", ")}; got ${JSON.stringify(value)}.`);
  }
  return value as T;
}

function requireStringArray(raw: Record<string, unknown>, key: string, path: string, maxItems: number): readonly string[] {
  const value = raw[key];
  if (!Array.isArray(value)) fail("EVENT_FIELD_INVALID", `${path}.${key}`, `${key} must be an array.`);
  if (value.length > maxItems) fail("EVENT_FIELD_INVALID", `${path}.${key}`, `${key} may contain at most ${maxItems} items.`);
  return value.map((entry, index) => {
    if (typeof entry !== "string") fail("EVENT_FIELD_INVALID", `${path}.${key}[${index}]`, "Each item must be a string.");
    return entry;
  });
}

function validateConditions(raw: unknown, path: string): readonly WorldEventCondition[] {
  if (!Array.isArray(raw)) fail("EVENT_FIELD_INVALID", path, "conditions must be an array.");
  if (raw.length > 8) fail("EVENT_FIELD_INVALID", path, "At most 8 trigger conditions are allowed.");
  return raw.map((entry, index) => {
    const p = `${path}[${index}]`;
    if (!isRecord(entry)) fail("EVENT_FIELD_INVALID", p, "Condition must be an object.");
    requireKeys(entry, p, ["type", "value"]);
    const type = requireEnum(entry, "type", p, WORLD_EVENT_CONDITION_TYPES);
    const min = type === "min_shop_level" ? 1 : 0;
    const max = type === "min_shop_level" ? 999 : 100_000_000_000;
    const value = requireInteger(entry, "value", p, min, max);
    return { type, value };
  });
}

function validateTrigger(raw: unknown, path: string, daysPerSeason: number): WorldEventTrigger {
  if (!isRecord(raw)) fail("EVENT_FIELD_INVALID", path, "trigger must be an object.");
  const type = raw.type;
  if (type === "scheduled") {
    requireKeys(raw, path, ["type", "season", "dayRange", "startMinuteOfDay", "conditions"]);
    const season = requireEnum(raw, "season", path, WORLD_EVENT_SEASONS);
    const range = raw.dayRange;
    if (!Array.isArray(range) || range.length !== 2) fail("EVENT_FIELD_INVALID", `${path}.dayRange`, "dayRange must be [startDay, endDay] inside one season (1-based).");
    const startRaw = range[0];
    const endRaw = range[1];
    if (typeof startRaw !== "number" || !Number.isSafeInteger(startRaw) || typeof endRaw !== "number" || !Number.isSafeInteger(endRaw)) {
      fail("EVENT_FIELD_INVALID", `${path}.dayRange`, "dayRange entries must be integers.");
    }
    if (startRaw < 1 || endRaw > daysPerSeason || startRaw > endRaw) {
      fail("EVENT_FIELD_INVALID", `${path}.dayRange`, `dayRange must satisfy 1 <= start <= end <= ${daysPerSeason}; got [${startRaw}, ${endRaw}].`);
    }
    const startMinuteOfDay = requireInteger(raw, "startMinuteOfDay", path, 0, 1439);
    const conditions = validateConditions(raw.conditions, `${path}.conditions`);
    const trigger: ScheduledWorldEventTrigger = { type, season, dayRange: [startRaw, endRaw] as const, startMinuteOfDay, conditions };
    return trigger;
  }
  if (type === "random") {
    requireKeys(raw, path, ["type", "chanceBps", "checkIntervalMinutes", "conditions"]);
    const chanceBps = requireInteger(raw, "chanceBps", path, 1, 10000);
    const checkIntervalMinutes = requireInteger(raw, "checkIntervalMinutes", path, 1, 1440);
    const conditions = validateConditions(raw.conditions, `${path}.conditions`);
    const trigger: RandomWorldEventTrigger = { type, chanceBps, checkIntervalMinutes, conditions };
    return trigger;
  }
  fail("EVENT_FIELD_INVALID", `${path}.type`, `trigger.type must be "scheduled" or "random"; got ${JSON.stringify(type)}.`);
}

function validateMultiplier(raw: Record<string, unknown>, path: string): number {
  const value = raw.value;
  if (typeof value !== "number" || !Number.isFinite(value)) fail("EVENT_FIELD_INVALID", `${path}.value`, "value must be a finite multiplier.");
  if (value < 0.01 || value > 5) fail("EVENT_FIELD_INVALID", `${path}.value`, "Multiplier value must be 0.01..5 (0.01 = -99%, 1 = unchanged, 5 = x5).");
  if (Math.abs(value * 10000 - Math.round(value * 10000)) > 1e-6) fail("EVENT_FIELD_INVALID", `${path}.value`, "Multiplier supports at most 4 decimal places.");
  return value;
}

function validateEffect(raw: unknown, path: string, context: WorldEventValidationContext): WorldEventEffect {
  if (!isRecord(raw)) fail("EVENT_FIELD_INVALID", path, "Effect must be an object.");
  const type = requireEnum(raw, "type", path, WORLD_EVENT_EFFECT_TYPES);
  const optional = type === "customer_spawn_multiplier" ? ["archetypeId"] : [];
  requireKeys(raw, path, ["type", "targetId", "value"], optional);
  const targetId = requireString(raw, "targetId", path, 1, 64);
  if (!ID_PATTERN.test(targetId)) fail("EVENT_FIELD_INVALID", `${path}.targetId`, "targetId must be a lowercase config ID.");
  const targetSets: Readonly<Record<WorldEventEffectType, readonly string[]>> = {
    category_demand_multiplier: context.categoryIds,
    item_demand_multiplier: context.itemIds,
    category_price_acceptance_multiplier: context.categoryIds,
    customer_spawn_multiplier: context.shopIds,
    shop_footfall_multiplier: context.shopIds,
    supplier_availability: context.supplierIds,
    weather_override: WEATHER_KINDS,
  };
  if (!targetSets[type].includes(targetId)) fail("EVENT_EFFECT_TARGET_UNKNOWN", `${path}.targetId`, `Unknown targetId "${targetId}" for effect ${type}.`);
  if (type === "weather_override") {
    const priority = raw.value;
    if (typeof priority !== "number" || !Number.isSafeInteger(priority) || priority < 0 || priority > WEATHER_INFLUENCE_MAX_PRIORITY) {
      fail("EVENT_FIELD_INVALID", `${path}.value`, `weather_override value must be an integer priority in 0..${WEATHER_INFLUENCE_MAX_PRIORITY}.`);
    }
    return { type, targetId, value: priority };
  }
  if (type === "supplier_availability") {
    if (raw.value !== 0 && raw.value !== 1) fail("EVENT_FIELD_INVALID", `${path}.value`, "supplier_availability value must be 0 (unavailable) or 1 (available).");
    if (Object.prototype.hasOwnProperty.call(raw, "archetypeId")) fail("EVENT_FIELD_INVALID", `${path}.archetypeId`, "archetypeId is only valid for customer_spawn_multiplier.");
    return { type, targetId, value: raw.value };
  }
  const value = validateMultiplier(raw, path);
  if (type === "customer_spawn_multiplier" && Object.prototype.hasOwnProperty.call(raw, "archetypeId")) {
    const archetypeId = requireString(raw, "archetypeId", path, 1, 64);
    if (!context.archetypeIds.includes(archetypeId)) fail("EVENT_EFFECT_TARGET_UNKNOWN", `${path}.archetypeId`, `Unknown archetypeId "${archetypeId}".`);
    return { type, targetId, value, archetypeId };
  }
  return { type, targetId, value };
}

function validateVisuals(raw: unknown, path: string): WorldEventVisuals {
  if (!isRecord(raw)) fail("EVENT_FIELD_INVALID", path, "visuals must be an object with optional icon/background asset IDs.");
  requireKeys(raw, path, [], ["icon", "background"]);
  const visuals: { icon?: string; background?: string } = {};
  for (const key of ["icon", "background"] as const) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    const value = raw[key];
    if (typeof value !== "string" || !VISUAL_ID_PATTERN.test(value)) fail("EVENT_FIELD_INVALID", `${path}.${key}`, `${key} must be a lowercase asset ID (e.g. icon_event_rain).`);
    visuals[key] = value;
  }
  return visuals;
}

export function validateWorldEventDefinition(raw: unknown, context: WorldEventValidationContext, path = "$"): WorldEventDefinition {
  if (!isRecord(raw)) fail("EVENT_FIELD_INVALID", path, "Event must be an object.");
  requireKeys(raw, path, [
    "schemaVersion", "eventId", "name", "category", "description", "priority", "durationMinutes",
    "trigger", "effects", "tags", "cooldownDays",
  ], ["visuals"]);
  if (raw.schemaVersion !== WORLD_EVENT_SCHEMA_VERSION) fail("EVENT_FIELD_INVALID", `${path}.schemaVersion`, `event schemaVersion must be ${WORLD_EVENT_SCHEMA_VERSION}.`);
  const eventId = requireString(raw, "eventId", path, 3, 64);
  if (!EVENT_ID_PATTERN.test(eventId)) fail("EVENT_FIELD_INVALID", `${path}.eventId`, "eventId must match ^[a-z][a-z0-9_]{2,63}$ (e.g. event_summer_heat_001).");
  const name = requirePlainText(raw, "name", path, 1, 40);
  const category = requireEnum(raw, "category", path, WORLD_EVENT_CATEGORIES);
  const description = requireString(raw, "description", path, 0, 500);
  for (const marker of SCRIPT_MARKERS) {
    if (marker.test(description)) fail("EVENT_SCRIPT_FORBIDDEN", `${path}.description`, "Event description is plain text only.");
  }
  const priority = requireInteger(raw, "priority", path, 0, 1000);
  const durationMinutes = requireInteger(raw, "durationMinutes", path, 1, 525600);
  const cooldownDays = requireInteger(raw, "cooldownDays", path, 0, 365);
  const trigger = validateTrigger(raw.trigger, `${path}.trigger`, context.daysPerSeason);
  if (!Array.isArray(raw.effects)) fail("EVENT_FIELD_INVALID", `${path}.effects`, "effects must be an array.");
  if (raw.effects.length < 1 || raw.effects.length > 8) fail("EVENT_FIELD_INVALID", `${path}.effects`, "An event must have 1..8 effects.");
  const effects = raw.effects.map((effect, index) => validateEffect(effect, `${path}.effects[${index}]`, context));
  const tagsRaw = requireStringArray(raw, "tags", path, 10);
  const seenTags = new Set<string>();
  const tags: string[] = [];
  tagsRaw.forEach((tag, index) => {
    if (!TAG_PATTERN.test(tag)) fail("EVENT_FIELD_INVALID", `${path}.tags[${index}]`, "tag must match ^[a-z0-9_]{1,24}$.");
    if (seenTags.has(tag)) fail("EVENT_FIELD_INVALID", `${path}.tags[${index}]`, `Duplicate tag "${tag}".`);
    seenTags.add(tag);
    tags.push(tag);
  });
  let visuals: WorldEventVisuals | undefined;
  if (Object.prototype.hasOwnProperty.call(raw, "visuals")) {
    visuals = validateVisuals(raw.visuals, `${path}.visuals`);
  }
  const definition: WorldEventDefinition = {
    schemaVersion: WORLD_EVENT_SCHEMA_VERSION,
    eventId, name, category, description, priority, durationMinutes, trigger, effects, tags, cooldownDays,
    ...(visuals === undefined ? {} : { visuals }),
  };
  return definition;
}

export function validateWorldEventArray(raw: unknown, context: WorldEventValidationContext, path = "$.events"): readonly WorldEventDefinition[] {
  if (!Array.isArray(raw)) fail("EVENT_PACK_INVALID", path, "events must be an array.");
  if (raw.length > 200) fail("EVENT_PACK_INVALID", path, "A content pack may contain at most 200 events.");
  const seen = new Set<string>();
  const result: WorldEventDefinition[] = [];
  raw.forEach((entry, index) => {
    const definition = validateWorldEventDefinition(entry, context, `${path}[${index}]`);
    if (seen.has(definition.eventId)) fail("EVENT_ID_DUPLICATE", `${path}[${index}].eventId`, `Duplicate eventId "${definition.eventId}".`);
    seen.add(definition.eventId);
    result.push(definition);
  });
  return result;
}

export function validateWorldEventPack(raw: unknown, context: WorldEventValidationContext, path = "$"): WorldEventPack {
  if (!isRecord(raw)) fail("EVENT_PACK_INVALID", path, "Event pack must be an object.");
  requireKeys(raw, path, ["schemaVersion", "packVersion", "events"]);
  if (raw.schemaVersion !== WORLD_EVENT_SCHEMA_VERSION) fail("EVENT_PACK_INVALID", `${path}.schemaVersion`, `pack schemaVersion must be ${WORLD_EVENT_SCHEMA_VERSION}.`);
  if (typeof raw.packVersion !== "string" || !PACK_VERSION_PATTERN.test(raw.packVersion)) {
    fail("EVENT_FIELD_INVALID", `${path}.packVersion`, "packVersion must be x.y.z (e.g. 1.0.0).");
  }
  const events = validateWorldEventArray(raw.events, context, `${path}.events`);
  // Return a detached JSON-only copy; validation never keeps references to caller input.
  return JSON.parse(JSON.stringify({ schemaVersion: WORLD_EVENT_SCHEMA_VERSION, packVersion: raw.packVersion, events })) as WorldEventPack;
}

/** 创建宽容的上下文（测试/工具场景）；正式加载由配置注册表转出。 */
export function createWorldEventValidationContext(input: {
  readonly categoryIds: readonly string[];
  readonly itemIds: readonly string[];
  readonly shopIds: readonly string[];
  readonly supplierIds: readonly string[];
  readonly archetypeIds: readonly string[];
  readonly daysPerSeason?: number;
}): WorldEventValidationContext {
  return {
    categoryIds: [...input.categoryIds],
    itemIds: [...input.itemIds],
    shopIds: [...input.shopIds],
    supplierIds: [...input.supplierIds],
    archetypeIds: [...input.archetypeIds],
    daysPerSeason: input.daysPerSeason ?? 28,
  };
}

export { ID_PATTERN as WORLD_EVENT_ID_PATTERN };
