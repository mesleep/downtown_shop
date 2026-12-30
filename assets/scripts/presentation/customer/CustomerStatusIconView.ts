import type { StoreCustomerStatus } from "../../domain/customer/CustomerStoreSimulation";

/**
 * TASK-009H 顾客头顶状态图标（纯表现层，不读写模拟/存档/随机）。
 *
 * 正式资源：assets/resources/art/ui/customer_status_icons.png（192×24，8 列×1 行，24×24/格，透明 RGBA）。
 * 图上 8 格的语义（按实际画面核对；不是按生成时的文字顺序硬套）：
 *   0 footprints + arrow      → walking_to_browse（逛）
 *   1 eye + shelf             → browsing（看货）
 *   2 shopping basket         → walking_to_shelf（去选购）
 *   3 hand + shelf item       → selecting（选购）
 *   4 clock                   → waiting_for_queue（候账）
 *   5 two customers at queue  → queued（排队）
 *   6 door + out arrow        → leaving（离店）
 *   7 receipt + coin          → walking_to_queue（已下单/拿着小票去排队）
 * 核对说明：架构师文字顺序把 5/6/7 写作 walking_to_queue/queued/leaving，但生成的 5=两人候队、
 * 6=门+出箭头、7=小票+金币；若按位置硬套会让“排队”显示门、“离店”显示小票，故按画面语义映射。
 * 领域状态不变，仅影响头顶图标选择。
 */
export const CUSTOMER_STATUS_ICON_CELLS: Readonly<Record<StoreCustomerStatus, number>> = {
  walking_to_food_order:2, waiting_for_food:4, walking_to_food_pickup:7, waiting_for_seat:4, walking_to_food_seat:0, dining:1, walking_to_food_addon:2,
  walking_to_browse: 0,
  browsing: 1,
  walking_to_shelf: 2,
  selecting: 3,
  waiting_for_queue: 4,
  queued: 5,
  leaving: 6,
  walking_to_queue: 7,
};

/** All 8 statuses in sheet-cell order (for asset completeness tests). */
export const CUSTOMER_STATUS_ICON_CELL_ORDER: readonly StoreCustomerStatus[] = [
  "walking_to_browse", "browsing", "walking_to_shelf", "selecting",
  "waiting_for_queue", "queued", "leaving", "walking_to_queue",
];

export const CUSTOMER_STATUS_ICON_DISPLAY_SIZE = 24;
/** 角色 48×72、脚底锚点；贴图顶=脚底+68，图标底部留 6px 空隙、图标高24 → 图标中心≈脚底+86。 */
export const CUSTOMER_STATUS_ICON_ABOVE_HEAD_PX = 86;
export const CUSTOMER_STATUS_ICON_FADE_IN_SECONDS = 0.12;
export const CUSTOMER_STATUS_ICON_RISE_PX = 2;
export const CUSTOMER_STATUS_ICON_LEAVING_DRIFT_PX = 3;
export const CUSTOMER_STATUS_ICON_LEAVING_DRIFT_SECONDS = 0.18;
/** 帧间隔上限：切后台/卡顿恢复时不回放长段动画（与角色动画 0.1s 上限不同的独立表现常量）。 */
export const CUSTOMER_STATUS_ICON_MAX_STEP_SECONDS = 0.25;

export interface CustomerStatusIconPose {
  readonly cellIndex: number;
  /** 0..1；状态切换时 120ms 淡入，同一状态不重播。 */
  readonly opacity: number;
  /** 相对“脚底 + 86px”的偏移；淡入时从 -2px 上浮到 0。 */
  readonly offsetX: number;
  readonly offsetY: number;
  readonly statusChanged: boolean;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** 只读状态机/时间函数：给 marker 输出图标格与淡入/上浮/离店漂移；暂停 dt=0 原地冻结。 */
export class CustomerStatusIconView {
  private status: StoreCustomerStatus | null = null;
  private elapsedSeconds = 0;

  public update(status: StoreCustomerStatus, deltaSeconds: number): CustomerStatusIconPose {
    const dt = Number.isFinite(deltaSeconds) && deltaSeconds > 0
      ? Math.min(deltaSeconds, CUSTOMER_STATUS_ICON_MAX_STEP_SECONDS)
      : 0;
    const statusChanged = status !== this.status;
    if (statusChanged) {
      this.status = status;
      this.elapsedSeconds = 0;
    } else {
      this.elapsedSeconds += dt;
    }
    const fade = clamp01(this.elapsedSeconds / CUSTOMER_STATUS_ICON_FADE_IN_SECONDS);
    const eased = fade * fade * (3 - 2 * fade);
    const leaving = status === "leaving" ? clamp01(this.elapsedSeconds / CUSTOMER_STATUS_ICON_LEAVING_DRIFT_SECONDS) : 0;
    const drift = leaving * leaving * (3 - 2 * leaving);
    return {
      cellIndex: CUSTOMER_STATUS_ICON_CELLS[status],
      opacity: eased,
      offsetX: status === "leaving" ? CUSTOMER_STATUS_ICON_LEAVING_DRIFT_PX * drift : 0,
      offsetY: -CUSTOMER_STATUS_ICON_RISE_PX * (1 - eased) + (status === "leaving" ? CUSTOMER_STATUS_ICON_LEAVING_DRIFT_PX * drift : 0),
      statusChanged,
    };
  }

  public get currentStatus(): StoreCustomerStatus | null {
    return this.status;
  }
}
