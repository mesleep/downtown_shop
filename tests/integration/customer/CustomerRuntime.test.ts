import { describe, expect, it } from "vitest";
import type { ConfigSource } from "../../../assets/scripts/application/config/ConfigSource";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { readProductionConfigRaw } from "../../fixtures/config/ProductionConfigFixture";

class MemoryConfigSource implements ConfigSource {
  public constructor(private readonly manifest: unknown, private readonly collections: ReadonlyMap<string, unknown>) {}
  public async loadCollection(collectionName: string): Promise<unknown> {
    if (collectionName === "manifest") return this.manifest;
    if (!this.collections.has(collectionName)) throw new Error(`Missing ${collectionName}`);
    return this.collections.get(collectionName);
  }
}

describe("TASK-007A 运行时不变量（阶段）", () => {
  it("统一Session时钟驱动同一顾客实例；暂停冻结、离店后仍推进、跨场景保持、无资金/库存/账本变化", async () => {
    const raw = readProductionConfigRaw();
    const runtime = await GameRuntime.getOrLoad(new MemoryConfigSource(raw.manifest, raw.collections));
    const sim = runtime.customerSimulation;
    const economy = runtime.economy;
    expect(sim.getCurrentMinute()).toBe(480);
    const before = JSON.stringify(economy.exportSnapshot());
    const lock = runtime.session.acquirePause("test-pause");
    runtime.session.advanceRealTime(625 * 60);
    sim.advanceTo(runtime.session.getTime().dayIndex * 1440 + runtime.session.getTime().minuteOfDay);
    expect(sim.getCurrentMinute()).toBe(480);
    runtime.session.releasePause(lock);
    runtime.session.advanceRealTime(625 * 60);
    let t = runtime.session.getTime();
    sim.advanceTo(t.dayIndex * 1440 + t.minuteOfDay);
    expect(sim.getCurrentMinute()).toBe(540);
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
    expect(economy.getWalletBalanceCents()).toBe(100000);
    expect(economy.getLedgerEntries()).toHaveLength(0);
    const snapBefore = JSON.stringify(sim.exportSnapshot());
    const loader = { loadScene: async (_name: string): Promise<void> => {} };
    await runtime.navigation.transitionToExit("shop_to_street", loader);
    expect(runtime.customerSimulation).toBe(sim);
    expect(JSON.stringify(sim.exportSnapshot())).toBe(snapBefore);
    // 玩家在其他地图时仍以同一会话时钟推进（不产生任何收入）。
    runtime.session.advanceRealTime(625 * 120);
    t = runtime.session.getTime();
    sim.advanceTo(t.dayIndex * 1440 + t.minuteOfDay);
    expect(sim.getCurrentMinute()).toBe(660);
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
  });
});
