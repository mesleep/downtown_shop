import { createEmptyWorldEventRuntimeSnapshot } from "../../domain/events/WorldEventTypes";
import {
  GAME_SAVE_SCHEMA_VERSION,
  LEGACY_GAME_SAVE_SCHEMA_VERSION,
} from "./GameSaveSnapshot";

/**
 * TASK-009C / schema v1 → v2 独立、确定性、可重复执行的加法迁移。
 *
 * 职责单一：只把 V0.2 v1 快照升级为 v2，不校验完整业务语义（由 validator 前后负责）。
 * - v1 → v2 只增加 worldEvents 空事件状态（lastProcessedMinute=存档时刻），不重放/不抽取随机；
 * - 不改写 session/economy/checkout 等任何既有 section；
 * - 不修改入参；v2 输入原样返回（幂等）；其它 schemaVersion 由 validator 拒绝。
 */
export const GAME_SAVE_MIGRATION_V1_TO_V2_ID = "v1-to-v2-world-events-additive" as const;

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

export function migrateGameSaveV1ToV2(raw: Record<string, unknown>): Record<string, unknown> {
  if (raw.schemaVersion === GAME_SAVE_SCHEMA_VERSION) return { ...raw };
  if (raw.schemaVersion !== LEGACY_GAME_SAVE_SCHEMA_VERSION) {
    throw new Error(`GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA:${String(raw.schemaVersion)}`);
  }
  return {
    ...raw,
    schemaVersion: GAME_SAVE_SCHEMA_VERSION,
    worldEvents: createEmptyWorldEventRuntimeSnapshot(legacyAbsMinute(raw)),
  };
}
