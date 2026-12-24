import { describe, expect, it } from "vitest";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import {
  CHECKOUT_PROGRESS_GOLD_THRESHOLD,
  CHECKOUT_PROGRESS_INK,
  CHECKOUT_PROGRESS_OUTER_HEIGHT,
  CHECKOUT_PROGRESS_OUTER_WIDTH,
  CHECKOUT_PROGRESS_TEAL,
  CHECKOUT_PROGRESS_TRACK,
  CHECKOUT_PROGRESS_TRACK_HEIGHT,
  CHECKOUT_PROGRESS_TRACK_WIDTH,
  CheckoutProgressAnimation,
  checkoutProgressDrawModel,
  resolveCheckoutProgressAnchor,
} from "../../../assets/scripts/presentation/checkout/CheckoutProgressModel";

const SHOP = PRODUCTION_GAME_CONFIG.getRegion("scene_shop");
const STREET = PRODUCTION_GAME_CONFIG.getRegion("scene_old_street");
const IDLE = { busy: false, progressBps: 0, completedCount: 0 } as const;
const DT = 1 / 60;

describe("TASK-009H 收银进度条：世界锚点/尺寸/色值（只读表现层）", () => {
  it("锚点在收银台柜台前沿顶部（世界 755,160）；条高 16、124×16，不压员工/员工名牌/柜台标签、不越柜台", () => {
    expect(resolveCheckoutProgressAnchor(SHOP)).toEqual({ x: 755, y: 160 });
    expect(resolveCheckoutProgressAnchor(STREET)).toBeNull();
    expect(CHECKOUT_PROGRESS_OUTER_WIDTH).toBe(124);
    expect(CHECKOUT_PROGRESS_OUTER_HEIGHT).toBe(16);
    expect(CHECKOUT_PROGRESS_TRACK_WIDTH).toBe(112);
    expect(CHECKOUT_PROGRESS_TRACK_HEIGHT).toBe(10);
    const anchor = resolveCheckoutProgressAnchor(SHOP)!;
    // 柜台 obstacle y=110..180；员工脚底 y=210、员工名牌中心 y≈185（下缘约173）。
    expect(anchor.y + CHECKOUT_PROGRESS_OUTER_HEIGHT / 2).toBeLessThan(180); // 整条在柜台前沿内，不压员工名牌/脚
    expect(anchor.y - CHECKOUT_PROGRESS_OUTER_HEIGHT / 2).toBeGreaterThan(110); // 不压柜台下方标签
    expect(anchor.y).toBeGreaterThan(150);
    expect(anchor.x - 62).toBeGreaterThan(640); // 柜台 x 640..870
    expect(anchor.x + 62).toBeLessThan(870);
  });

  it("绘制模型：外框/内轨/填充宽度按时取整；<80% 薄荷青 #42B99A，80%+ 金色 #F1C96D；外框/内轨色符合 token", () => {
    expect(CHECKOUT_PROGRESS_INK).toBe(0x0b171e);
    expect(CHECKOUT_PROGRESS_TRACK).toBe(0x173044);
    expect(CHECKOUT_PROGRESS_TEAL).toBe(0x42b99a);
    expect(checkoutProgressDrawModel({ visible: true, progress: 0, gold: false, flash: 0 })).toMatchObject({
      fillWidth: 0, fillColor: CHECKOUT_PROGRESS_TEAL, flashAlpha: 0,
      outer: { x: -62, y: -8, width: 124, height: 16 }, track: { x: -56, y: -5, width: 112, height: 10 },
    });
    expect(checkoutProgressDrawModel({ visible: true, progress: 0.5, gold: false, flash: 0 })).toMatchObject({ fillWidth: 56, fillColor: CHECKOUT_PROGRESS_TEAL });
    expect(checkoutProgressDrawModel({ visible: true, progress: 0.79, gold: false, flash: 0 })).toMatchObject({ fillWidth: 88, fillColor: CHECKOUT_PROGRESS_TEAL });
    expect(checkoutProgressDrawModel({ visible: true, progress: 1, gold: true, flash: 0 })).toMatchObject({ fillWidth: 112, fillColor: 0xf1c96d });
    expect(checkoutProgressDrawModel({ visible: true, progress: 1, gold: true, flash: 0.5 })).toMatchObject({ flashAlpha: 0.5, fillWidth: 112 });
    expect(CHECKOUT_PROGRESS_GOLD_THRESHOLD).toBe(0.8);
  });
});

describe("TASK-009H 收银进度条动画：快速增长、80% 转金、完成满条闪一次 180ms", () => {
  it("空闲隐藏；收银中显示并用快速平滑从 0 追上 progressBps/10000", () => {
    const anim = new CheckoutProgressAnimation(0);
    expect(anim.sync(IDLE, DT)).toMatchObject({ visible: false, progress: 0 });
    expect(anim.sync({ busy: true, progressBps: 3333, completedCount: 0 }, DT).visible).toBe(true);
    const first = anim.pose;
    expect(first.progress).toBeGreaterThan(0.05); // 快速增长起步（约 1-exp(-18/60)≈26% 的目标）
    expect(first.progress).toBeLessThan(0.12);
    for (let i = 0; i < 24; i += 1) anim.sync({ busy: true, progressBps: 3333, completedCount: 0 }, DT);
    expect(anim.pose.progress).toBeCloseTo(0.3333, 3);
    expect(anim.pose.visible).toBe(true);
    expect(anim.pose.gold).toBe(false);
    // 下一分钟 progressBps 跳到 8500：保持平滑但快速追到 0.85；>=0.8 转金。
    anim.sync({ busy: true, progressBps: 8500, completedCount: 0 }, DT);
    expect(anim.pose.progress).toBeGreaterThan(0.4);
    for (let i = 0; i < 30; i += 1) anim.sync({ busy: true, progressBps: 8500, completedCount: 0 }, DT);
    expect(anim.pose.progress).toBeCloseTo(0.85, 3);
    expect(anim.pose.gold).toBe(true);
    expect(anim.pose.flash).toBe(0);
  });

  it("完成：强制 progress=1、金色、闪一次；保持 180ms 后收起（不会停在 90% 或永显）", () => {
    const anim = new CheckoutProgressAnimation(0);
    for (let i = 0; i < 30; i += 1) anim.sync({ busy: true, progressBps: 6625, completedCount: 0 }, DT);
    expect(anim.pose.progress).toBeLessThan(1);
    const first = anim.sync({ busy: false, progressBps: 0, completedCount: 1 }, DT);
    expect(first).toMatchObject({ visible: true, progress: 1, gold: true });
    expect(first.flash).toBeGreaterThanOrEqual(0);
    let maxFlash = 0; let hiddenAfter = false;
    for (let i = 0; i < 16; i += 1) {
      const p = anim.sync({ busy: false, progressBps: 0, completedCount: 1 }, DT);
      maxFlash = Math.max(maxFlash, p.flash);
      if (!p.visible) { hiddenAfter = true; break; }
      expect(p.progress).toBe(1);
      expect(p.gold).toBe(true);
    }
    expect(maxFlash).toBeGreaterThan(0.9); // 整条金色闪一次（中间最亮）
    expect(hiddenAfter).toBe(true);
    expect(anim.sync({ busy: false, progressBps: 0, completedCount: 1 }, DT)).toMatchObject({ visible: false, progress: 0 });
  });

  it("被取消/中断（busy 结束但 completedCount 未增）只收起，不播放金色完成闪烁", () => {
    const anim = new CheckoutProgressAnimation(2);
    for (let i = 0; i < 15; i += 1) anim.sync({ busy: true, progressBps: 5000, completedCount: 2 }, DT);
    const ended = anim.sync({ busy: false, progressBps: 0, completedCount: 2 }, DT);
    expect(ended).toMatchObject({ visible: false, progress: 0, gold: false, flash: 0 });
  });

  it("读档/切场景 baseline 已有完成笔数：不重播历史完成；之后新成交仍触发一次", () => {
    const anim = new CheckoutProgressAnimation(5);
    expect(anim.sync(IDLE, DT)).toMatchObject({ visible: false });
    // 直接以 idle + count=5 开始；即使先看到 busy 前已 count=6 也只更新高水位（异常/重入保护）。
    expect(anim.sync({ busy: false, progressBps: 0, completedCount: 6 }, DT)).toMatchObject({ visible: false });
    for (let i = 0; i < 5; i += 1) anim.sync({ busy: true, progressBps: 4000, completedCount: 6 }, DT);
    const done = anim.sync({ busy: false, progressBps: 0, completedCount: 7 }, DT);
    expect(done).toMatchObject({ visible: true, progress: 1, gold: true });
  });

  it("暂停冻结：收银中暂停保持当前值不涨；完成保持期间暂停不降计时/不消失", () => {
    const anim = new CheckoutProgressAnimation(0);
    for (let i = 0; i < 5; i += 1) anim.sync({ busy: true, progressBps: 6000, completedCount: 0 }, DT);
    const before = anim.pose;
    for (let i = 0; i < 20; i += 1) {
      const paused = anim.sync({ busy: true, progressBps: 6000, completedCount: 0 }, 1, true);
      expect(paused).toMatchObject({ visible: true, progress: before.progress });
    }
    const done = anim.sync({ busy: false, progressBps: 0, completedCount: 1 }, DT);
    expect(done.visible).toBe(true);
    const holdPose = anim.pose;
    for (let i = 0; i < 5; i += 1) {
      anim.sync({ busy: false, progressBps: 0, completedCount: 1 }, 0.5, true);
      expect(anim.pose.visible).toBe(true);
      expect(anim.pose.progress).toBe(1);
    }
    expect(anim.pose.flash).toBe(holdPose.flash); // 暂停不改变闪光相位
    let hidden = false;
    for (let i = 0; i < 15; i += 1) if (!anim.sync({ busy: false, progressBps: 0, completedCount: 1 }, DT).visible) { hidden = true; break; }
    expect(hidden).toBe(true);
  });
});
