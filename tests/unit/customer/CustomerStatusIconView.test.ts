import { describe, expect, it } from "vitest";
import {
  CUSTOMER_STATUS_ICON_ABOVE_HEAD_PX,
  CUSTOMER_STATUS_ICON_CELL_ORDER,
  CUSTOMER_STATUS_ICON_CELLS,
  CUSTOMER_STATUS_ICON_DISPLAY_SIZE,
  CUSTOMER_STATUS_ICON_FADE_IN_SECONDS,
  CUSTOMER_STATUS_ICON_RISE_PX,
  CustomerStatusIconView,
} from "../../../assets/scripts/presentation/customer/CustomerStatusIconView";
import type { StoreCustomerStatus } from "../../../assets/scripts/domain/customer/CustomerStoreSimulation";

const ALL_STATUSES: readonly StoreCustomerStatus[] = [
  "walking_to_browse", "browsing", "walking_to_shelf", "selecting",
  "waiting_for_queue", "walking_to_queue", "queued", "leaving",
];

describe("TASK-009H 顾客头顶状态图标（8 状态 8 图标、无文字）", () => {
  it("8 个状态各占 1 个唯一图标格（0..7 全覆盖）；按生成图语义映射 queued/leaving/walking_to_queue", () => {
    expect(Object.keys(CUSTOMER_STATUS_ICON_CELLS).filter(k=>ALL_STATUSES.includes(k as StoreCustomerStatus)).sort()).toEqual([...ALL_STATUSES].sort());
    expect(Object.keys(CUSTOMER_STATUS_ICON_CELLS)).toHaveLength(15);
    expect(CUSTOMER_STATUS_ICON_CELLS.walking_to_food_pickup).toBe(7);
    expect(CUSTOMER_STATUS_ICON_CELLS.waiting_for_seat).toBe(4);
    const used = ALL_STATUSES.map((status) => CUSTOMER_STATUS_ICON_CELLS[status]);
    expect(new Set(used).size).toBe(8);
    expect([...used].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    // 生成图实际画面：5=两人排队，6=门+出箭头，7=小票+金币；不能把门配给 queued、把小票配给 leaving。
    expect(CUSTOMER_STATUS_ICON_CELLS.queued).toBe(5);
    expect(CUSTOMER_STATUS_ICON_CELLS.leaving).toBe(6);
    expect(CUSTOMER_STATUS_ICON_CELLS.walking_to_queue).toBe(7);
    expect(new Set(CUSTOMER_STATUS_ICON_CELL_ORDER).size).toBe(8);
    expect(CUSTOMER_STATUS_ICON_CELL_ORDER.map((s) => CUSTOMER_STATUS_ICON_CELLS[s])).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it("几何：24×24 图标，中心在脚底锚点上方 86px（角色 48×72 头顶上方约 6px），无脚底/文字位置", () => {
    expect(CUSTOMER_STATUS_ICON_DISPLAY_SIZE).toBe(24);
    expect(CUSTOMER_STATUS_ICON_ABOVE_HEAD_PX).toBe(86);
    // 角色 sprite 顶 = 脚底 + 32 + 36 = 68；图标底 = 86-12 = 74 → 6px 空隙，不压头。
    expect(CUSTOMER_STATUS_ICON_ABOVE_HEAD_PX - 12 - 68).toBe(6);
    expect(CUSTOMER_STATUS_ICON_FADE_IN_SECONDS).toBe(0.12);
    expect(CUSTOMER_STATUS_ICON_RISE_PX).toBe(2);
  });

  it("首次/状态切换：120ms 淡入 + 从 -2px 上浮到 0；同一状态持续不重复播放", () => {
    const view = new CustomerStatusIconView();
    const first = view.update("walking_to_browse", 0);
    expect(first).toMatchObject({ cellIndex: 0, opacity: 0, offsetX: 0, offsetY: -2, statusChanged: true });
    const half = view.update("walking_to_browse", 0.06);
    expect(half.statusChanged).toBe(false);
    expect(half.opacity).toBeCloseTo(0.5, 5);
    expect(half.offsetY).toBeCloseTo(-1, 5);
    expect(half.cellIndex).toBe(0);
    const full = view.update("walking_to_browse", 0.06);
    expect(full.opacity).toBe(1);
    expect(full.offsetY).toBe(0);
    expect(full.statusChanged).toBe(false);
    // 同一状态继续推进：保持完全可见、偏移 0，不回放淡入。
    for (let i = 0; i < 20; i += 1) {
      const steady = view.update("walking_to_browse", 1 / 30);
      expect(steady).toMatchObject({ opacity: 1, offsetX: 0, offsetY: 0, statusChanged: false });
    }
  });

  it("换状态立即换图标格并重播一次 120ms 淡入；末态 8 格均可达", () => {
    const view = new CustomerStatusIconView();
    let previousCell = CUSTOMER_STATUS_ICON_CELLS.walking_to_browse;
    view.update("walking_to_browse", 0.5);
    for (const status of ALL_STATUSES.slice(1)) {
      const switched = view.update(status, 0);
      expect(switched.statusChanged).toBe(true);
      expect(switched.opacity).toBe(0);
      expect(switched.cellIndex).toBe(CUSTOMER_STATUS_ICON_CELLS[status]);
      expect(switched.cellIndex).not.toBe(previousCell);
      expect(switched.offsetY).toBe(-2);
      const done = view.update(status, 0.12);
      expect(done.opacity).toBe(1);
      expect(done.statusChanged).toBe(false);
      previousCell = switched.cellIndex;
    }
  });

  it("离店状态额外向右上轻移 3px（一次，不重复）；暂停/无效 dt 冻结当前姿态", () => {
    const leaving = new CustomerStatusIconView();
    expect(leaving.update("leaving", 0)).toMatchObject({ cellIndex: 6, opacity: 0, offsetX: 0, offsetY: -2 });
    const mid = leaving.update("leaving", 0.06);
    expect(mid.offsetX).toBeGreaterThan(0); expect(mid.offsetX).toBeLessThan(3);
    expect(mid.offsetY).toBeGreaterThan(-1); expect(mid.offsetY).toBeLessThan(0); // 上浮 + 已开始右上漂
    const done = leaving.update("leaving", 0.12);
    expect(done).toMatchObject({ opacity: 1, offsetX: 3, offsetY: 3, statusChanged: false });
    const later = leaving.update("leaving", 0.2);
    expect(later).toMatchObject({ opacity: 1, offsetX: 3, offsetY: 3, statusChanged: false });

    const paused = new CustomerStatusIconView();
    paused.update("browsing", 0);
    paused.update("browsing", 0.06);
    const frozen = paused.update("browsing", 0);
    expect(frozen.opacity).toBeCloseTo(0.5, 5);
    expect(frozen.offsetY).toBeCloseTo(-1, 5);
    expect(paused.update("browsing", Number.NaN).opacity).toBeCloseTo(0.5, 5);
    expect(paused.update("browsing", -1).opacity).toBeCloseTo(0.5, 5);
  });

  it("大帧间隔钳制到 0.25s，不补算长暂停/后台时间", () => {
    const view = new CustomerStatusIconView();
    view.update("selecting", 0);
    const huge = view.update("selecting", 10);
    expect(huge.opacity).toBe(1);
    expect(huge.statusChanged).toBe(false);
    // 新状态后立刻给大 dt：只推进 0.25s（足够完成 120ms 淡入），不会超过完成态。
    const switching = new CustomerStatusIconView();
    switching.update("queued", 0);
    const r = switching.update("queued", 10);
    expect(r.opacity).toBe(1);
    expect(r.cellIndex).toBe(5);
  });
});
