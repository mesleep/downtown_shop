/**
 * TASK-010A — 事件 → 天气的窄适配接口（TASK-010C 接线用；本任务不改事件 pack/validator）。
 *
 * 设计边界：
 * - 事件内容最终只能映射成 WeatherInfluence（sourceId/kind/start/end/priority）并交给
 *   WeatherRuntime.applyInfluence；事件系统不保存第二份天气变量，也不直接改自然窗口。
 * - 010C 在推进 worldEvents 后，从“仍活动的事件定义里的天气效果”投影出 desired 列表，
 *   调用 adapter.sync(desired)。适配器只管理自己命名空间（influenceId 以 weather_event: 开头）的影响；
 *   其它来源（手工/任务/测试）的合法影响不受影响。
 * - sync 幂等：已存在且字段一致 → unchanged；结束时事件消失/效果变化 → 移除或替换；
 *   已到期（endsAtMinute <= weather.lastProcessedMinute）的 desired 效果会被跳过。
 * - 影响本身随 weather section 持久化；读档后适配器无需重建状态，再 sync 同一投影即可幂等对齐。
 */
import {
  compareWeatherInfluenceIds,
  validateWeatherInfluence,
  weatherInfluencesEqual,
  WeatherInfluenceValidationError,
} from "../../domain/weather/WeatherInfluence";
import type { WeatherInfluence, WeatherKind } from "../../domain/weather/WeatherTypes";
import { WEATHER_INFLUENCE_SOURCE_ID_PATTERN } from "../../domain/weather/WeatherTypes";

/** WeatherRuntime 通过结构满足该端口；测试可用内存桩。 */
export interface WeatherInfluencePort {
  getLastProcessedMinute(): number;
  getInfluences(): readonly WeatherInfluence[];
  applyInfluence(influence: WeatherInfluence): "applied" | "unchanged";
  removeInfluence(influenceId: string): boolean;
  removeInfluencesBySource(sourceId: string): number;
}

/** 事件 side 的合法天气效果（010C 从活动事件定义投影；不含任何脚本/表达式）。 */
export interface EventWeatherEffect {
  /** 活动事件实例 ID（WorldEventRuntime 的 instanceId，如 world_event_000003）。 */
  readonly eventInstanceId: string;
  /** 事件定义 effects 数组中的 0-based 下标；与 instanceId 共同构成稳定 influenceId。 */
  readonly effectIndex: number;
  readonly kind: WeatherKind;
  readonly startsAtMinute: number;
  readonly endsAtMinute: number;
  readonly priority: number;
}

export const EVENT_WEATHER_INFLUENCE_PREFIX = "weather_event:" as const;

export type WeatherInfluenceAdapterErrorCode = "WEATHER_EVENT_EFFECT_INVALID" | "WEATHER_EVENT_EFFECT_DUPLICATE";

export class WeatherInfluenceAdapterError extends Error {
  public constructor(
    public readonly code: WeatherInfluenceAdapterErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "WeatherInfluenceAdapterError";
  }
}

export interface WeatherInfluenceSyncResult {
  readonly applied: readonly string[];
  readonly removed: readonly string[];
  readonly unchanged: readonly string[];
}

/** 把事件效果投影为确定性 influence：influenceId = weather_event:<eventInstanceId>:<effectIndex>。 */
export function createEventWeatherInfluence(effect: EventWeatherEffect): WeatherInfluence {
  if (typeof effect.eventInstanceId !== "string" || !WEATHER_INFLUENCE_SOURCE_ID_PATTERN.test(effect.eventInstanceId)) {
    throw new WeatherInfluenceAdapterError("WEATHER_EVENT_EFFECT_INVALID", `Event instance id ${JSON.stringify(effect.eventInstanceId)} is not a valid weather influence sourceId.`);
  }
  if (!Number.isSafeInteger(effect.effectIndex) || effect.effectIndex < 0) {
    throw new WeatherInfluenceAdapterError("WEATHER_EVENT_EFFECT_INVALID", `effectIndex must be a non-negative safe integer; got ${String(effect.effectIndex)}.`);
  }
  return {
    influenceId: `${EVENT_WEATHER_INFLUENCE_PREFIX}${effect.eventInstanceId}:${effect.effectIndex}`,
    sourceId: effect.eventInstanceId,
    kind: effect.kind,
    startsAtMinute: effect.startsAtMinute,
    endsAtMinute: effect.endsAtMinute,
    priority: effect.priority,
  };
}

/**
 * 将活动事件的天气效果同步进 WeatherRuntime。desired 必须是“全部活动事件天气效果”的完整投影。
 * 默认只管理 influenceId 以 weather_event: 开头的影响；可以通过构造参数注入自定义 owned 判定。
 */
export class EventWeatherInfluenceAdapter {
  public constructor(
    private readonly port: WeatherInfluencePort,
    private readonly isOwned: (influence: WeatherInfluence) => boolean = (influence) => influence.influenceId.startsWith(EVENT_WEATHER_INFLUENCE_PREFIX),
  ) {}

  public sync(activeEffects: readonly EventWeatherEffect[]): WeatherInfluenceSyncResult {
    const now = this.port.getLastProcessedMinute();
    const desired = new Map<string, WeatherInfluence>();
    for (let index = 0; index < activeEffects.length; index += 1) {
      const candidate = createEventWeatherInfluence(activeEffects[index]!);
      let validated: WeatherInfluence;
      try {
        validated = validateWeatherInfluence(candidate, { requireActiveAtMinute: now, path: `$.effects[${index}]` });
      } catch (error: unknown) {
        if (error instanceof WeatherInfluenceValidationError && error.code === "WEATHER_INFLUENCE_EXPIRED") {
          // 已到期效果不应用；如旧影响仍在 port 中，会在下面的对账中按 desired 缺失被移除。
          continue;
        }
        throw error;
      }
      if (desired.has(validated.influenceId)) {
        throw new WeatherInfluenceAdapterError(
          "WEATHER_EVENT_EFFECT_DUPLICATE",
          `Two active weather effects map to the same influenceId "${validated.influenceId}"; effectIndex must be unique within an event instance.`,
        );
      }
      desired.set(validated.influenceId, validated);
    }

    const applied: string[] = [];
    const removed: string[] = [];
    const unchanged: string[] = [];

    // 1) 先移除不再需要/字段已变化的自有影响（保证冲突 ID 可被替换，也保证上限不因陈旧项占满）。
    for (const existing of this.port.getInfluences()) {
      if (!this.isOwned(existing)) continue;
      const target = desired.get(existing.influenceId);
      if (target === undefined || !weatherInfluencesEqual(existing, target)) {
        if (this.port.removeInfluence(existing.influenceId)) removed.push(existing.influenceId);
      }
    }

    // 2) 按 influenceId 升序应用，保证结果与事件定义顺序/插入顺序无关。
    const targets = Array.from(desired.values()).sort((left, right) => compareWeatherInfluenceIds(left.influenceId, right.influenceId));
    for (const target of targets) {
      const result = this.port.applyInfluence(target);
      if (result === "applied") applied.push(target.influenceId);
      else unchanged.push(target.influenceId);
    }
    return { applied, removed, unchanged };
  }
}
