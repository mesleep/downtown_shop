/**
 * TASK-010A — 天气时间轴：自然窗口 + 合法影响 → 生效窗口与确定性预报（纯函数）。
 *
 * 生效规则（与文档/TASK-010A 一致）：
 * 1. 自然窗口由天气 RNG 逐段滚出，覆盖从首次生成起的所有时间（基线）；自然窗口内部 kind 恒定。
 * 2. 在任意分钟 t：活动影响 = start <= t < end 的影响。priority 大者胜；同 priority 时
 *    influenceId 字典序小者胜；无活动影响时使用自然窗口 kind。自然窗口不参与 priority 比较。
 * 3. 生效窗口 = 当前自然窗口在“所有影响起止边界”切分后、包含 t 的那一段；
 *    边界包含自然窗口起止与落在窗口内部的影响 start/end。相邻段 kind 可能相同（若影响未改变天气）。
 * 4. 预报：从当前生效窗口结束处起，逐段列出未来生效窗口（含影响），直到下一段 start > now+horizon；
 *    最多 maxEntries 条。预报使用当前天气 RNG 状态克隆推演，绝不消费真实 RNG 状态。
 *    若之后没有新增/移除影响，预报与 runtime 实际推进后的天气段完全一致。
 * 5. 预报不跨自然窗口合并窗口；潜在的下一次“天气变化”请取预报中首个与当前 kind 不同的条目。
 */
import { XorShift32Random, type RandomState } from "../random/DeterministicRandom";
import { rollWeatherNaturalWindow } from "./WeatherRandom";
import type { WeatherSeasonResolver } from "./WeatherSeason";
import type {
  WeatherCurrentSnapshot,
  WeatherForecastEntry,
  WeatherInfluence,
  WeatherKind,
  WeatherNaturalWindow,
  WeatherRules,
} from "./WeatherTypes";

export function compareInfluenceIds(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** 在 minute 时胜出的活动影响；没有活动影响返回 null。 */
export function winningInfluenceAt(minute: number, influences: readonly WeatherInfluence[]): WeatherInfluence | null {
  let winner: WeatherInfluence | null = null;
  for (const influence of influences) {
    if (influence.startsAtMinute > minute || influence.endsAtMinute <= minute) continue;
    if (
      winner === null
      || influence.priority > winner.priority
      || (influence.priority === winner.priority && compareInfluenceIds(influence.influenceId, winner.influenceId) < 0)
    ) {
      winner = influence;
    }
  }
  return winner;
}

export function effectiveWeatherKindAt(minute: number, naturalWindow: WeatherNaturalWindow, influences: readonly WeatherInfluence[]): WeatherKind {
  return winningInfluenceAt(minute, influences)?.kind ?? naturalWindow.kind;
}

function uniqueSorted(values: readonly number[]): number[] {
  const sorted = values.slice().sort((left, right) => left - right);
  const result: number[] = [];
  for (const value of sorted) {
    if (result.length === 0 || result[result.length - 1] !== value) result.push(value);
  }
  return result;
}

/**
 * 当前生效窗口：在自然窗口内按影响起止边界切分后包含 atMinute 的那一段。
 * 自然窗口不跨段；若影响未造成 kind 变化也仍保留边界（窗口是“状态决策段”，不等于同 kind 极大区间）。
 */
export function computeCurrentWeatherWindow(
  naturalWindow: WeatherNaturalWindow,
  influences: readonly WeatherInfluence[],
  atMinute: number,
): WeatherCurrentSnapshot {
  const startsAtMinute = naturalWindow.startsAtMinute;
  const endsAtMinute = naturalWindow.endsAtMinute;
  if (!(startsAtMinute <= atMinute && atMinute < endsAtMinute)) {
    throw new Error(`WEATHER_TIMELINE_WINDOW_MISMATCH: minute ${atMinute} is outside natural span [${startsAtMinute}, ${endsAtMinute}).`);
  }
  const boundaries: number[] = [startsAtMinute, endsAtMinute];
  for (const influence of influences) {
    if (influence.startsAtMinute > startsAtMinute && influence.startsAtMinute < endsAtMinute) boundaries.push(influence.startsAtMinute);
    if (influence.endsAtMinute > startsAtMinute && influence.endsAtMinute < endsAtMinute) boundaries.push(influence.endsAtMinute);
  }
  const sorted = uniqueSorted(boundaries);
  let pieceStart = startsAtMinute;
  let pieceEnd = endsAtMinute;
  for (let index = 0; index < sorted.length - 1; index += 1) {
    const lower = sorted[index]!;
    const upper = sorted[index + 1]!;
    if (lower <= atMinute && atMinute < upper) {
      pieceStart = lower;
      pieceEnd = upper;
      break;
    }
  }
  return {
    kind: effectiveWeatherKindAt(atMinute, naturalWindow, influences),
    startsAtMinute: pieceStart,
    endsAtMinute: pieceEnd,
  };
}

/**
 * 把自然窗口内 [fromMinute, naturalWindow.endsAtMinute) 切成生效段。
 * fromMinute 必须落在该自然窗口内；每段 kind 在段内恒定。
 */
export function collectEffectivePiecesForWindow(
  naturalWindow: WeatherNaturalWindow,
  influences: readonly WeatherInfluence[],
  fromMinute: number,
): WeatherForecastEntry[] {
  if (!(naturalWindow.startsAtMinute <= fromMinute && fromMinute < naturalWindow.endsAtMinute)) {
    throw new Error(`WEATHER_TIMELINE_WINDOW_MISMATCH: minute ${fromMinute} is outside natural span [${naturalWindow.startsAtMinute}, ${naturalWindow.endsAtMinute}).`);
  }
  const boundaries: number[] = [fromMinute, naturalWindow.endsAtMinute];
  for (const influence of influences) {
    if (influence.startsAtMinute > fromMinute && influence.startsAtMinute < naturalWindow.endsAtMinute) boundaries.push(influence.startsAtMinute);
    if (influence.endsAtMinute > fromMinute && influence.endsAtMinute < naturalWindow.endsAtMinute) boundaries.push(influence.endsAtMinute);
  }
  const sorted = uniqueSorted(boundaries);
  const pieces: WeatherForecastEntry[] = [];
  for (let index = 0; index < sorted.length - 1; index += 1) {
    const startsAtMinute = sorted[index]!;
    const endsAtMinute = sorted[index + 1]!;
    if (endsAtMinute <= startsAtMinute) continue;
    pieces.push({
      kind: effectiveWeatherKindAt(startsAtMinute, naturalWindow, influences),
      startsAtMinute,
      endsAtMinute,
    });
  }
  return pieces;
}

export interface WeatherForecastInput {
  readonly naturalWindow: WeatherNaturalWindow;
  /** 当前自然窗口已抽取完毕后的天气 RNG 状态（只克隆，不消费）。 */
  readonly rng: RandomState;
  readonly influences: readonly WeatherInfluence[];
  readonly lastProcessedMinute: number;
  readonly rules: WeatherRules;
  readonly seasonAt: WeatherSeasonResolver;
}

/**
 * 确定性精确预报：从当前生效段结束处开始，逐段列出 start <= now+horizonMinutes 的未来生效窗口。
 * - 包含已登记的（含未来的）影响；不消费真实 RNG（克隆 from snapshot 推演后续自然窗口）。
 * - 第一段.start === current.endsAtMinute；段与段首尾相接；达到 maxEntries 即截断。
 * - 若当前段之后第一段的 start 已超出 horizon（例如极短 horizon 或超长当前段），可为空数组。
 */
export function computeWeatherForecast(input: WeatherForecastInput): WeatherForecastEntry[] {
  const { naturalWindow, influences, lastProcessedMinute, rules, seasonAt } = input;
  const current = computeCurrentWeatherWindow(naturalWindow, influences, lastProcessedMinute);
  const horizonEndMinute = lastProcessedMinute + rules.forecast.horizonMinutes;
  if (!Number.isSafeInteger(horizonEndMinute)) {
    throw new Error("WEATHER_TIMELINE_HORIZON_OVERFLOW");
  }
  const maxEntries = rules.forecast.maxEntries;
  const forecast: WeatherForecastEntry[] = [];
  const rng = XorShift32Random.fromSnapshot(input.rng);
  let naturalSpan = naturalWindow;
  let fromMinute = current.endsAtMinute;

  while (forecast.length < maxEntries) {
    if (fromMinute < naturalSpan.endsAtMinute) {
      const pieces = collectEffectivePiecesForWindow(naturalSpan, influences, fromMinute);
      for (const piece of pieces) {
        if (piece.startsAtMinute > horizonEndMinute) return forecast;
        forecast.push({ ...piece });
        if (forecast.length >= maxEntries) return forecast;
      }
      fromMinute = naturalSpan.endsAtMinute;
    }
    const nextStart = naturalSpan.endsAtMinute;
    if (nextStart > horizonEndMinute) break;
    naturalSpan = rollWeatherNaturalWindow(rng, nextStart, rules, seasonAt);
    fromMinute = nextStart;
  }
  return forecast;
}
