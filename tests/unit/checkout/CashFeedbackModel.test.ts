import { describe, expect, it } from "vitest";
import {
  CASH_FEEDBACK_COIN_BASE_OFFSET_Y,
  CASH_FEEDBACK_COINS,
  CASH_FEEDBACK_DURATION_SECONDS,
  CASH_FEEDBACK_GLOW_SECONDS,
  CASH_FEEDBACK_LABEL_PULSE_SCALE,
  CASH_FEEDBACK_LABEL_PULSE_SECONDS,
  CASH_FEEDBACK_RISE_PX,
  CASH_FEEDBACK_START_OFFSET_Y,
  evaluateCashFeedback,
  formatCashFeedbackAmount,
} from "../../../assets/scripts/presentation/checkout/CashFeedbackModel";

describe("TASK-009H 收款特效时间线（HUD 金额处 +¥金额/金币/光晕/轻弹）", () => {
  it("金额文本由成交 revenueCents 格式化：+¥12.50；非法/0 不显示", () => {
    expect(formatCashFeedbackAmount(1250)).toBe("+¥12.50");
    expect(formatCashFeedbackAmount(1)).toBe("+¥0.01");
    expect(formatCashFeedbackAmount(100000)).toBe("+¥1000.00");
    expect(formatCashFeedbackAmount(0)).toBe("");
    expect(formatCashFeedbackAmount(-5)).toBe("");
    expect(formatCashFeedbackAmount(Number.NaN)).toBe("");
  });

  it("700ms 时间线：金额上浮 28px/350ms 后淡出；140ms 轻弹 1→1.12→1；220ms 光晕", () => {
    expect(CASH_FEEDBACK_DURATION_SECONDS).toBe(0.7);
    expect(CASH_FEEDBACK_RISE_PX).toBe(28);
    // HUD 资金文字在顶部条内，特效从条下方 58px 起向上浮 28px（终点仍低于文字，不遮挡）。
    expect(CASH_FEEDBACK_START_OFFSET_Y).toBe(-58);
    expect(CASH_FEEDBACK_START_OFFSET_Y + CASH_FEEDBACK_RISE_PX).toBeLessThan(-10);
    // 金币从文字下方更低 10px 起，避免压住 +¥金额；金额文字在视图中最后创建（最上层）。
    expect(CASH_FEEDBACK_COIN_BASE_OFFSET_Y).toBe(-68);
    expect(CASH_FEEDBACK_COIN_BASE_OFFSET_Y).toBeLessThan(CASH_FEEDBACK_START_OFFSET_Y);
    const start = evaluateCashFeedback(0);
    expect(start).toMatchObject({ done: false, textAlpha: 1, risePx: 0, labelPulseScale: 1, glowAlpha: 1, glowScale: 1 });
    const pulsePeak = evaluateCashFeedback(CASH_FEEDBACK_LABEL_PULSE_SECONDS / 2);
    expect(pulsePeak.labelPulseScale).toBeCloseTo(1 + CASH_FEEDBACK_LABEL_PULSE_SCALE, 5);
    expect(evaluateCashFeedback(CASH_FEEDBACK_LABEL_PULSE_SECONDS).labelPulseScale).toBe(1);
    expect(evaluateCashFeedback(0.2).labelPulseScale).toBe(1);
    expect(evaluateCashFeedback(0.2).glowAlpha).toBeGreaterThan(0);
    expect(evaluateCashFeedback(0.2).glowAlpha).toBeLessThan(0.2);
    expect(evaluateCashFeedback(CASH_FEEDBACK_GLOW_SECONDS).glowAlpha).toBe(0);
    expect(evaluateCashFeedback(0.2).glowScale).toBeGreaterThan(1);
    expect(evaluateCashFeedback(0.2).glowScale).toBeLessThanOrEqual(1.25); // 只做轻光晕（最大1.25×），不放大到盖住资金文字
    expect(evaluateCashFeedback(0.2).risePx).toBeGreaterThan(0);
    expect(evaluateCashFeedback(0.35).textAlpha).toBe(1);
    expect(evaluateCashFeedback(0.525).textAlpha).toBeCloseTo(0.5, 4);
    expect(evaluateCashFeedback(0.65).textAlpha).toBeGreaterThan(0);
    expect(evaluateCashFeedback(0.65).textAlpha).toBeLessThan(0.2);
    const done = evaluateCashFeedback(0.7);
    expect(done).toMatchObject({ done: true, textAlpha: 0, risePx: 28, labelPulseScale: 1, glowAlpha: 0 });
    expect(evaluateCashFeedback(5)).toEqual(done);
    // 上浮单调递增、最终 28px。
    let last = -1;
    for (let t = 0; t < 0.7; t += 0.05) {
      const rise = evaluateCashFeedback(t).risePx;
      expect(rise).toBeGreaterThanOrEqual(last);
      last = rise;
    }
    expect(last).toBeGreaterThan(20);
  });

  it("金币粒子 4 枚（3–5 规格内）确定性向上散开并渐隐；不消费随机/不依赖钱包", () => {
    expect(CASH_FEEDBACK_COINS.length).toBe(4);
    const mid = evaluateCashFeedback(0.2);
    expect(mid.coins).toHaveLength(4);
    for (const coin of mid.coins) {
      expect(coin.visible).toBe(true);
      expect(coin.alpha).toBeGreaterThan(0);
      expect(coin.dy).toBeGreaterThan(0); // 向上散开
    }
    const moved = evaluateCashFeedback(0.35);
    for (let i = 0; i < 4; i += 1) {
      expect(moved.coins[i]!.dy).toBeGreaterThanOrEqual(mid.coins[i]!.dy);
    }
    const late = evaluateCashFeedback(0.55);
    for (const coin of late.coins) expect(coin.visible).toBe(false);
    // 同一 elapsed 每次结果一致（确定性；无 Math.random）。
    expect(evaluateCashFeedback(0.2)).toEqual(mid);
  });

  it("70ms 峰值帧：文字仍全不透明、上浮中、轻弹峰值、光晕可见、金币已出现", () => {
    const p = evaluateCashFeedback(0.07);
    expect(p.done).toBe(false);
    expect(p.textAlpha).toBe(1);
    expect(p.risePx).toBeGreaterThan(0);
    expect(p.labelPulseScale).toBeGreaterThan(1.05);
    expect(p.glowAlpha).toBeGreaterThan(0.5);
    expect(p.coins.filter((c) => c.visible).length).toBeGreaterThanOrEqual(3);
  });
});
