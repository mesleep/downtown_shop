import { createEmptyWorldEventRuntimeSnapshot } from "../../domain/events/WorldEventTypes";
import { DEFAULT_CALENDAR_CONFIG, parseCalendarConfig, type CalendarConfig } from "../../domain/time/GameCalendar";
import { deriveWeatherSeed } from "../../domain/weather/WeatherRandom";
import { createWeatherSeasonResolver } from "../../domain/weather/WeatherSeason";
import { getBuiltinStoreLayoutDefinition } from "../../domain/layout/DefaultStoreLayout";
import { canonicalizeStoreLayoutSnapshot } from "../../domain/layout/StoreLayoutRules";
import type { StoreLayoutSnapshot } from "../../domain/layout/StoreLayoutTypes";
import { WeatherRuntime } from "../weather/WeatherRuntime";
import { resolveWeatherRules } from "../weather/DefaultWeatherRules";
import {
  GAME_SAVE_SCHEMA_VERSION,
  GAME_SAVE_SCHEMA_VERSION_V2,
  GAME_SAVE_SCHEMA_VERSION_V3,
  LEGACY_GAME_SAVE_SCHEMA_VERSION,
} from "./GameSaveSnapshot";

/**
 * TASK-009C / TASK-010A / TASK-011A — 统一存档独立、确定性、可重复执行的加法迁移。
 *
 * 链：v1 → v2（worldEvents 空状态）→ v3（weather 引导状态）→ v4（layout = default-store-layout.json 默认布局）。
 * 每个函数只负责自己那一步，不校验完整业务语义（由 validator 前后负责）：
 * - 不修改入参；对已是目标版本的输入原样浅拷贝（幂等）；其它版本抛 GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA；
 * - 不重放/不重抽：v1→v2 只把事件调度钉在存档分钟；v2→v3 只在存档分钟引导一个全新天气流，
 *   不追溯生成过去天气；v3→v4 只把当前 default-store-layout.json 的默认布局原样写入，
 *   不随机生成任何模块、不根据旧档状态推导货架位置；
 * - 不消费/改写 session.random（只读其 state 作为天气混合输入）；
 * - 原有 session/economy/checkout/worldEvents/weather 等 section 全部原样保留。
 */
export const GAME_SAVE_MIGRATION_V1_TO_V2_ID = "v1-to-v2-world-events-additive" as const;
export const GAME_SAVE_MIGRATION_V2_TO_V3_ID = "v2-to-v3-weather-additive" as const;
export const GAME_SAVE_MIGRATION_V3_TO_V4_ID = "v3-to-v4-store-layout-additive" as const;
export const GAME_SAVE_MIGRATION_V1_TO_V3_ID = "v1-to-v3-world-events-weather-additive" as const;
export const GAME_SAVE_MIGRATION_V2_TO_V4_ID = "v2-to-v4-weather-store-layout-additive" as const;
export const GAME_SAVE_MIGRATION_V1_TO_V4_ID = "v1-to-v4-world-events-weather-store-layout-additive" as const;

const UINT32_MAX = 0xffffffff;

/** 从旧档 session.clock.time 读取绝对分钟（与统一存档层一致：1440 分钟/天）；损坏时间回退 0 由校验器拒绝。 */
function legacyAbsMinute(raw: Record<string, unknown>): number {
  const session = raw.session;
  if (typeof session !== "object" || session === null || Array.isArray(session)) return 0;
  const clock = (session as Record<string, unknown>).clock;
  if (typeof clock !== "object" || clock === null || Array.isArray(clock)) return 0;
  const time = (clock as Record<string, unknown>).time;
  if (typeof time !== "object" || time === null || Array.isArray(time)) return 0;
  const day = (time as Record<string, unknown>).dayIndex;
  const minute = (time as Record<string, unknown>).minuteOfDay;
  if (typeof day !== "number" || !Number.isSafeInteger(day) || day < 0) return 0;
  if (typeof minute !== "number" || !Number.isSafeInteger(minute) || minute < 0 || minute >= 1440) return 0;
  return day * 1440 + minute;
}

/**
 * v2→v3 天气引导所用的既有日历：只读旧档 session.config.calendar（与当前 config 的日历一致性仍由
 * validator 校验）。旧档日历损坏时回退内置默认日历，让随后的严格校验给出可读的 session/跨域错误。
 */
function legacySessionCalendar(raw: Record<string, unknown>): CalendarConfig {
  try {
    const session = raw.session;
    if (typeof session !== "object" || session === null || Array.isArray(session)) return DEFAULT_CALENDAR_CONFIG;
    const config = (session as Record<string, unknown>).config;
    if (typeof config !== "object" || config === null || Array.isArray(config)) return DEFAULT_CALENDAR_CONFIG;
    return parseCalendarConfig((config as Record<string, unknown>).calendar);
  } catch {
    return DEFAULT_CALENDAR_CONFIG;
  }
}

/** 只读旧档 Session 随机状态（作为种子混合输入，绝不消费/改写）；缺失或损坏回退 0。 */
function legacySessionRandomState(raw: Record<string, unknown>): number {
  const session = raw.session;
  if (typeof session !== "object" || session === null || Array.isArray(session)) return 0;
  const random = (session as Record<string, unknown>).random;
  if (typeof random !== "object" || random === null || Array.isArray(random)) return 0;
  const state = (random as Record<string, unknown>).state;
  if (typeof state !== "number" || !Number.isInteger(state) || state < 0 || state > UINT32_MAX) return 0;
  return state;
}

/** v1 → v2：只增加 worldEvents 空事件状态（lastProcessedMinute=存档时刻），不重放/不抽取随机。 */
export function migrateGameSaveV1ToV2(raw: Record<string, unknown>): Record<string, unknown> {
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V2) return { ...raw };
  if (raw.schemaVersion !== LEGACY_GAME_SAVE_SCHEMA_VERSION) {
    throw new Error(`GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA:${String(raw.schemaVersion)}`);
  }
  return {
    ...raw,
    schemaVersion: GAME_SAVE_SCHEMA_VERSION_V2,
    worldEvents: createEmptyWorldEventRuntimeSnapshot(legacyAbsMinute(raw)),
  };
}

/**
 * v2 → v3：只增加 weather section。
 * - 以存档分钟（legacyAbsMinute）为天气流起点，用规则包 + 旧档日历生成第一个自然窗口（kind→duration 两次抽取）；
 * - 种子 = deriveWeatherSeed(rules.rng.defaultSeed, savedMinute, 旧档 session.random.state)：
 *   确定性、可重复、对同一 v2 档永远得到同一 weather；不重放 0..savedMinute 的过去天气；
 * - 不触碰 worldEvents 或其它旧 section（事件不重抽/不变）；
 * - weatherRulesRaw 缺省使用内置默认规则镜像（与 validator/运行时同一份）。
 */
export function migrateGameSaveV2ToV3(raw: Record<string, unknown>, weatherRulesRaw?: unknown): Record<string, unknown> {
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V3) return { ...raw };
  if (raw.schemaVersion !== GAME_SAVE_SCHEMA_VERSION_V2) {
    throw new Error(`GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA:${String(raw.schemaVersion)}`);
  }
  const rules = resolveWeatherRules(weatherRulesRaw);
  const savedMinute = legacyAbsMinute(raw);
  const seasonAt = createWeatherSeasonResolver(legacySessionCalendar(raw));
  const seed = deriveWeatherSeed(rules.rng.defaultSeed, savedMinute, legacySessionRandomState(raw));
  const weather = WeatherRuntime.createNew({ rules, seasonAt, startMinute: savedMinute, initialSeed: seed }).exportSnapshot();
  return {
    ...raw,
    schemaVersion: GAME_SAVE_SCHEMA_VERSION_V3,
    weather,
  };
}

/**
 * v1 → v3：明确串联既有 v1→v2 与 v2→v3；两步都是加法且不重抽。
 * 为方便重复执行：对已是 v3 的输入原样拷贝，对 v2 输入只执行 v2→v3。
 */
export function migrateGameSaveV1ToV3(raw: Record<string, unknown>, weatherRulesRaw?: unknown): Record<string, unknown> {
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V3) return { ...raw };
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V2) return migrateGameSaveV2ToV3(raw, weatherRulesRaw);
  return migrateGameSaveV2ToV3(migrateGameSaveV1ToV2(raw), weatherRulesRaw);
}

/** 迁移默认布局：优先用调用方（validator 传入 config 的 default-store-layout.json 解析结果），缺省内置镜像。 */
function migrationDefaultLayout(defaultLayout?: StoreLayoutSnapshot): StoreLayoutSnapshot {
  return canonicalizeStoreLayoutSnapshot(defaultLayout ?? getBuiltinStoreLayoutDefinition().defaultLayout);
}

/**
 * v3 → v4：只增加 layout section = 当前默认布局（确定性、固定坐标/id/level，不随机生成模块）。
 * - 对 v4 输入原样浅拷贝（幂等：不会用默认布局覆盖已有布局）；
 * - 只接受 v3 输入；v1/v2 需先走各自链（见 migrateGameSaveV1ToV4 / migrateGameSaveV2ToV4）；
 * - 不修改入参，原有全部 section 原样保留。
 */
export function migrateGameSaveV3ToV4(
  raw: Record<string, unknown>,
  defaultLayout?: StoreLayoutSnapshot,
): Record<string, unknown> {
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION) return { ...raw };
  if (raw.schemaVersion !== GAME_SAVE_SCHEMA_VERSION_V3) {
    throw new Error(`GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA:${String(raw.schemaVersion)}`);
  }
  return {
    ...raw,
    schemaVersion: GAME_SAVE_SCHEMA_VERSION,
    layout: migrationDefaultLayout(defaultLayout),
  };
}

/** v2 → v4：v2→v3（weather 引导）后接 v3→v4（默认布局）；可重复执行（v4 原样拷贝，v3 只补 layout）。 */
export function migrateGameSaveV2ToV4(
  raw: Record<string, unknown>,
  defaultLayout?: StoreLayoutSnapshot,
  weatherRulesRaw?: unknown,
): Record<string, unknown> {
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION) return { ...raw };
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V3) return migrateGameSaveV3ToV4(raw, defaultLayout);
  if (raw.schemaVersion !== GAME_SAVE_SCHEMA_VERSION_V2) {
    throw new Error(`GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA:${String(raw.schemaVersion)}`);
  }
  return migrateGameSaveV3ToV4(migrateGameSaveV2ToV3(raw, weatherRulesRaw), defaultLayout);
}

/** v1 → v4：v1→v2→v3→v4 明确串联；对已是 v4 的输入原样拷贝（幂等）。 */
export function migrateGameSaveV1ToV4(
  raw: Record<string, unknown>,
  defaultLayout?: StoreLayoutSnapshot,
  weatherRulesRaw?: unknown,
): Record<string, unknown> {
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION) return { ...raw };
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V3) return migrateGameSaveV3ToV4(raw, defaultLayout);
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V2) return migrateGameSaveV2ToV4(raw, defaultLayout, weatherRulesRaw);
  return migrateGameSaveV2ToV4(migrateGameSaveV1ToV2(raw), defaultLayout, weatherRulesRaw);
}
