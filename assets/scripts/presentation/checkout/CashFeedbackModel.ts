import { formatYuan } from "../ui/MoneyFormat";

/**
 * TASK-009H 收款特效时间线（纯 TS，不 import cc）。
 * 收银完成时在 HUD 金额处显示一次金币+金额反馈：
 *  - 金色彩色文字 "+¥12.50" 从 HUD 资金金额正下方（条外/地图上方，避免覆盖资金文字）起，
 *    在 700ms 内上浮 28px 冲向金额处，350ms 前保持不透明，之后淡出；
 *  - 金额标签 140ms 轻微放大（1→1.12→1）；
 *  - 资金图标 220ms 金色光晕；
 *  - 4 枚金币粒子（icon_money）从金额附近向上散开，约 0.38–0.42s 内渐隐。
 * 所有位移/时长固定常量（不使用随机数），暂停时 dt=0 冻结。
 */
export const CASH_FEEDBACK_DURATION_SECONDS = 0.7;
export const CASH_FEEDBACK_RISE_PX = 28;
/** 相对资金标签中心的起点：向下 58px（HUD 下沿之外留有间距），上浮 28px 后仍在 HUD 下方淡出，不覆盖资金文字。 */
export const CASH_FEEDBACK_START_OFFSET_Y = -58;
/** 金币粒子起点比金额文字再低 10px，从文字下方飞升，不压字；文字始终最后绘制在最上层。 */
export const CASH_FEEDBACK_COIN_BASE_OFFSET_Y = -68;
export const CASH_FEEDBACK_FADE_START_SECONDS = 0.35;
export const CASH_FEEDBACK_LABEL_PULSE_SECONDS = 0.14;
export const CASH_FEEDBACK_LABEL_PULSE_SCALE = 0.12;
export const CASH_FEEDBACK_GLOW_SECONDS = 0.22;
export const CASH_FEEDBACK_COIN_SIZE_PX = 14;
export const CASH_FEEDBACK_MAX_STEP_SECONDS = 0.1;

export interface CashFeedbackCoinPattern {
  readonly startX: number;
  readonly startY: number;
  readonly endX: number;
  readonly endY: number;
  readonly delaySeconds: number;
  readonly lifeSeconds: number;
}

/** 固定 4 枚金币（3–5 枚规格内）：从金额左右向上散开，确定性图案、不使用 RNG。 */
export const CASH_FEEDBACK_COINS: readonly CashFeedbackCoinPattern[] = [
  { startX: -18, startY: 0, endX: -34, endY: 16, delaySeconds: 0, lifeSeconds: 0.38 },
  { startX: 16, startY: 1, endX: 36, endY: 18, delaySeconds: 0.02, lifeSeconds: 0.40 },
  { startX: -6, startY: -1, endX: -13, endY: 26, delaySeconds: 0.045, lifeSeconds: 0.42 },
  { startX: 8, startY: 0, endX: 18, endY: 28, delaySeconds: 0.065, lifeSeconds: 0.42 },
];

export interface CashFeedbackCoinPose {
  readonly dx: number;
  readonly dy: number;
  readonly alpha: number;
  readonly scale: number;
  readonly visible: boolean;
}

export interface CashFeedbackPose {
  readonly done: boolean;
  readonly textAlpha: number;
  readonly risePx: number;
  readonly labelPulseScale: number;
  readonly glowAlpha: number;
  readonly glowScale: number;
  readonly coins: readonly CashFeedbackCoinPose[];
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function smoothstep(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

/** 金额文本：例如 1250 分 → "+¥12.50"；非法/非正金额返回空串（不播放）。 */
export function formatCashFeedbackAmount(revenueCents: number): string {
  if (!Number.isFinite(revenueCents) || revenueCents <= 0) return "";
  return `+${formatYuan(Math.round(revenueCents))}`;
}

/** 按已播放秒数求当前特效姿态；elapsed=0 为首帧（文字/光晕可见，金币位于起点）。 */
export function evaluateCashFeedback(elapsedSeconds: number): CashFeedbackPose {
  const elapsed = Number.isFinite(elapsedSeconds) && elapsedSeconds > 0 ? elapsedSeconds : 0;
  if (elapsed >= CASH_FEEDBACK_DURATION_SECONDS) {
    return {
      done: true,
      textAlpha: 0,
      risePx: CASH_FEEDBACK_RISE_PX,
      labelPulseScale: 1,
      glowAlpha: 0,
      glowScale: 1.5,
      coins: CASH_FEEDBACK_COINS.map(() => ({ dx: 0, dy: 0, alpha: 0, scale: 0, visible: false })),
    };
  }
  const fadeRaw = clamp01((elapsed - CASH_FEEDBACK_FADE_START_SECONDS) / (CASH_FEEDBACK_DURATION_SECONDS - CASH_FEEDBACK_FADE_START_SECONDS));
  const textAlpha = 1 - smoothstep(fadeRaw);
  const risePx = easeOutCubic(elapsed / CASH_FEEDBACK_DURATION_SECONDS) * CASH_FEEDBACK_RISE_PX;

  let labelPulseScale = 1;
  if (elapsed < CASH_FEEDBACK_LABEL_PULSE_SECONDS) {
    const pulse = Math.sin(Math.PI * (elapsed / CASH_FEEDBACK_LABEL_PULSE_SECONDS));
    labelPulseScale = 1 + CASH_FEEDBACK_LABEL_PULSE_SCALE * pulse;
  }

  const glowProgress = clamp01(elapsed / CASH_FEEDBACK_GLOW_SECONDS);
  const glowAlpha = 1 - smoothstep(glowProgress);
  const glowScale = 1 + 0.25 * easeOutCubic(glowProgress);

  const coins = CASH_FEEDBACK_COINS.map((pattern): CashFeedbackCoinPose => {
    const raw = (elapsed - pattern.delaySeconds) / pattern.lifeSeconds;
    if (raw <= 0) return { dx: pattern.startX, dy: pattern.startY, alpha: 0, scale: 0.6, visible: false };
    if (raw >= 1) return { dx: pattern.endX, dy: pattern.endY, alpha: 0, scale: 1, visible: false };
    const move = easeOutCubic(raw);
    const fade = 1 - smoothstep((raw - 0.55) / 0.45);
    return {
      dx: pattern.startX + (pattern.endX - pattern.startX) * move,
      dy: pattern.startY + (pattern.endY - pattern.startY) * move,
      alpha: fade,
      scale: 0.62 + 0.38 * easeOutCubic(Math.min(1, raw * 4)),
      visible: fade > 0.01,
    };
  });

  return { done: false, textAlpha, risePx, labelPulseScale, glowAlpha, glowScale, coins };
}
