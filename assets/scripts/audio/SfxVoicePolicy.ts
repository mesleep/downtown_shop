/**
 * TASK-014A — SFX 并发/优先级/冷却纯策略（不 import cc/DOM，确定性时间注入）。
 * 规则来源（GPT 6.2 Sol 音频规格 2026-12-25 01:45）：
 * - 8 个池槽，同时最多 6 个活跃；同 SFX 冷却：click 80ms / confirm 120ms / cancel 100ms /
 *   door 500ms / coin 250ms / purchase 200ms / restock 250ms / error 300ms；
 * - 关键事件（checkout/purchase/restock/confirm/door）不会被普通 UI 点击挤掉：池满时仅当新优先级
 *   严格高于最低优先级槽才抢占，否则丢弃新事件；同优先级不互相抢占。
 */
export interface SfxVoiceSlot {
  readonly sfxId: string;
  readonly priority: number;
  readonly endsAtMs: number;
}

export interface SfxPlanInput {
  readonly sfxId: string;
  readonly priority: number;
  readonly cooldownMs: number;
  readonly durationMs: number;
  readonly nowMs: number;
}

export interface SfxPlanResult {
  readonly accepted: boolean;
  readonly slotIndex: number | null;
  readonly reason: "accepted" | "cooldown" | "concurrency" | "invalid";
  readonly stoleSfxId?: string;
}

export class SfxVoicePolicy {
  private readonly slots: (SfxVoiceSlot | null)[];
  private readonly lastStartedBySfx = new Map<string, number>();

  public constructor(
    private readonly maxConcurrent: number,
    slotCount: number,
  ) {
    if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1 || !Number.isInteger(slotCount) || slotCount < maxConcurrent) {
      throw new Error("SfxVoicePolicy: require slotCount >= maxConcurrent >= 1");
    }
    this.slots = Array.from({ length: slotCount }, () => null);
  }

  private expire(nowMs: number): void {
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot !== null && slot !== undefined && slot.endsAtMs <= nowMs) this.slots[i] = null;
    }
  }

  public plan(input: SfxPlanInput): SfxPlanResult {
    const { sfxId, priority, cooldownMs, durationMs, nowMs } = input;
    if (!sfxId || !Number.isFinite(priority) || !Number.isFinite(cooldownMs) || !Number.isFinite(durationMs) || !Number.isFinite(nowMs) || durationMs <= 0) {
      return { accepted: false, slotIndex: null, reason: "invalid" };
    }
    this.expire(nowMs);
    const last = this.lastStartedBySfx.get(sfxId);
    if (last !== undefined && nowMs - last < cooldownMs) {
      return { accepted: false, slotIndex: null, reason: "cooldown" };
    }
    let active = 0;
    let freeIndex = -1;
    let victimIndex = -1;
    let victim: SfxVoiceSlot | null = null;
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i] ?? null;
      if (slot === null) {
        if (freeIndex < 0) freeIndex = i;
        continue;
      }
      active += 1;
      if (victim === null || slot.priority < victim.priority || (slot.priority === victim.priority && slot.endsAtMs <= victim.endsAtMs)) {
        victim = slot;
        victimIndex = i;
      }
    }
    let slotIndex = -1;
    let stoleSfxId: string | undefined;
    if (active < this.maxConcurrent && freeIndex >= 0) {
      slotIndex = freeIndex;
    } else if (victim !== null && victimIndex >= 0 && priority > victim.priority) {
      slotIndex = victimIndex;
      stoleSfxId = victim.sfxId;
    } else {
      return { accepted: false, slotIndex: null, reason: "concurrency" };
    }
    this.slots[slotIndex] = { sfxId, priority, endsAtMs: nowMs + durationMs };
    this.lastStartedBySfx.set(sfxId, nowMs);
    return stoleSfxId === undefined
      ? { accepted: true, slotIndex, reason: "accepted" }
      : { accepted: true, slotIndex, reason: "accepted", stoleSfxId };
  }

  public activeCount(nowMs: number): number {
    this.expire(nowMs);
    return this.slots.reduce<number>((sum, slot) => sum + (slot === null ? 0 : 1), 0);
  }

  public getSlots(nowMs: number): readonly (SfxVoiceSlot | null)[] {
    this.expire(nowMs);
    return this.slots.map((slot) => (slot === null ? null : { ...slot }));
  }

  public reset(): void {
    for (let i = 0; i < this.slots.length; i += 1) this.slots[i] = null;
    this.lastStartedBySfx.clear();
  }
}
