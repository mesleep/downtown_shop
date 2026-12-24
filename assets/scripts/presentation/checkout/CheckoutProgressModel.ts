import type { RegionDefinition } from "../../domain/world/RegionDefinition";

/**
 * TASK-009H 收银进度条纯模型/几何（不 import cc；可脱离引擎单测）。
 * - 只读 CheckoutServiceView 的 busy / progressBps / completedCount；不写收银/经济/顾客状态。
 * - 进度目标 0..1 = progressBps / 10000；显示值用快速指数平滑（18/s）追赶。
 * - 空闲隐藏；收银中显示；完成瞬间强制 100% 金色并保持 180ms + 闪一次；完成后收起。
 * - 计数高水位 lastObservedCompletedCount 仅在本表现对象内，用于区分“完成”和“取消/中断”，不写存档。
 */
export const CHECKOUT_PROGRESS_OUTER_WIDTH = 124;
export const CHECKOUT_PROGRESS_OUTER_HEIGHT = 16;
export const CHECKOUT_PROGRESS_TRACK_WIDTH = 112;
export const CHECKOUT_PROGRESS_TRACK_HEIGHT = 10;
export const CHECKOUT_PROGRESS_INK = 0x0b171e;
export const CHECKOUT_PROGRESS_TRACK = 0x173044;
export const CHECKOUT_PROGRESS_TEAL = 0x42b99a;
export const CHECKOUT_PROGRESS_GOLD = 0xf1c96d;
export const CHECKOUT_PROGRESS_FLASH = 0xfff4cc;
export const CHECKOUT_PROGRESS_GOLD_THRESHOLD = 0.8;
export const CHECKOUT_PROGRESS_SMOOTHING_PER_SECOND = 18;
export const CHECKOUT_PROGRESS_COMPLETION_HOLD_SECONDS = 0.18;
export const CHECKOUT_PROGRESS_MAX_STEP_SECONDS = 0.1;
/**
 * 收银台前沿顶部（柜台顶边下方 20px）的进度条中心：y=110+70-20=160。
 * 放在员工站位(脚底 y=210)/员工名牌(y≈185)与柜台正面彩色面板之间，条底 168、条顶 152，
 * 不遮员工、不压“店员·收银·在台”文字、不压柜台下方“收银台”标签，视觉上嵌在柜台前沿。
 */
export const CHECKOUT_PROGRESS_COUNTER_TOP_INSET_PX = 20;

export interface CheckoutProgressAnchor {
  readonly x: number;
  readonly y: number;
}

/**
 * 世界坐标锚点：收银台 obstacles 顶边中点下方 20px（柜台前沿顶部；不遮员工/员工名牌/柜台标签）；
 * 无 counter 时退化为 checkout 交互点 +75px；非收银区域返回 null。
 */
export function resolveCheckoutProgressAnchor(region: RegionDefinition): CheckoutProgressAnchor | null {
  const counter = region.obstacles.find((obstacle) => obstacle.kind === "counter") ?? null;
  const checkout = region.interactions.find((interaction) => interaction.type === "checkout") ?? null;
  if (counter === null && checkout === null) return null;
  if (counter !== null) {
    return {
      x: counter.x + counter.width / 2,
      y: counter.y + counter.height - CHECKOUT_PROGRESS_COUNTER_TOP_INSET_PX,
    };
  }
  return { x: checkout!.position.x, y: checkout!.position.y + 75 };
}

export interface CheckoutProgressInput {
  readonly busy: boolean;
  readonly progressBps: number;
  readonly completedCount: number;
  /**
   * TASK-009L: optional presentation-only continuous progress [0,1] derived from the
   * authoritative clock remainder + active started/completes minutes. When supplied, the
   * displayed fill follows it directly each real frame (no 625ms staircase); when absent,
   * the legacy exponential fallback toward progressBps is kept for existing callers/tests.
   */
  readonly continuousProgress?: number | null;
  /** TASK-009L diagnostic: source actually used for this busy pose ("continuous"|"domain"|"legacy"). */
  readonly progressSource?: "continuous" | "domain" | "legacy";
}

export interface CheckoutProgressPose {
  readonly visible: boolean;
  /** 0..1 displayed fill. */
  readonly progress: number;
  /** true: 金色（80%+ 或完成保持）；false: 薄荷青。 */
  readonly gold: boolean;
  /** 完成瞬间整条金色闪光的 0..1 强度（sin 曲线）；正常收银中为 0。 */
  readonly flash: number;
  /** TASK-009L diagnostic: which progress input drove the busy pose. */
  readonly progressSource?: "continuous" | "domain" | "legacy";
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export class CheckoutProgressAnimation {
  private displayed = 0;
  private wasBusy = false;
  private holdRemainingSeconds = 0;
  private lastObservedCompletedCount: number;
  private lastPose: CheckoutProgressPose = { visible: false, progress: 0, gold: false, flash: 0 };

  public constructor(initialCompletedCount = 0) {
    this.lastObservedCompletedCount = Number.isFinite(initialCompletedCount) ? Math.max(0, Math.floor(initialCompletedCount)) : 0;
  }

  public get pose(): CheckoutProgressPose {
    return this.lastPose;
  }

  /**
   * @param paused true 时冻结：不收完成、不降保持计时、不改变显示值（暂停保留当前进度）。
   * @param deltaSeconds real frame delta; clamped to 0.1s.
   */
  public sync(input: CheckoutProgressInput, deltaSeconds: number, paused = false): CheckoutProgressPose {
    const dt = !paused && Number.isFinite(deltaSeconds) && deltaSeconds > 0
      ? Math.min(deltaSeconds, CHECKOUT_PROGRESS_MAX_STEP_SECONDS)
      : 0;
    const completedCount = Number.isFinite(input.completedCount) ? Math.max(0, Math.floor(input.completedCount)) : 0;

    if (input.busy) {
      const enteredBusy = !this.wasBusy;
      if (enteredBusy) {
        this.displayed = 0;
        this.holdRemainingSeconds = 0;
      }
      this.wasBusy = true;
      // During service the completion high-water stays at the current count; completion is the jump
      // observed when busy→false below, never inferred from a wallet delta.
      this.lastObservedCompletedCount = Math.max(this.lastObservedCompletedCount, completedCount);
      const domainTarget = clamp01((Number.isFinite(input.progressBps) ? input.progressBps : 0) / 10000);
      const rawContinuous = input.continuousProgress;
      const hasContinuous = typeof rawContinuous === "number" && Number.isFinite(rawContinuous);
      let source: "continuous" | "domain" | "legacy" = "legacy";
      if (hasContinuous) {
        let target = clamp01(rawContinuous);
        // Domain progressBps only advances at 625ms minute boundaries, so the continuous target
        // is legitimately AHEAD by up to one tick's share (1/12 ≈ 0.083 in the 12-minute stock
        // checkout; shorter totals can lead by more). Do NOT compare raw distance to domainTarget
        // or the smooth curve would be "corrected" back to the staircase for most of each minute.
        // Only an abnormal *lag* behind the authoritative domain value (>1%) triggers correction.
        if (domainTarget - target > 0.01) {
          target = domainTarget;
          source = "domain";
        } else {
          source = "continuous";
        }
        // Continuous mode follows the clock-derived value directly: no exponential chase and no
        // per-tick staircase. On first busy frame/restore initialize at the current value (no replay).
        if (dt > 0) this.displayed = target;
        if (enteredBusy && dt <= 0) this.displayed = target;
      } else {
        if (dt > 0) {
          this.displayed += (domainTarget - this.displayed) * (1 - Math.exp(-CHECKOUT_PROGRESS_SMOOTHING_PER_SECOND * dt));
          if (Math.abs(domainTarget - this.displayed) < 0.0005 || domainTarget >= 1) this.displayed = domainTarget;
        }
      }
      this.lastPose = {
        visible: true,
        progress: clamp01(this.displayed),
        gold: this.displayed >= CHECKOUT_PROGRESS_GOLD_THRESHOLD,
        flash: 0,
        progressSource: source,
      };
      return this.lastPose;
    }

    if (this.wasBusy) {
      this.wasBusy = false;
      const completed = completedCount > this.lastObservedCompletedCount;
      this.lastObservedCompletedCount = Math.max(this.lastObservedCompletedCount, completedCount);
      if (completed) {
        // Completed: force 100% (progressBps never reaches 10000 because active is cleared on completion).
        this.displayed = 1;
        this.holdRemainingSeconds = CHECKOUT_PROGRESS_COMPLETION_HOLD_SECONDS;
      } else {
        // Interrupted/cancelled without a completed sale: hide; do not play a gold completion flash.
        this.displayed = 0;
        this.holdRemainingSeconds = 0;
      }
    } else if (completedCount > this.lastObservedCompletedCount) {
      // First sync after baseline/restore: count already advanced outside an observed service (e.g.
      // restore or scene re-entry). Advance high-water silently; never replay a payment on load.
      this.lastObservedCompletedCount = completedCount;
    }

    if (this.holdRemainingSeconds > 0) {
      const before = this.holdRemainingSeconds;
      this.holdRemainingSeconds = Math.max(0, this.holdRemainingSeconds - dt);
      if (this.holdRemainingSeconds <= 0) {
        this.displayed = 0;
        this.lastPose = { visible: false, progress: 0, gold: false, flash: 0 };
        return this.lastPose;
      }
      const elapsed = CHECKOUT_PROGRESS_COMPLETION_HOLD_SECONDS - this.holdRemainingSeconds;
      const flash = before > 0 ? Math.max(0, Math.sin(Math.PI * clamp01(elapsed / CHECKOUT_PROGRESS_COMPLETION_HOLD_SECONDS))) : 0;
      this.lastPose = { visible: true, progress: 1, gold: true, flash: dt > 0 ? flash : this.lastPose.flash };
      return this.lastPose;
    }

    this.displayed = 0;
    this.lastPose = { visible: false, progress: 0, gold: false, flash: 0 };
    return this.lastPose;
  }
}

/** 进度条绘制参数（供 Cocos 视图和纯测试共用；矩形原点为条中心，y 向上，与 Graphics 一致）。 */
export function checkoutProgressDrawModel(pose: CheckoutProgressPose): {
  readonly outer: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly track: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly fillWidth: number;
  readonly fillColor: number;
  readonly flashAlpha: number;
} {
  const progress = clamp01(pose.progress);
  return {
    outer: { x: -CHECKOUT_PROGRESS_OUTER_WIDTH / 2, y: -CHECKOUT_PROGRESS_OUTER_HEIGHT / 2, width: CHECKOUT_PROGRESS_OUTER_WIDTH, height: CHECKOUT_PROGRESS_OUTER_HEIGHT },
    track: { x: -CHECKOUT_PROGRESS_TRACK_WIDTH / 2, y: -CHECKOUT_PROGRESS_TRACK_HEIGHT / 2, width: CHECKOUT_PROGRESS_TRACK_WIDTH, height: CHECKOUT_PROGRESS_TRACK_HEIGHT },
    fillWidth: Math.round(CHECKOUT_PROGRESS_TRACK_WIDTH * progress),
    fillColor: pose.gold ? CHECKOUT_PROGRESS_GOLD : CHECKOUT_PROGRESS_TEAL,
    flashAlpha: clamp01(pose.flash),
  };
}
