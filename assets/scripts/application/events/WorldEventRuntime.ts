import { eligible, type Memory, type Stories, type EmploymentStoryFacts } from "./CharacterStory";
import type { CalendarConfig } from "../../domain/time/GameCalendar";
import type {
  ActiveWorldEventSnapshot,
  WorldEventCooldownSnapshot,
  WorldEventDefinition,
  WorldEventEffectType,
  WorldEventHistorySnapshot,
  WorldEventPack,
  WorldEventRuntimeSnapshot,
  WorldEventWeatherEffectProjection,
} from "../../domain/events/WorldEventTypes";
import {
  WORLD_EVENT_MAX_FIRED_OCCURRENCES,
  WORLD_EVENT_MAX_HISTORY,
  WORLD_EVENT_RUNTIME_SNAPSHOT_SCHEMA_VERSION,
} from "../../domain/events/WorldEventTypes";
import {
  validateWorldEventPack,
  type WorldEventValidationContext,
} from "../../domain/events/WorldEventValidator";
import { validateWorldEventRuntimeSnapshot } from "../../domain/events/WorldEventSnapshotValidator";
import { isWeatherKind } from "../../domain/weather/WeatherTypes";

export interface WorldEventRandomSource {
  nextUint32(): number;
}

/** 条件读取器：只读世界状态；不推进时间、不改经济/收银。 */
export interface WorldEventConditionState {
  getCompletedOrders(): number;
  getShopLevel(): number;
  getWalletCents(): number;
}

export interface ActiveWorldEventView {
  readonly eventId: string;
  readonly name: string;
  readonly category: WorldEventDefinition["category"];
  readonly priority: number;
  readonly icon: string | null;
  readonly startedAtMinute: number;
  readonly endsAtMinute: number;
  readonly remainingMinutes: number;
}

export interface WorldEventSchedulerHooks {
  readonly calendar: Pick<CalendarConfig, "daysPerSeason" | "seasonOrder">;
  readonly conditions: WorldEventConditionState;
  readonly random: WorldEventRandomSource;
}

const BPS_BASE = 10_000;
const MAX_EFFECT_BPS = 100_000_000;

function clampBps(value: number): number {
  if (!Number.isFinite(value)) return MAX_EFFECT_BPS;
  return Math.max(0, Math.min(MAX_EFFECT_BPS, Math.round(value)));
}

function conditionsMet(def: WorldEventDefinition, state: WorldEventConditionState): boolean {
  for (const condition of def.trigger.conditions) {
    switch (condition.type) {
      case "min_completed_orders":
        if (state.getCompletedOrders() < condition.value) return false;
        break;
      case "min_shop_level":
        if (state.getShopLevel() < condition.value) return false;
        break;
      case "min_wallet_cents":
        if (state.getWalletCents() < condition.value) return false;
        break;
      case "max_wallet_cents":
        if (state.getWalletCents() > condition.value) return false;
        break;
      default:
        return false;
    }
  }
  return true;
}

/**
 * TASK-009C 世界事件运行时（纯 TS，不依赖 Cocos/DOM/墙钟）。
 *
 * - 统一游戏分钟推进：先结束到期事件（效果立即恢复/转为历史/开始冷却），再触发当前分钟排期或随机事件。
 * - 随机触发只消费注入的 Session 确定性随机源；不另建 RNG 状态；恢复快照时绝不重新抽取。
 * - 多个活动事件的效果按乘法叠加；supplier_availability 采用“最严格优先”（任一 0 即停供）。
 * - 事件定义可增删：快照按 eventId 保留；未知 eventId 的活动/历史记录不会让旧档失效，只忽略其效果。
 * - 冷却、已触发 occurrence、优先级、历史、实例序号和活动剩余时间都写入快照并可精确恢复。
 */
export class WorldEventRuntime {
  private constructor(
    private readonly definitions: readonly WorldEventDefinition[],
    private readonly definitionById: ReadonlyMap<string, WorldEventDefinition>,
    public readonly packVersion: string,
    private readonly calendar: Pick<CalendarConfig, "daysPerSeason" | "seasonOrder">,
    private readonly conditionState: WorldEventConditionState,
    private readonly random: WorldEventRandomSource,
    private lastProcessedMinute: number,
    private eventSequence: number,
    private activeEvents: ActiveWorldEventSnapshot[],
    private firedOccurrences: string[],
    private cooldowns: WorldEventCooldownSnapshot[],
    private history: WorldEventHistorySnapshot[],
  ) {}

  public static createNew(
    packRaw: unknown,
    context: WorldEventValidationContext,
    hooks: WorldEventSchedulerHooks,
    startMinute: number,
  ): WorldEventRuntime {
    if (!Number.isSafeInteger(startMinute) || startMinute < 0) throw new Error("WORLD_EVENT_INVALID_START_MINUTE");
    const pack: WorldEventPack = validateWorldEventPack(packRaw, context);
    const runtime = new WorldEventRuntime(
      pack.events, new Map(pack.events.map((event) => [event.eventId, event])), pack.packVersion,
      hooks.calendar, hooks.conditions, hooks.random,
      startMinute - 1, 0, [], [], [], [],
    );
    runtime.advanceTo(startMinute);
    return runtime;
  }

  public static restoreFromSnapshot(
    packRaw: unknown,
    context: WorldEventValidationContext,
    hooks: WorldEventSchedulerHooks,
    rawSnapshot: unknown,
  ): WorldEventRuntime {
    const pack: WorldEventPack = validateWorldEventPack(packRaw, context);
    const snapshot = validateWorldEventRuntimeSnapshot(rawSnapshot);
    return new WorldEventRuntime(
      pack.events, new Map(pack.events.map((event) => [event.eventId, event])), pack.packVersion,
      hooks.calendar, hooks.conditions, hooks.random,
      snapshot.lastProcessedMinute, snapshot.eventSequence,
      snapshot.activeEvents.map((entry) => ({ ...entry })),
      [...snapshot.firedOccurrences],
      snapshot.cooldowns.map((entry) => ({ ...entry })),
      snapshot.history.map((entry) => ({ ...entry })),
    );
  }

  public nextConversation(pack: Stories, history: readonly Memory[], place:string, actor:string, onDuty:boolean, meeting:number,facts?:EmploymentStoryFacts|null) {
    return eligible(pack, history, this.lastProcessedMinute, place, actor, onDuty, meeting,facts);
  }

  public getLastProcessedMinute(): number {
    return this.lastProcessedMinute;
  }

  public getEventSequence(): number {
    return this.eventSequence;
  }

  public getDefinition(eventId: string): WorldEventDefinition | null {
    return this.definitionById.get(eventId) ?? null;
  }

  public getDefinitions(): readonly WorldEventDefinition[] {
    return this.definitions;
  }

  /** 推进到绝对游戏分钟；逐分钟处理，确保排期/随机/到期不会因跳帧而错过或重抽。 */
  public advanceTo(absMinute: number): void {
    if (!Number.isSafeInteger(absMinute) || absMinute < 0) throw new Error("WORLD_EVENT_INVALID_ADVANCE");
    if (absMinute < this.lastProcessedMinute) throw new Error("WORLD_EVENT_TIME_REWIND");
    while (this.lastProcessedMinute < absMinute) {
      this.lastProcessedMinute += 1;
      this.step(this.lastProcessedMinute);
    }
  }

  private step(minute: number): void {
    this.expireCooldowns(minute);
    this.expireActiveEvents(minute);
    this.triggerScheduledEvents(minute);
    this.triggerRandomEvents(minute);
  }

  private expireCooldowns(minute: number): void {
    if (this.cooldowns.length === 0) return;
    this.cooldowns = this.cooldowns.filter((entry) => entry.untilMinute > minute);
  }

  private expireActiveEvents(minute: number): void {
    if (this.activeEvents.length === 0) return;
    const remaining: ActiveWorldEventSnapshot[] = [];
    const ending: ActiveWorldEventSnapshot[] = [];
    for (const active of this.activeEvents) {
      if (active.endsAtMinute <= minute) ending.push(active);
      else remaining.push(active);
    }
    if (ending.length === 0) return;
    this.activeEvents = remaining;
    // Keep a stable history order by actual end minute, then priority desc, then eventId.
    ending.sort((left, right) => {
      if (left.endsAtMinute !== right.endsAtMinute) return left.endsAtMinute - right.endsAtMinute;
      const lp = this.definitionById.get(left.eventId)?.priority ?? -1;
      const rp = this.definitionById.get(right.eventId)?.priority ?? -1;
      if (lp !== rp) return rp - lp;
      return left.eventId < right.eventId ? -1 : left.eventId > right.eventId ? 1 : 0;
    });
    for (const active of ending) {
      this.history.push({
        instanceId: active.instanceId,
        eventId: active.eventId,
        startedAtMinute: active.startedAtMinute,
        endsAtMinute: active.endsAtMinute,
        endedAtMinute: active.endsAtMinute,
        triggerKey: active.triggerKey,
        outcome: "completed",
      });
      const definition = this.definitionById.get(active.eventId);
      if (definition !== undefined) {
        const untilMinute = active.endsAtMinute + definition.cooldownDays * 1440;
        if (untilMinute > minute) this.setCooldown(active.eventId, untilMinute);
      }
    }
    if (this.history.length > WORLD_EVENT_MAX_HISTORY) this.history = this.history.slice(-WORLD_EVENT_MAX_HISTORY);
  }

  private setCooldown(eventId: string, untilMinute: number): void {
    this.cooldowns = this.cooldowns.filter((entry) => entry.eventId !== eventId);
    this.cooldowns.push({ eventId, untilMinute });
  }

  private cooldownUntil(eventId: string): number | null {
    return this.cooldowns.find((entry) => entry.eventId === eventId)?.untilMinute ?? null;
  }

  private isActive(eventId: string): boolean {
    return this.activeEvents.some((entry) => entry.eventId === eventId);
  }

  private startEvent(definition: WorldEventDefinition, minute: number, triggerKey: string): void {
    this.eventSequence += 1;
    const instanceId = `world_event_${String(this.eventSequence).padStart(6, "0")}`;
    this.activeEvents.push({
      instanceId,
      eventId: definition.eventId,
      startedAtMinute: minute,
      endsAtMinute: minute + definition.durationMinutes,
      triggerKey,
    });
    if (!this.firedOccurrences.includes(triggerKey)) {
      this.firedOccurrences.push(triggerKey);
      if (this.firedOccurrences.length > WORLD_EVENT_MAX_FIRED_OCCURRENCES) {
        this.firedOccurrences = this.firedOccurrences.slice(-WORLD_EVENT_MAX_FIRED_OCCURRENCES);
      }
    }
  }

  private scheduledStartMinute(def: WorldEventDefinition, minute: number): number | null {
    if (def.trigger.type !== "scheduled") return null;
    const trigger = def.trigger;
    const daysPerSeason = this.calendar.daysPerSeason;
    const seasonOrder = this.calendar.seasonOrder;
    const seasonIndex = seasonOrder.indexOf(trigger.season);
    if (seasonIndex < 0 || !Number.isSafeInteger(daysPerSeason) || daysPerSeason <= 0) return null;
    const totalDays = daysPerSeason * seasonOrder.length;
    if (totalDays <= 0) return null;
    const currentDay = Math.floor(minute / 1440);
    const yearCycle = Math.floor(currentDay / totalDays);
    const startDay = yearCycle * totalDays + seasonIndex * daysPerSeason + (trigger.dayRange[0] - 1);
    return startDay * 1440 + trigger.startMinuteOfDay;
  }

  private triggerScheduledEvents(minute: number): void {
    for (const def of this.definitions) {
      if (def.trigger.type !== "scheduled") continue;
      const startAbs = this.scheduledStartMinute(def, minute);
      if (startAbs === null || startAbs !== minute) continue;
      if (this.isActive(def.eventId)) continue;
      const cooldown = this.cooldownUntil(def.eventId);
      if (cooldown !== null && cooldown > minute) continue;
      if (!conditionsMet(def, this.conditionState)) continue;
      const currentDay = Math.floor(minute / 1440);
      const totalDays = this.calendar.daysPerSeason * this.calendar.seasonOrder.length;
      const yearCycle = Math.floor(currentDay / totalDays);
      const triggerKey = `${def.eventId}::sched:${yearCycle}:${def.trigger.season}:${def.trigger.dayRange[0]}-${def.trigger.dayRange[1]}`;
      if (this.firedOccurrences.includes(triggerKey)) continue;
      this.startEvent(def, minute, triggerKey);
    }
  }

  private triggerRandomEvents(minute: number): void {
    const randomDefs = this.definitions
      .filter((def) => def.trigger.type === "random")
      .slice()
      .sort((left, right) => right.priority - left.priority || (left.eventId < right.eventId ? -1 : left.eventId > right.eventId ? 1 : 0));
    for (const def of randomDefs) {
      if (def.trigger.type !== "random") continue;
      if (minute % def.trigger.checkIntervalMinutes !== 0) continue;
      if (this.isActive(def.eventId)) continue;
      const cooldown = this.cooldownUntil(def.eventId);
      if (cooldown !== null && cooldown > minute) continue;
      if (!conditionsMet(def, this.conditionState)) continue;
      const roll = Math.floor(this.random.nextUint32() % BPS_BASE);
      if (roll >= def.trigger.chanceBps) continue;
      this.startEvent(def, minute, `${def.eventId}::random:${minute}`);
    }
  }

  /** HUD 用：按优先级降序、开始时间/ID 稳定排序；只返回当前定义仍存在的活动事件。 */
  public getActiveEventViews(): readonly ActiveWorldEventView[] {
    const views: ActiveWorldEventView[] = [];
    for (const active of this.activeEvents) {
      const def = this.definitionById.get(active.eventId);
      if (def === undefined) continue;
      views.push({
        eventId: active.eventId,
        name: def.name,
        category: def.category,
        priority: def.priority,
        icon: def.visuals?.icon ?? null,
        startedAtMinute: active.startedAtMinute,
        endsAtMinute: active.endsAtMinute,
        remainingMinutes: Math.max(0, active.endsAtMinute - this.lastProcessedMinute),
      });
    }
    views.sort((left, right) => right.priority - left.priority || left.startedAtMinute - right.startedAtMinute || (left.eventId < right.eventId ? -1 : left.eventId > right.eventId ? 1 : 0));
    return views;
  }

  public getHistory(): WorldEventRuntimeSnapshot["history"] {
    return this.history.map((entry) => ({ ...entry }));
  }

  /**
   * TASK-010C：活动事件中 `weather_override` 效果的只读投影（不修改事件/天气状态，不消费随机）。
   * - eventInstanceId/sourceId 用活动实例 ID；effectIndex 用事件定义 effects 数组下标；
   * - 有效期取活动实例的 startedAtMinute..endsAtMinute；priority = effect.value（0..1_000_000）；
   * - 只返回定义仍存在的活动事件（未知 eventId 保留记录但无效果，与 009C 语义一致）。
   * 由 EventWeatherInfluenceAdapter.sync 转为 WeatherInfluence 写入 WeatherRuntime（唯一天气权威）。
   */
  public getActiveWeatherEffects(): readonly WorldEventWeatherEffectProjection[] {
    const projections: WorldEventWeatherEffectProjection[] = [];
    for (const active of this.activeEvents) {
      const definition = this.definitionById.get(active.eventId);
      if (definition === undefined) continue;
      for (let effectIndex = 0; effectIndex < definition.effects.length; effectIndex += 1) {
        const effect = definition.effects[effectIndex]!;
        if (effect.type !== "weather_override") continue;
        if (!isWeatherKind(effect.targetId)) continue;
        projections.push({
          eventInstanceId: active.instanceId,
          effectIndex,
          kind: effect.targetId,
          startsAtMinute: active.startedAtMinute,
          endsAtMinute: active.endsAtMinute,
          priority: effect.value,
        });
      }
    }
    return projections;
  }

  public getCooldowns(): WorldEventRuntimeSnapshot["cooldowns"] {
    return this.cooldowns.map((entry) => ({ ...entry }));
  }

  // ---- Effect readers (the only effect execution path; all are whitelisted) ---------------------

  private multiplierFor(type: WorldEventEffectType, predicate: (eventId: string, targetId: string, archetypeId?: string) => boolean): number {
    let result = BPS_BASE;
    for (const active of this.activeEvents) {
      const def = this.definitionById.get(active.eventId);
      if (def === undefined) continue;
      for (const effect of def.effects) {
        if (effect.type !== type) continue;
        if (!predicate(active.eventId, effect.targetId, effect.archetypeId)) continue;
        result = clampBps(result * Math.round(effect.value * BPS_BASE) / BPS_BASE);
      }
    }
    return result;
  }

  public getCategoryDemandMultiplierBps(categoryId: string): number {
    return this.multiplierFor("category_demand_multiplier", (_eventId, targetId) => targetId === categoryId);
  }

  public getItemDemandMultiplierBps(itemId: string): number {
    return this.multiplierFor("item_demand_multiplier", (_eventId, targetId) => targetId === itemId);
  }

  public getCategoryPriceAcceptanceMultiplierBps(categoryId: string): number {
    return this.multiplierFor("category_price_acceptance_multiplier", (_eventId, targetId) => targetId === categoryId);
  }

  /** shop_footfall_multiplier 与（未限定 archetype 的）customer_spawn_multiplier 相乘，作用于生成概率。 */
  public getSpawnProbabilityMultiplierBps(shopId: string): number {
    const footfall = this.multiplierFor("shop_footfall_multiplier", (_eventId, targetId) => targetId === shopId);
    const spawn = this.multiplierFor("customer_spawn_multiplier", (_eventId, targetId, archetypeId) => targetId === shopId && archetypeId === undefined);
    return clampBps(footfall * spawn / BPS_BASE);
  }

  /** 按原型加权生成：仅 archetypeId 命中该顾客原型的 customer_spawn_multiplier。 */
  public getArchetypeSpawnWeightMultiplierBps(shopId: string, archetypeId: string): number {
    return this.multiplierFor("customer_spawn_multiplier", (_eventId, targetId, effectArchetype) => targetId === shopId && effectArchetype === archetypeId);
  }

  /** 任一活动事件把该供应商置 0 即停供（最严格优先）；否则可用。 */
  public isSupplierAvailable(supplierId: string): boolean {
    for (const active of this.activeEvents) {
      const def = this.definitionById.get(active.eventId);
      if (def === undefined) continue;
      for (const effect of def.effects) {
        if (effect.type === "supplier_availability" && effect.targetId === supplierId && effect.value === 0) return false;
      }
    }
    return true;
  }

  public hasActiveEffect(type: WorldEventEffectType, targetId?: string): boolean {
    for (const active of this.activeEvents) {
      const def = this.definitionById.get(active.eventId);
      if (def === undefined) continue;
      for (const effect of def.effects) {
        if (effect.type === type && (targetId === undefined || effect.targetId === targetId)) return true;
      }
    }
    return false;
  }

  /** 完整、严格、可往返的快照；不包含 RNG（Session.random 是唯一随机源）或任何函数/闭包。 */
  public exportSnapshot(): WorldEventRuntimeSnapshot {
    return {
      schemaVersion: WORLD_EVENT_RUNTIME_SNAPSHOT_SCHEMA_VERSION,
      lastProcessedMinute: this.lastProcessedMinute,
      eventSequence: this.eventSequence,
      activeEvents: this.activeEvents.map((entry) => ({ ...entry })),
      firedOccurrences: [...this.firedOccurrences],
      cooldowns: this.cooldowns.map((entry) => ({ ...entry })),
      history: this.history.map((entry) => ({ ...entry })),
    };
  }

  /** 严格恢复（由 createRestored... 调用的标准入口）；不触发、不抽随机、不读取现实时钟。 */
  public restoreSnapshot(raw: unknown): void {
    const snapshot = validateWorldEventRuntimeSnapshot(raw);
    this.lastProcessedMinute = snapshot.lastProcessedMinute;
    this.eventSequence = snapshot.eventSequence;
    this.activeEvents = snapshot.activeEvents.map((entry) => ({ ...entry }));
    this.firedOccurrences = [...snapshot.firedOccurrences];
    this.cooldowns = snapshot.cooldowns.map((entry) => ({ ...entry }));
    this.history = snapshot.history.map((entry) => ({ ...entry }));
  }
}
