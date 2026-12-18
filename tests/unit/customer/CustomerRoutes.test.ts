import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findCustomerRoutePath, parseCustomerRoutesConfig } from "../../../assets/scripts/domain/customer/CustomerRoutes";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";

function rawRoutes(): any { return JSON.parse(readFileSync("assets/resources/configs/customer_routes.json", "utf8")); }
function parse(raw: any) {
  return parseCustomerRoutesConfig(raw, (id) => PRODUCTION_GAME_CONFIG.getRegion(id),
    new Set(PRODUCTION_GAME_CONFIG.getShops().map((s) => s.id)),
    (shopId) => PRODUCTION_GAME_CONFIG.getShop(shopId).shelfContainerIds);
}
describe("TASK-007B CB01–CB03/CB12–CB13 顾客路线配置与避障", () => {
  it("CB01 正式路线加载，入口/出口/三货架/三队列/等候点均可达且队列不重合", () => {
    const config = parse(rawRoutes());
    expect(config.routes).toHaveLength(1);
    const r = config.routes[0]!;
    expect(r).toMatchObject({ shopId: "shop_main", regionId: "scene_shop", entrancePointId: "customer_entrance", exitPointId: "customer_exit" });
    expect(r.queuePointIds).toEqual(["customer_queue_01", "customer_queue_02", "customer_queue_03"]);
    expect(r.queuePointIds.map((id) => r.points.find((p) => p.id === id)!.position)).toEqual([
      { x: 700, y: 72 }, { x: 755, y: 72 }, { x: 810, y: 72 },
    ]);
    expect(new Set(r.queuePointIds.map((id) => r.points.find((p) => p.id === id)!.position.x)).size).toBe(3);
    expect(r.shelfAccessPoints.map((a) => a.containerId).sort()).toEqual([
      "shop_shelf_daily", "shop_shelf_snacks", "shop_shelf_stationery",
    ]);
    for (const access of r.shelfAccessPoints) {
      expect(findCustomerRoutePath(r, r.entrancePointId, access.pointId)).not.toBeNull();
      expect(findCustomerRoutePath(r, access.pointId, r.queuePointIds[0]!)).not.toBeNull();
    }
    expect(findCustomerRoutePath(r, r.entrancePointId, r.exitPointId)).toEqual(["customer_entrance", "customer_center", "customer_exit"]);
    expect(findCustomerRoutePath(r, "shelf_access_snacks", "customer_queue_03")).toEqual([
      "shelf_access_snacks", "customer_west", "customer_center", "customer_entrance", "customer_queue_01", "customer_queue_02", "customer_queue_03",
    ]);
    expect(Object.isFrozen(r.points[0])).toBe(true);
  });
  it("CB02/CB03/CB12 非法点、障碍内点、穿障碍边、未知货架、队列不足或不连通被拒绝", () => {
    expect(() => parse({ ...rawRoutes(), schemaVersion: 2 })).toThrow();
    const badPoint = rawRoutes(); badPoint.routes[0].points[2].position = { x: 700, y: 150 }; expect(() => parse(badPoint)).toThrow();
    const dup = rawRoutes(); dup.routes[0].points.push({ ...dup.routes[0].points[0] }); expect(() => parse(dup)).toThrow();
    const badEdge = rawRoutes(); badEdge.routes[0].edges.push({ fromId: "customer_west", toId: "customer_queue_01" }); expect(() => parse(badEdge)).toThrow();
    const badShelf = rawRoutes(); badShelf.routes[0].shelfAccessPoints[0].containerId = "shelf_missing"; expect(() => parse(badShelf)).toThrow();
    const badQueue = rawRoutes(); badQueue.routes[0].queuePointIds = []; expect(() => parse(badQueue)).toThrow();
    const dupQueue = rawRoutes(); dupQueue.routes[0].queuePointIds = ["customer_queue_01", "customer_queue_01"]; expect(() => parse(dupQueue)).toThrow();
    const cut = rawRoutes(); cut.routes[0].edges = cut.routes[0].edges.filter((e: any) => e.toId !== "customer_queue_03"); expect(() => parse(cut)).toThrow();
    const noEntrance = rawRoutes(); noEntrance.routes[0].entrancePointId = "missing"; expect(() => parse(noEntrance)).toThrow();
    const same = rawRoutes(); same.routes[0].exitPointId = same.routes[0].entrancePointId; expect(() => parse(same)).toThrow();
    const outside = rawRoutes(); outside.routes[0].points[0].position = { x: 10000, y: 64 }; expect(() => parse(outside)).toThrow();
  });
});
