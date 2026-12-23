/**
 * TASK-010A — 世界天气运行时（纯 TS，不依赖 Cocos/DOM/Node/墙钟）。
 *
 * 天气是世界环境的唯一权威状态：
 * - 持有自己的 XorShift32Random 实例（独立于 GameSession 的顾客/事件随机流），状态随存档持久化；
 * - 自然窗口按绝对游戏分钟逐段推进：仅在穿越窗口结束边界时消费天气 RNG（kind→duration 两次）；
 * - 当前生效天气 = 自然窗口 + 合法影响（WeatherInfluence）确定性解析；
 * - 预报由 (naturalWindow, rng, influences, rules, season) 纯函数推导，不消费真实 RNG；
 * - 事件/任务只能经 applyInfluence / removeInfluence（TASK-010C 适配器）影响天气，不另建天气变量；
 * - restoreFromSnapshot 直接恢复状态与预报，不重抽、不重放、不读取现实时钟。
 */
import { XorShift32Random, type RandomState } from "../../domain/random/DeterministicRandom";
import { compareWeatherInfluenceIds, validateWeatherInfluence, weatherInfluencesEqual } from "../../domain/weather/WeatherInfluence";
import { validateWeatherRuntimeSnapshot } from "../../domain/weather/WeatherSnapshotValidator";
import { computeCurrentWeatherWindow, computeWeatherForecast, winningInfluenceAt } from "../../domain/weather/WeatherTimeline";
import { rollWeatherNaturalWindow } from "../../domain/weather/WeatherRandom";
import type { WeatherSeasonResolver } from "../../domain/weather/WeatherSeason";
import {
  WEATHER_FORECAST_ACCURACY,
  WEATHER_MAX_INFLUENCES,
  WEATHER_RUNTIME_SNAPSHOT_SCHEMA_VERSION,
  type CurrentWeatherView,
  type WeatherCurrentSnapshot,
  type WeatherForecastEntry,
  type WeatherForecastView,
  type WeatherForecastViewEntry,
  type WeatherInfluence,
  type WeatherKind,
  type WeatherNaturalWindow,
  type WeatherRules,
  type WeatherRuntimeSnapshot,
} from "../../domain/weather/WeatherTypes";

export type WeatherInfluenceApplyResult = "applied" | "unchanged";

export type WeatherRuntimeErrorCode =
  | "WEATHER_RUNTIME_INVALID_START_MINUTE"
  | "WEATHER_RUNTIME_INVALID_SEED"
  | "WEATHER_RUNTIME_INVALID_ADVANCE"
  | "WEATHER_RUNTIME_TIME_REWIND"
  | "WEATHER_INFLUENCE_LIMIT"
  | "WEATHER_INFLUENCE_CONFLICT";

export class WeatherRuntimeError extends Error {
  public constructor(
    public readonly code: WeatherRuntimeErrorCode,
    message: string,
  ) {
    super(`${code}: ${message}`);
    this.name = "WeatherRuntimeError";
  }
}

export interface WeatherRuntimeDependencies {
  /** 已经 validateWeatherRules 校验的规则；运行时不会重新读取资源/配置。 */
  readonly rules: WeatherRules;
  /** 只读既有日历的季节解析器；天气不保存季节状态。 */
  readonly seasonAt: WeatherSeasonResolver;
}

export interface NewWeatherRuntimeOptions extends WeatherRuntimeDependencies {
  readonly startMinute: number;
  /** 独立天气流的初始 xorshift32 状态（由 WeatherBootstrap 的 deriveWeatherSeed 生成，非 0）。 */
  readonly initialSeed: number;
}

const UINT32_MAX = 0xffffffff;

/**
 * 天气运行时只读查询 + 受控影响接口。TASK-010C 事件适配器通过该窄接口影响天气：
 * 事件只能新增/移除本 runtime 内的 WeatherInfluence，不能直接改写当前天气或自然窗口。
 */
export class WeatherRuntime {
  private constructor(
    private readonly rules: WeatherRules,
    private readonly seasonAt: WeatherSeasonResolver,
    private lastProcessedMinute: number,
    private windowSequence: number,
    private naturalWindow: WeatherNaturalWindow,
    private readonly rng: XorShift32Random,
    private influences: WeatherInfluence[],
  ) {
    this.influences = influences.slice().sort((left, right) => compareWeatherInfluenceIds(left.influenceId, right.influenceId));
    this.current = computeCurrentWeatherWindow(this.naturalWindow, this.influences, this.lastProcessedMinute);
    this.forecast = this.computeForecast();
  }

  private current: WeatherCurrentSnapshot;
  private forecast: WeatherForecastEntry[];

  /**
   * 新游戏：从 startMinute 生成第一个自然窗口并抽取一次（kind→duration）。
   * 随机流初始状态由调用方显式提供；不读取 Session RNG。
   */
  public static createNew(options: NewWeatherRuntimeOptions): WeatherRuntime {
    const { rules, seasonAt, startMinute, initialSeed } = options;
    if (!Number.isSafeInteger(startMinute) || startMinute < 0) {
      throw new WeatherRuntimeError("WEATHER_RUNTIME_INVALID_START_MINUTE", `Weather startMinute must be a non-negative safe integer; got ${String(startMinute)}.`);
    }
    if (!Number.isSafeInteger(initialSeed) || initialSeed < 1 || initialSeed > UINT32_MAX) {
      throw new WeatherRuntimeError("WEATHER_RUNTIME_INVALID_SEED", `Weather initialSeed must be an unsigned 32-bit non-zero integer; got ${String(initialSeed)}.`);
    }
    const rng = XorShift32Random.fromSeed(initialSeed);
    const naturalWindow = rollWeatherNaturalWindow(rng, startMinute, rules, seasonAt);
    return new WeatherRuntime(rules, seasonAt, startMinute, 1, naturalWindow, rng, []);
  }

  /**
   * 严格恢复：先 validateWeatherRuntimeSnapshot 校验形状/范围/季节/预报一致性，再按原状态构造。
   * 不调用任何 roll，不消费 RNG；恢复后 current/forecast/influences/rng 与快照逐字段一致。
   */
  public static restoreFromSnapshot(raw: unknown, dependencies: WeatherRuntimeDependencies): WeatherRuntime {
    const snapshot = validateWeatherRuntimeSnapshot(raw, { rules: dependencies.rules, seasonAt: dependencies.seasonAt });
    const rng = XorShift32Random.fromSnapshot(snapshot.rng);
    return new WeatherRuntime(
      dependencies.rules,
      dependencies.seasonAt,
      snapshot.lastProcessedMinute,
      snapshot.windowSequence,
      { ...snapshot.naturalWindow },
      rng,
      snapshot.influences.map((entry) => ({ ...entry })),
    );
  }

  public getLastProcessedMinute(): number {
    return this.lastProcessedMinute;
  }

  public getWindowSequence(): number {
    return this.windowSequence;
  }

  /** 独立天气 RNG 状态的只读副本（测试/诊断用；不用于业务判定）。 */
  public getRandomState(): RandomState {
    return this.rng.snapshot();
  }

  public getNaturalWindow(): WeatherNaturalWindow {
    return { ...this.naturalWindow };
  }

  public getInfluences(): readonly WeatherInfluence[] {
    return this.influences.map((entry) => ({ ...entry }));
  }

  public getKindLabel(kind: WeatherKind): string {
    return this.rules.kinds[kind].label;
  }

  /** 当前生效天气视图（含 label / 剩余分钟 / 自然基线 / 获胜影响）。 */
  public getCurrentWeather(): CurrentWeatherView {
    const atMinute = this.lastProcessedMinute;
    const winner = winningInfluenceAt(atMinute, this.influences);
    return {
      atMinute,
      kind: this.current.kind,
      label: this.rules.kinds[this.current.kind].label,
      startsAtMinute: this.current.startsAtMinute,
      endsAtMinute: this.current.endsAtMinute,
      remainingMinutes: this.current.endsAtMinute - atMinute,
      naturalKind: this.naturalWindow.kind,
      source: winner === null ? "natural" : "influence",
      influenceId: winner === null ? null : winner.influenceId,
    };
  }

  /**
   * 确定性精确预报视图（不消费 RNG）。horizon/accuracy 规则随规则包；entries 已含 label。
   * 返回新对象/新数组，调用方修改不会影响内部状态。
   */
  public getForecast(): WeatherForecastView {
    const entries: WeatherForecastViewEntry[] = this.forecast.map((entry) => ({
      kind: entry.kind,
      label: this.rules.kinds[entry.kind].label,
      startsAtMinute: entry.startsAtMinute,
      endsAtMinute: entry.endsAtMinute,
    }));
    return {
      generatedAtMinute: this.lastProcessedMinute,
      horizonMinutes: this.rules.forecast.horizonMinutes,
      horizonEndsAtMinute: this.lastProcessedMinute + this.rules.forecast.horizonMinutes,
      accuracy: WEATHER_FORECAST_ACCURACY,
      entries,
    };
  }

  /** 当前生效段、自然窗口、RNG、影响、预报的完整只读快照（深拷贝；进入统一存档 weather section）。 */
  public exportSnapshot(): WeatherRuntimeSnapshot {
    return {
      schemaVersion: WEATHER_RUNTIME_SNAPSHOT_SCHEMA_VERSION,
      lastProcessedMinute: this.lastProcessedMinute,
      windowSequence: this.windowSequence,
      current: { ...this.current },
      naturalWindow: { ...this.naturalWindow },
      rng: this.rng.snapshot(),
      influences: this.influences.map((entry) => ({ ...entry })),
      forecast: this.forecast.map((entry) => ({ ...entry })),
    };
  }

  /** 推进到绝对游戏分钟。快进等价于逐分钟推进：只在自然窗口边界消费天气 RNG、清除过期影响。 */
  public advanceTo(absMinute: number): void {
    if (!Number.isSafeInteger(absMinute) || absMinute < 0) {
      throw new WeatherRuntimeError("WEATHER_RUNTIME_INVALID_ADVANCE", `Weather advance target must be a non-negative safe integer; got ${String(absMinute)}.`);
    }
    if (absMinute < this.lastProcessedMinute) {
      throw new WeatherRuntimeError("WEATHER_RUNTIME_TIME_REWIND", `Cannot rewind weather from minute ${this.lastProcessedMinute} to ${absMinute}.`);
    }
    if (absMinute === this.lastProcessedMinute) return;
    while (this.lastProcessedMinute < absMinute) {
      if (absMinute < this.naturalWindow.endsAtMinute) {
        this.lastProcessedMinute = absMinute;
        break;
      }
      // 到达（或越过）自然窗口边界：先推进到边界，再用天气 RNG 生成下一自然窗口。
      this.lastProcessedMinute = this.naturalWindow.endsAtMinute;
      this.naturalWindow = rollWeatherNaturalWindow(this.rng, this.lastProcessedMinute, this.rules, this.seasonAt);
      this.windowSequence += 1;
      this.pruneExpiredInfluences();
    }
    this.pruneExpiredInfluences();
    this.current = computeCurrentWeatherWindow(this.naturalWindow, this.influences, this.lastProcessedMinute);
    this.forecast = this.computeForecast();
  }

  /**
   * 合法影响入口（唯一允许事件/任务改变天气的写 API；TASK-010C 适配器调用）。
   * - 先严格校验；非法输入抛 WeatherInfluenceValidationError，不修改任何状态。
   * - 相同 influenceId 且字段完全一致 → 幂等 "unchanged"；字段不同 → WeatherRuntimeError(WEATHER_INFLUENCE_CONFLICT)。
   * - 影响数量上限 WEATHER_MAX_INFLUENCES；达到上限抛 WEATHER_INFLUENCE_LIMIT。
   * - 新影响立即参与 current/forecast 重算；未来开始的影响只影响预报。
   */
  public applyInfluence(raw: unknown): WeatherInfluenceApplyResult {
    const influence = validateWeatherInfluence(raw, { requireActiveAtMinute: this.lastProcessedMinute });
    const existing = this.influences.find((entry) => entry.influenceId === influence.influenceId);
    if (existing !== undefined) {
      if (weatherInfluencesEqual(existing, influence)) return "unchanged";
      throw new WeatherRuntimeError(
        "WEATHER_INFLUENCE_CONFLICT",
        `Influence "${influence.influenceId}" already exists with different fields; remove it before applying a changed influence.`,
      );
    }
    if (this.influences.length >= WEATHER_MAX_INFLUENCES) {
      throw new WeatherRuntimeError("WEATHER_INFLUENCE_LIMIT", `At most ${WEATHER_MAX_INFLUENCES} active/scheduled weather influences are supported.`);
    }
    this.influences = this.influences.concat([influence]).sort((left, right) => compareWeatherInfluenceIds(left.influenceId, right.influenceId));
    this.recomputeDerivedState();
    return "applied";
  }

  /** 按 influenceId 移除；返回是否移除成功。未知 ID 不改变状态。 */
  public removeInfluence(influenceId: string): boolean {
    if (typeof influenceId !== "string") return false;
    const next = this.influences.filter((entry) => entry.influenceId !== influenceId);
    if (next.length === this.influences.length) return false;
    this.influences = next;
    this.recomputeDerivedState();
    return true;
  }

  /** 移除某个 source（如结束的事件实例）拥有的全部影响；返回移除数量。 */
  public removeInfluencesBySource(sourceId: string): number {
    if (typeof sourceId !== "string") return 0;
    const next = this.influences.filter((entry) => entry.sourceId !== sourceId);
    const removed = this.influences.length - next.length;
    if (removed === 0) return 0;
    this.influences = next;
    this.recomputeDerivedState();
    return removed;
  }

  private recomputeDerivedState(): void {
    this.current = computeCurrentWeatherWindow(this.naturalWindow, this.influences, this.lastProcessedMinute);
    this.forecast = this.computeForecast();
  }

  private pruneExpiredInfluences(): void {
    const kept = this.influences.filter((entry) => entry.endsAtMinute > this.lastProcessedMinute);
    if (kept.length !== this.influences.length) this.influences = kept;
  }

  private computeForecast(): WeatherForecastEntry[] {
    return computeWeatherForecast({
      naturalWindow: this.naturalWindow,
      rng: this.rng.snapshot(),
      influences: this.influences,
      lastProcessedMinute: this.lastProcessedMinute,
      rules: this.rules,
      seasonAt: this.seasonAt,
    });
  }
}
