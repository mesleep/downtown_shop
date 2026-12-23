import {
  WORLD_EVENT_MAX_FIRED_OCCURRENCES,
  WORLD_EVENT_MAX_HISTORY,
  WORLD_EVENT_RUNTIME_SNAPSHOT_SCHEMA_VERSION,
  type ActiveWorldEventSnapshot,
  type WorldEventCooldownSnapshot,
  type WorldEventHistorySnapshot,
  type WorldEventRuntimeSnapshot,
} from "./WorldEventTypes";

export type WorldEventSnapshotValidationCode =
  | "INVALID_WORLD_EVENTS_SNAPSHOT"
  | "INVALID_WORLD_EVENTS_TIME"
  | "INVALID_WORLD_EVENTS_SEQUENCE";

export class WorldEventSnapshotValidationError extends Error {
  public constructor(
    public readonly code: WorldEventSnapshotValidationCode,
    public readonly path: string,
    message: string,
  ) {
    super(`${code} at ${path}: ${message}`);
    this.name = "WorldEventSnapshotValidationError";
  }
}

const EVENT_ID_PATTERN = /^[a-z][a-z0-9_]{2,63}$/;
const INSTANCE_ID_PATTERN = /^world_event_(\d{6,})$/;
const OCCURRENCE_KEY_PATTERN = /^[a-z][a-z0-9_]{2,63}::[A-Za-z0-9:_-]{1,140}$/;
const MAX_ACTIVE = 200;
const MAX_COOLDOWNS = 200;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(code: WorldEventSnapshotValidationCode, path: string, message: string): never {
  throw new WorldEventSnapshotValidationError(code, path, message);
}

function nonNegativeInt(value: unknown, path: string, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > max) fail("INVALID_WORLD_EVENTS_SNAPSHOT", path, "must be a non-negative safe integer.");
  return value;
}

function requireExactKeys(raw: Record<string, unknown>, path: string, keys: readonly string[]): void {
  const allowed = new Set(keys);
  for (const key of Object.keys(raw)) {
    if (!allowed.has(key)) fail("INVALID_WORLD_EVENTS_SNAPSHOT", `${path}.${key}`, `Unknown field "${key}".`);
  }
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) fail("INVALID_WORLD_EVENTS_SNAPSHOT", `${path}.${key}`, `Missing required field "${key}".`);
  }
}

function eventIdOf(value: unknown, path: string): string {
  if (typeof value !== "string" || !EVENT_ID_PATTERN.test(value)) fail("INVALID_WORLD_EVENTS_SNAPSHOT", path, "must be a valid eventId.");
  return value;
}

function instanceIdOf(value: unknown, path: string, eventSequence: number): string {
  if (typeof value !== "string") fail("INVALID_WORLD_EVENTS_SNAPSHOT", path, "must be a string instanceId.");
  const match = INSTANCE_ID_PATTERN.exec(value);
  if (match === null) fail("INVALID_WORLD_EVENTS_SNAPSHOT", path, "instanceId must match world_event_<digits>.");
  const sequence = Number(match[1]);
  if (!Number.isSafeInteger(sequence) || sequence < 1 || sequence > eventSequence) {
    fail("INVALID_WORLD_EVENTS_SEQUENCE", path, `instanceId sequence ${match[1]} is outside 1..eventSequence(${eventSequence}).`);
  }
  return value;
}

function triggerKeyOf(value: unknown, path: string): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 180 || /[\u0000-\u001f]/.test(value)) {
    fail("INVALID_WORLD_EVENTS_SNAPSHOT", path, "triggerKey must be a non-empty single-line string (<=180 chars).");
  }
  return value;
}

function validateActive(raw: unknown, path: string, lastProcessedMinute: number, eventSequence: number): ActiveWorldEventSnapshot {
  if (!isRecord(raw)) fail("INVALID_WORLD_EVENTS_SNAPSHOT", path, "active event must be an object.");
  requireExactKeys(raw, path, ["instanceId", "eventId", "startedAtMinute", "endsAtMinute", "triggerKey"]);
  const instanceId = instanceIdOf(raw.instanceId, `${path}.instanceId`, eventSequence);
  const eventId = eventIdOf(raw.eventId, `${path}.eventId`);
  const startedAtMinute = nonNegativeInt(raw.startedAtMinute, `${path}.startedAtMinute`);
  const endsAtMinute = nonNegativeInt(raw.endsAtMinute, `${path}.endsAtMinute`);
  if (endsAtMinute <= startedAtMinute) fail("INVALID_WORLD_EVENTS_TIME", `${path}.endsAtMinute`, "endsAtMinute must be greater than startedAtMinute.");
  if (startedAtMinute > lastProcessedMinute) fail("INVALID_WORLD_EVENTS_TIME", `${path}.startedAtMinute`, "active event cannot start in the future relative to lastProcessedMinute.");
  if (endsAtMinute <= lastProcessedMinute) fail("INVALID_WORLD_EVENTS_TIME", `${path}.endsAtMinute`, "active event must end after lastProcessedMinute.");
  const triggerKey = triggerKeyOf(raw.triggerKey, `${path}.triggerKey`);
  return { instanceId, eventId, startedAtMinute, endsAtMinute, triggerKey };
}

function validateHistory(raw: unknown, path: string, lastProcessedMinute: number, eventSequence: number): WorldEventHistorySnapshot {
  if (!isRecord(raw)) fail("INVALID_WORLD_EVENTS_SNAPSHOT", path, "history entry must be an object.");
  requireExactKeys(raw, path, ["instanceId", "eventId", "startedAtMinute", "endsAtMinute", "endedAtMinute", "triggerKey", "outcome"]);
  const instanceId = instanceIdOf(raw.instanceId, `${path}.instanceId`, eventSequence);
  const eventId = eventIdOf(raw.eventId, `${path}.eventId`);
  const startedAtMinute = nonNegativeInt(raw.startedAtMinute, `${path}.startedAtMinute`);
  const endsAtMinute = nonNegativeInt(raw.endsAtMinute, `${path}.endsAtMinute`);
  const endedAtMinute = nonNegativeInt(raw.endedAtMinute, `${path}.endedAtMinute`);
  if (endsAtMinute <= startedAtMinute) fail("INVALID_WORLD_EVENTS_TIME", `${path}.endsAtMinute`, "endsAtMinute must be greater than startedAtMinute.");
  if (endedAtMinute < endsAtMinute) fail("INVALID_WORLD_EVENTS_TIME", `${path}.endedAtMinute`, "endedAtMinute cannot precede scheduled endsAtMinute.");
  if (endedAtMinute > lastProcessedMinute) fail("INVALID_WORLD_EVENTS_TIME", `${path}.endedAtMinute`, "history endedAtMinute cannot be in the future.");
  if (raw.outcome !== "completed" && raw.outcome !== "expired") fail("INVALID_WORLD_EVENTS_SNAPSHOT", `${path}.outcome`, "outcome must be completed or expired.");
  const triggerKey = triggerKeyOf(raw.triggerKey, `${path}.triggerKey`);
  return { instanceId, eventId, startedAtMinute, endsAtMinute, endedAtMinute, triggerKey, outcome: raw.outcome };
}

/**
 * 事件运行时的严格快照校验（纯数据、精确字段、时间自洽、实例序号与引用一致）。
 * 不要求 eventId 仍在当前内容包中：删掉一个普通事件不应让旧档失效；运行时对未知事件保留记录、忽略效果。
 */
export function validateWorldEventRuntimeSnapshot(raw: unknown, path = "$.worldEvents"): WorldEventRuntimeSnapshot {
  if (!isRecord(raw)) fail("INVALID_WORLD_EVENTS_SNAPSHOT", path, "worldEvents must be an object.");
  requireExactKeys(raw, path, ["schemaVersion", "lastProcessedMinute", "eventSequence", "activeEvents", "firedOccurrences", "cooldowns", "history"]);
  if (raw.schemaVersion !== WORLD_EVENT_RUNTIME_SNAPSHOT_SCHEMA_VERSION) {
    fail("INVALID_WORLD_EVENTS_SNAPSHOT", `${path}.schemaVersion`, `worldEvents schemaVersion must be ${WORLD_EVENT_RUNTIME_SNAPSHOT_SCHEMA_VERSION}.`);
  }
  const lastProcessedMinute = nonNegativeInt(raw.lastProcessedMinute, `${path}.lastProcessedMinute`);
  const eventSequence = nonNegativeInt(raw.eventSequence, `${path}.eventSequence`);
  if (!Array.isArray(raw.activeEvents)) fail("INVALID_WORLD_EVENTS_SNAPSHOT", `${path}.activeEvents`, "must be an array.");
  if (raw.activeEvents.length > MAX_ACTIVE) fail("INVALID_WORLD_EVENTS_SNAPSHOT", `${path}.activeEvents`, `too many active events (max ${MAX_ACTIVE}).`);
  const activeEvents = raw.activeEvents.map((entry, index) => validateActive(entry, `${path}.activeEvents[${index}]`, lastProcessedMinute, eventSequence));
  const activeIds = new Set<string>();
  const activeEventIds = new Set<string>();
  for (const entry of activeEvents) {
    if (activeIds.has(entry.instanceId)) fail("INVALID_WORLD_EVENTS_SNAPSHOT", `${path}.activeEvents`, `duplicate active instanceId ${entry.instanceId}.`);
    activeIds.add(entry.instanceId);
    if (activeEventIds.has(entry.eventId)) fail("INVALID_WORLD_EVENTS_SNAPSHOT", `${path}.activeEvents`, `event ${entry.eventId} is active more than once.`);
    activeEventIds.add(entry.eventId);
  }
  if (!Array.isArray(raw.firedOccurrences)) fail("INVALID_WORLD_EVENTS_SNAPSHOT", `${path}.firedOccurrences`, "must be an array.");
  if (raw.firedOccurrences.length > WORLD_EVENT_MAX_FIRED_OCCURRENCES) fail("INVALID_WORLD_EVENTS_SNAPSHOT", `${path}.firedOccurrences`, `too many firedOccurrences (max ${WORLD_EVENT_MAX_FIRED_OCCURRENCES}).`);
  const seenOccurrences = new Set<string>();
  const firedOccurrences: string[] = [];
  raw.firedOccurrences.forEach((entry, index) => {
    if (typeof entry !== "string" || !OCCURRENCE_KEY_PATTERN.test(entry)) fail("INVALID_WORLD_EVENTS_SNAPSHOT", `${path}.firedOccurrences[${index}]`, "must be an occurrence key like event_id::sched:... or event_id::random:...");
    if (seenOccurrences.has(entry)) fail("INVALID_WORLD_EVENTS_SNAPSHOT", `${path}.firedOccurrences[${index}]`, `duplicate occurrence key ${entry}.`);
    seenOccurrences.add(entry);
    firedOccurrences.push(entry);
  });
  if (!Array.isArray(raw.cooldowns)) fail("INVALID_WORLD_EVENTS_SNAPSHOT", `${path}.cooldowns`, "must be an array.");
  if (raw.cooldowns.length > MAX_COOLDOWNS) fail("INVALID_WORLD_EVENTS_SNAPSHOT", `${path}.cooldowns`, `too many cooldowns (max ${MAX_COOLDOWNS}).`);
  const seenCooldowns = new Set<string>();
  const cooldowns: WorldEventCooldownSnapshot[] = raw.cooldowns.map((entry, index) => {
    const p = `${path}.cooldowns[${index}]`;
    if (!isRecord(entry)) fail("INVALID_WORLD_EVENTS_SNAPSHOT", p, "cooldown entry must be an object.");
    requireExactKeys(entry, p, ["eventId", "untilMinute"]);
    const eventId = eventIdOf(entry.eventId, `${p}.eventId`);
    if (seenCooldowns.has(eventId)) fail("INVALID_WORLD_EVENTS_SNAPSHOT", `${p}.eventId`, `duplicate cooldown for ${eventId}.`);
    seenCooldowns.add(eventId);
    const untilMinute = nonNegativeInt(entry.untilMinute, `${p}.untilMinute`);
    if (untilMinute <= lastProcessedMinute) fail("INVALID_WORLD_EVENTS_TIME", `${p}.untilMinute`, "cooldown must end after lastProcessedMinute (expired entries should be pruned).");
    return { eventId, untilMinute };
  });
  if (!Array.isArray(raw.history)) fail("INVALID_WORLD_EVENTS_SNAPSHOT", `${path}.history`, "must be an array.");
  if (raw.history.length > WORLD_EVENT_MAX_HISTORY) fail("INVALID_WORLD_EVENTS_SNAPSHOT", `${path}.history`, `too many history records (max ${WORLD_EVENT_MAX_HISTORY}).`);
  const history = raw.history.map((entry, index) => validateHistory(entry, `${path}.history[${index}]`, lastProcessedMinute, eventSequence));
  const allInstanceIds = new Set<string>(activeIds);
  let previousHistoryEnd = -1;
  for (const entry of history) {
    if (allInstanceIds.has(entry.instanceId)) fail("INVALID_WORLD_EVENTS_SNAPSHOT", `${path}.history`, `duplicate instanceId ${entry.instanceId} across active/history.`);
    allInstanceIds.add(entry.instanceId);
    // History is appended when events end; overlapping events may start out of order, so
    // only endedAtMinute is required to be non-decreasing.
    if (entry.endedAtMinute < previousHistoryEnd) fail("INVALID_WORLD_EVENTS_TIME", `${path}.history`, "history must be ordered by non-decreasing endedAtMinute.");
    previousHistoryEnd = entry.endedAtMinute;
  }
  return {
    schemaVersion: WORLD_EVENT_RUNTIME_SNAPSHOT_SCHEMA_VERSION,
    lastProcessedMinute,
    eventSequence,
    activeEvents,
    firedOccurrences,
    cooldowns,
    history,
  };
}
