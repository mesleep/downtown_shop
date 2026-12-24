import { describe, expect, it } from "vitest";
import { SfxVoicePolicy } from "../../../assets/scripts/audio/SfxVoicePolicy";

const defs = {
  click: { priority: 1, cooldownMs: 80, durationMs: 200 },
  cancel: { priority: 2, cooldownMs: 100, durationMs: 300 },
  confirm: { priority: 3, cooldownMs: 120, durationMs: 300 },
  door: { priority: 4, cooldownMs: 500, durationMs: 620 },
  purchase: { priority: 5, cooldownMs: 200, durationMs: 450 },
  restock: { priority: 5, cooldownMs: 250, durationMs: 500 },
  coin: { priority: 6, cooldownMs: 250, durationMs: 800 },
  error: { priority: 2, cooldownMs: 300, durationMs: 300 },
} as const;
type SfxName = keyof typeof defs;
const plan = (policy: SfxVoicePolicy, sfx: SfxName, nowMs: number) => policy.plan({ sfxId: sfx, ...defs[sfx], nowMs });

describe("TASK-014A SFX 并发池/冷却/优先级策略", () => {
  it("同一 SFX 冷却内拒绝，冷却后可再次播放", () => {
    const p = new SfxVoicePolicy(6, 8);
    expect(plan(p, "click", 1000)).toMatchObject({ accepted: true, reason: "accepted" });
    expect(plan(p, "click", 1079)).toMatchObject({ accepted: false, reason: "cooldown" });
    expect(plan(p, "click", 1080)).toMatchObject({ accepted: true, reason: "accepted" });
    // 其它 SFX 不受 click 冷却影响
    expect(plan(p, "cancel", 1001)).toMatchObject({ accepted: true });
  });

  it("不同 SFX 可同时存在；最多 6 个活跃，第 7 个同级/低级普通点击被丢弃", () => {
    const p = new SfxVoicePolicy(6, 8);
    const events: SfxName[] = ["click", "cancel", "confirm", "door", "purchase", "restock"];
    events.forEach((sfx, i) => expect(plan(p, sfx, 1000 + i * 1).accepted, sfx).toBe(true));
    expect(p.activeCount(1000)).toBe(6);
    expect(plan(p, "click", 1090)).toMatchObject({ accepted: false, reason: "concurrency" });
    // error(priority2) 可抢占最低的 click(priority1)，但不能抢占同 priority2 的 cancel。
    expect(plan(p, "error", 1090)).toMatchObject({ accepted: true, stoleSfxId: "click" });
    expect(p.plan({ sfxId: "error2", priority: 2, cooldownMs: 1, durationMs: 300, nowMs: 1090 })).toMatchObject({ accepted: false, reason: "concurrency" });
    expect(p.activeCount(1090)).toBe(6);
  });

  it("池满时高优先级关键事件抢占最低优先级普通点击，不丢失收款音", () => {
    const p = new SfxVoicePolicy(6, 8);
    // 用高优先级填满，再让一个最低的 click 在最晚？先构造 5 个高优先级 + 1 个 click 占满
    const fillers: SfxName[] = ["confirm", "door", "purchase", "restock", "cancel"];
    fillers.forEach((sfx, i) => expect(plan(p, sfx, 1000 + i).accepted).toBe(true));
    expect(plan(p, "click", 1010)).toMatchObject({ accepted: true, slotIndex: 5 });
    // 六个活跃：confirm3 door4 purchase5 restock5 cancel2 click1
    const coin = plan(p, "coin", 1020);
    expect(coin).toMatchObject({ accepted: true, reason: "accepted", stoleSfxId: "click" });
    expect(p.activeCount(1020)).toBe(6);
    // 没有 click 可抢后，再发同级 error 不抢占任何同等 priority 的槽
    expect(plan(p, "error", 1030)).toMatchObject({ accepted: false, reason: "concurrency" });
  });

  it("同优先级不互相抢占；只能抢占严格更低优先级的槽", () => {
    const p = new SfxVoicePolicy(2, 2);
    expect(plan(p, "purchase", 100).accepted).toBe(true);
    expect(plan(p, "restock", 100).accepted).toBe(true);
    const extraRestock = p.plan({ sfxId: "restock2", priority: 5, cooldownMs: 1, durationMs: 500, nowMs: 100 });
    expect(extraRestock).toMatchObject({ accepted: false, reason: "concurrency" });
    const coin = p.plan({ sfxId: "coin", priority: 6, cooldownMs: 1, durationMs: 800, nowMs: 100 });
    expect(coin).toMatchObject({ accepted: true, stoleSfxId: "purchase" });
  });

  it("槽位按截止时间自动过期，释放后低优先级/重复事件可再次进入", () => {
    const p = new SfxVoicePolicy(1, 1);
    expect(plan(p, "click", 0).accepted).toBe(true);
    expect(plan(p, "click", 199)).toMatchObject({ accepted: false, reason: "concurrency" });
    expect(plan(p, "click", 200)).toMatchObject({ accepted: true });
    expect(plan(p, "click", 280)).toMatchObject({ accepted: false, reason: "concurrency" }); // 200..400 仍在播
    expect(plan(p, "click", 400)).toMatchObject({ accepted: true }); // 到 400ms 槽位释放，且冷却已过
    expect(p.getSlots(400).filter((s) => s !== null)).toHaveLength(1);
    p.reset();
    expect(p.activeCount(280)).toBe(0);
  });

  it("非法输入拒绝；构造参数校验", () => {
    const p = new SfxVoicePolicy(6, 8);
    expect(p.plan({ sfxId: "", priority: 1, cooldownMs: 80, durationMs: 200, nowMs: 0 })).toMatchObject({ accepted: false, reason: "invalid" });
    expect(p.plan({ sfxId: "x", priority: 1, cooldownMs: 80, durationMs: 0, nowMs: 0 })).toMatchObject({ accepted: false, reason: "invalid" });
    expect(p.plan({ sfxId: "x", priority: Number.NaN, cooldownMs: 80, durationMs: 100, nowMs: 0 })).toMatchObject({ accepted: false, reason: "invalid" });
    expect(() => new SfxVoicePolicy(5, 4)).toThrow();
    expect(() => new SfxVoicePolicy(0, 1)).toThrow();
  });
});
