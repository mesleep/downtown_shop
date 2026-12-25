import { createEmptyWorldEventRuntimeSnapshot } from "../../domain/events/WorldEventTypes";
import { DEFAULT_CALENDAR_CONFIG, parseCalendarConfig, type CalendarConfig } from "../../domain/time/GameCalendar";
import { deriveWeatherSeed } from "../../domain/weather/WeatherRandom";
import { createWeatherSeasonResolver } from "../../domain/weather/WeatherSeason";
import { getBuiltinStoreLayoutDefinition } from "../../domain/layout/DefaultStoreLayout";
import { canonicalizeStoreLayoutSnapshot, toStoreLayoutSnapshotV1 } from "../../domain/layout/StoreLayoutRules";
import type { StoreLayoutSnapshot, StoreLayoutSnapshotV1 } from "../../domain/layout/StoreLayoutTypes";
import { WeatherRuntime } from "../weather/WeatherRuntime";
import { resolveWeatherRules } from "../weather/DefaultWeatherRules";
import {
  GAME_SAVE_SCHEMA_VERSION_V5,
  GAME_SAVE_SCHEMA_VERSION_V2,
  GAME_SAVE_SCHEMA_VERSION_V3,
  GAME_SAVE_SCHEMA_VERSION_V4,
  LEGACY_GAME_SAVE_SCHEMA_VERSION,
} from "./GameSaveSnapshot";

/**
 * TASK-009C / TASK-010A / TASK-011A / TASK-012D — 统一存档独立、确定性、可重复执行的加法迁移。
 *
 * 链：v1 → v2（worldEvents 空状态）→ v3（weather 引导状态）→ v4（layout v1 = 默认室内布局）
 *     → v5（layout v2 = 保留 interior 并补 area/spaceId/slotId，追加默认 exterior）。
 * 每个函数只负责自己那一步，不校验完整业务语义（由 validator 前后负责）：
 * - 不修改入参；对已是目标版本的输入原样浅拷贝（幂等）；其它版本抛 GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA；
 * - 不重放/不重抽：v1→v2 只把事件调度钉在存档分钟；v2→v3 只在存档分钟引导一个全新天气流，
 *   不追溯生成过去天气；v4→v5 只按当前 default-store-layout.json 的 defaultLayout 补 exterior
 *   （固定槽位 + 3 个前坪默认模块），不随机生成任何模块、不推导旧档状态；
 * - 不消费/改写 session.random（只读其 state 作为天气混合输入）；
 * - 原有 session/economy/checkout/worldEvents/weather 等 section 全部原样保留。
 */
export const GAME_SAVE_MIGRATION_V1_TO_V2_ID = "v1-to-v2-world-events-additive" as const;
export const GAME_SAVE_MIGRATION_V2_TO_V3_ID = "v2-to-v3-weather-additive" as const;
export const GAME_SAVE_MIGRATION_V3_TO_V4_ID = "v3-to-v4-store-layout-additive" as const;
export const GAME_SAVE_MIGRATION_V4_TO_V5_ID = "v4-to-v5-store-layout-v2-exterior-additive" as const;
export const GAME_SAVE_MIGRATION_V1_TO_V3_ID = "v1-to-v3-world-events-weather-additive" as const;
export const GAME_SAVE_MIGRATION_V2_TO_V4_ID = "v2-to-v4-weather-store-layout-additive" as const;
export const GAME_SAVE_MIGRATION_V1_TO_V4_ID = "v1-to-v4-world-events-weather-store-layout-additive" as const;
export const GAME_SAVE_MIGRATION_V3_TO_V5_ID = "v3-to-v5-store-layout-v2-exterior-additive" as const;
export const GAME_SAVE_MIGRATION_V2_TO_V5_ID = "v2-to-v5-weather-store-layout-v2-exterior-additive" as const;
export const GAME_SAVE_MIGRATION_V1_TO_V5_ID = "v1-to-v5-world-events-weather-store-layout-v2-exterior-additive" as const;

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

/** v4 时代默认 layout = v1 快照（仅 indoor）；传入 v2 默认时投影为 v1（词条按 id 排序）。 */
function migrationDefaultLayoutV1(defaultLayout?: StoreLayoutSnapshot | StoreLayoutSnapshotV1): StoreLayoutSnapshotV1 {
  if (defaultLayout !== undefined && defaultLayout.schemaVersion === 1) {
    return {
      schemaVersion: 1,
      instances: [...defaultLayout.instances].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    };
  }
  const v2 = defaultLayout ?? getBuiltinStoreLayoutDefinition().defaultLayout;
  return toStoreLayoutSnapshotV1(canonicalizeStoreLayoutSnapshot(v2));
}

/** v4 时代默认 layout 的 v2 版本（用于 v4→v5 迁移 / v5 回退）。 */
function migrationDefaultLayoutV2(defaultLayout?: StoreLayoutSnapshot): StoreLayoutSnapshot {
  return canonicalizeStoreLayoutSnapshot(defaultLayout ?? getBuiltinStoreLayoutDefinition().defaultLayout);
}

/**
 * v3 → v4：只增加 layout section = 默认室内布局（v1 快照：3 个货架，无 area/spaceId）。
 * - 对 v4 输入原样浅拷贝（幂等：不会用默认布局覆盖已有布局）；
 * - 只接受 v3 输入；v1/v2 需先走各自链（见 migrateGameSaveV1ToV4 / migrateGameSaveV2ToV4）；
 * - 不修改入参，原有全部 section 原样保留。
 */
export function migrateGameSaveV3ToV4(
  raw: Record<string, unknown>,
  defaultLayout?: StoreLayoutSnapshot | StoreLayoutSnapshotV1,
): Record<string, unknown> {
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V4) return { ...raw };
  if (raw.schemaVersion !== GAME_SAVE_SCHEMA_VERSION_V3) {
    throw new Error(`GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA:${String(raw.schemaVersion)}`);
  }
  return {
    ...raw,
    schemaVersion: GAME_SAVE_SCHEMA_VERSION_V4,
    layout: migrationDefaultLayoutV1(defaultLayout),
  };
}

/** v2 → v4：v2→v3（weather 引导）后接 v3→v4（默认 layout v1）；可重复执行（v4 原样拷贝）。 */
export function migrateGameSaveV2ToV4(
  raw: Record<string, unknown>,
  defaultLayout?: StoreLayoutSnapshot | StoreLayoutSnapshotV1,
  weatherRulesRaw?: unknown,
): Record<string, unknown> {
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V4) return { ...raw };
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V3) return migrateGameSaveV3ToV4(raw, defaultLayout);
  if (raw.schemaVersion !== GAME_SAVE_SCHEMA_VERSION_V2) {
    throw new Error(`GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA:${String(raw.schemaVersion)}`);
  }
  return migrateGameSaveV3ToV4(migrateGameSaveV2ToV3(raw, weatherRulesRaw), defaultLayout);
}

/** v1 → v4：v1→v2→v3→v4 明确串联；对已是 v4 的输入原样拷贝（幂等）。 */
export function migrateGameSaveV1ToV4(
  raw: Record<string, unknown>,
  defaultLayout?: StoreLayoutSnapshot | StoreLayoutSnapshotV1,
  weatherRulesRaw?: unknown,
): Record<string, unknown> {
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V4) return { ...raw };
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V3) return migrateGameSaveV3ToV4(raw, defaultLayout);
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V2) return migrateGameSaveV2ToV4(raw, defaultLayout, weatherRulesRaw);
  return migrateGameSaveV2ToV4(migrateGameSaveV1ToV2(raw), defaultLayout, weatherRulesRaw);
}

/**
 * 布局 v1 → v2（TASK-012D）：保留 v4 的 interior 实例并补齐 area:"interior" / spaceId:"shop_floor" /
 * slotId:null，再追加 defaultLayout 的 exterior 实例（6 槽位 + 3 前坪）。
 * - 只处理 `schemaVersion === 1` 且 `instances` 为数组的原始 layout；其它形态原样返回（留给 validator
 *   回退默认并记录诊断，绝不在这里静默清洗非法内容）。
 * - 已是 v2/其它 → 原样返回（幂等）；不修改入参；不随机生成模块。
 */
export function migrateStoreLayoutV1ToV2(
  rawLayout: unknown,
  defaultLayout?: StoreLayoutSnapshot,
): unknown {
  if (typeof rawLayout !== "object" || rawLayout === null || Array.isArray(rawLayout)) return rawLayout;
  const record = rawLayout as Record<string, unknown>;
  if (record.schemaVersion !== 1 || !Array.isArray(record.instances)) return rawLayout;
  const defaults = migrationDefaultLayoutV2(defaultLayout);
  const exteriorDefaults = defaults.instances.filter((instance) => instance.area === "exterior");
  const interior = record.instances.map((item) => {
    if (typeof item !== "object" || item === null || Array.isArray(item)) return item;
    // v1 没有 area/spaceId/slotId；默认值放前面，原记录若已带这些字段则保留（随后严格校验会拒绝非法值）。
    return { area: "interior", spaceId: "shop_floor", slotId: null, ...(item as Record<string, unknown>) };
  });
  const combined = [...interior, ...exteriorDefaults];
  // 规范化：实例全部可识别 id 时按 id 升序（与 validate/export 的规范顺序一致；默认 v1 → 默认 v2 逐字段相等）。
  const canSort = combined.every((item) => typeof item === "object" && item !== null && typeof (item as { id?: unknown }).id === "string");
  const instances = canSort
    ? combined.slice().sort((a, b) => {
      const left = (a as { id: string }).id;
      const right = (b as { id: string }).id;
      return left < right ? -1 : left > right ? 1 : 0;
    })
    : combined;
  return { schemaVersion: 2, instances };
}

/**
 * v4 → v5：存档 schema 5 + layout v2。
 * - 保留 v4 的 interior 布局（v1 实例补 area/spaceId/slotId，原坐标/id/rotation/level 不变）；
 * - 追加当前 default-store-layout.json 的默认 exterior（6 个 facade 槽位 + 3 个前坪模块）；
 * - v4 缺少 layout → 不在这里伪造 layout（由 validator 回退默认 + LAYOUT_MISSING_DEFAULT_APPLIED）；
 * - v4 的非法 layout → 原样带过去，由 validator 回退默认 + 诊断（不在此清洗）；
 * - 对 v5 输入原样浅拷贝（幂等：不会覆盖已有 exterior）；不修改入参；不随机生成模块。
 */
export function migrateGameSaveV4ToV5(
  raw: Record<string, unknown>,
  defaultLayout?: StoreLayoutSnapshot,
): Record<string, unknown> {
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V5) return { ...raw };
  if (raw.schemaVersion !== GAME_SAVE_SCHEMA_VERSION_V4) {
    throw new Error(`GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA:${String(raw.schemaVersion)}`);
  }
  if (!Object.prototype.hasOwnProperty.call(raw, "layout") || raw.layout === undefined) {
    return { ...raw, schemaVersion: GAME_SAVE_SCHEMA_VERSION_V5 };
  }
  return {
    ...raw,
    schemaVersion: GAME_SAVE_SCHEMA_VERSION_V5,
    layout: migrateStoreLayoutV1ToV2(raw.layout, defaultLayout),
  };
}

/** v3 → v5：v3→v4（默认室内 layout v1）→ v4→v5（+默认 exterior）。 */
export function migrateGameSaveV3ToV5(
  raw: Record<string, unknown>,
  defaultLayout?: StoreLayoutSnapshot,
): Record<string, unknown> {
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V5) return { ...raw };
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V4) return migrateGameSaveV4ToV5(raw, defaultLayout);
  if (raw.schemaVersion !== GAME_SAVE_SCHEMA_VERSION_V3) {
    throw new Error(`GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA:${String(raw.schemaVersion)}`);
  }
  return migrateGameSaveV4ToV5(migrateGameSaveV3ToV4(raw, defaultLayout), defaultLayout);
}

/** v2 → v5：v2→v3（weather）→v4（默认室内）→v5（默认 exterior）；可重复执行。 */
export function migrateGameSaveV2ToV5(
  raw: Record<string, unknown>,
  defaultLayout?: StoreLayoutSnapshot,
  weatherRulesRaw?: unknown,
): Record<string, unknown> {
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V5) return { ...raw };
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V4) return migrateGameSaveV4ToV5(raw, defaultLayout);
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V3) return migrateGameSaveV3ToV5(raw, defaultLayout);
  if (raw.schemaVersion !== GAME_SAVE_SCHEMA_VERSION_V2) {
    throw new Error(`GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA:${String(raw.schemaVersion)}`);
  }
  return migrateGameSaveV4ToV5(migrateGameSaveV2ToV4(raw, defaultLayout, weatherRulesRaw), defaultLayout);
}

/** v1 → v5：v1→v2→v3→v4→v5 明确串联；对已是 v5 的输入原样拷贝（幂等）。 */
export function migrateGameSaveV1ToV5(
  raw: Record<string, unknown>,
  defaultLayout?: StoreLayoutSnapshot,
  weatherRulesRaw?: unknown,
): Record<string, unknown> {
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V5) return { ...raw };
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V4) return migrateGameSaveV4ToV5(raw, defaultLayout);
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V3) return migrateGameSaveV3ToV5(raw, defaultLayout);
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION_V2) return migrateGameSaveV2ToV5(raw, defaultLayout, weatherRulesRaw);
  return migrateGameSaveV2ToV5(migrateGameSaveV1ToV2(raw), defaultLayout, weatherRulesRaw);
}
