import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { advanceCustomerJourney, createCustomerJourney, isJourneyArrived, remainingJourneyDistance, sampleJourneyPosition, validateCustomerJourney, CUSTOMER_MOVE_UNITS_PER_GAME_MINUTE } from "../../../assets/scripts/domain/customer/CustomerMovement";
import { parseCustomerRoutesConfig } from "../../../assets/scripts/domain/customer/CustomerRoutes";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";

function route() {
  const raw = JSON.parse(readFileSync("assets/resources/configs/customer_routes.json", "utf8"));
  return parseCustomerRoutesConfig(raw, (id) => PRODUCTION_GAME_CONFIG.getRegion(id), new Set(["shop_main"]), () => PRODUCTION_GAME_CONFIG.getShop("shop_main").shelfContainerIds).routes[0]!;
}
describe("TASK-007B CB03–CB05 顾客逻辑移动", () => {
  it("沿合法路线按64单位/游戏分钟移动，不瞬移、不穿障碍，到点后停住", () => {
    const r = route();
    let j = createCustomerJourney(r, "customer_entrance", "customer_queue_01");
    expect(sampleJourneyPosition(r, j)).toEqual({ x: 480, y: 64 });
    j = advanceCustomerJourney(r, j, 1);
    const firstSegment = Math.hypot(220, 8);
    expect(sampleJourneyPosition(r, j).x).toBeCloseTo(480 + 64 * 220 / firstSegment, 6);
    expect(sampleJourneyPosition(r, j).y).toBeCloseTo(64 + 64 * 8 / firstSegment, 6);
    const arriveMinutes = remainingJourneyDistance(r, j) / CUSTOMER_MOVE_UNITS_PER_GAME_MINUTE;
    j = advanceCustomerJourney(r, j, arriveMinutes);
    expect(isJourneyArrived(j)).toBe(true);
    expect(sampleJourneyPosition(r, j)).toEqual({ x: 700, y: 72 });
    const after = advanceCustomerJourney(r, j, 50);
    expect(after).toEqual(j);
  });
  it("CB05 一次推进与任意分段推进一致；浏览点到货架/队列均沿路线", () => {
    const r = route();
    const whole = createCustomerJourney(r, "customer_entrance", "shelf_access_snacks");
    const segmented = createCustomerJourney(r, "customer_entrance", "shelf_access_snacks");
    const total = remainingJourneyDistance(r, whole) / CUSTOMER_MOVE_UNITS_PER_GAME_MINUTE;
    const a = advanceCustomerJourney(r, whole, total);
    let b = segmented;
    for (const minute of [0.1, 0.25, 0.65, 1.2, 2.3]) b = advanceCustomerJourney(r, b, minute);
    const rest = total - (0.1 + 0.25 + 0.65 + 1.2 + 2.3);
    b = advanceCustomerJourney(r, b, rest);
    expect(b).toEqual(a);
    expect(sampleJourneyPosition(r, b)).toEqual({ x: 250, y: 390 });
    const toQueue = createCustomerJourney(r, "shelf_access_snacks", "customer_queue_03");
    expect(toQueue.path).toEqual(["shelf_access_snacks", "customer_west", "customer_center", "customer_entrance", "customer_queue_01", "customer_queue_02", "customer_queue_03"]);
    expect(toQueue.path.every((id) => r.points.some((p) => p.id === id))).toBe(true);
  });
  it("非法行程快照拒绝：未知点、断边、进度越界、提前到达", () => {
    const r = route(); const good = JSON.parse(JSON.stringify(createCustomerJourney(r, "customer_entrance", "customer_queue_01")));
    expect(validateCustomerJourney(r, good)).toEqual(good);
    expect(() => validateCustomerJourney(r, { ...good, path: ["customer_entrance", "customer_queue_03"] })).toThrow();
    expect(() => validateCustomerJourney(r, { ...good, path: ["missing", "customer_queue_01"] })).toThrow();
    expect(() => validateCustomerJourney(r, { ...good, segmentProgress: 1 })).toThrow();
    expect(() => validateCustomerJourney(r, { ...good, targetIndex: good.path.length - 1, segmentProgress: 0.5 })).toThrow();
  });
});
