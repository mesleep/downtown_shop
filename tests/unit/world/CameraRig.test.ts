import { describe, expect, it } from "vitest";
import {
  CameraRig,
  cameraFreeBounds,
  cameraLayoutBounds,
  DEFAULT_CAMERA_RIG_TUNING,
} from "../../../assets/scripts/application/world/CameraRig";
import { computeCameraCenter } from "../../../assets/scripts/application/world/WorldNavigation";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";

function rigFor(regionId: string, viewport = { width: 1280, height: 720 }): { rig: CameraRig; region: ReturnType<typeof PRODUCTION_GAME_CONFIG.getRegion>; viewport: { width: number; height: number } } {
  const region = PRODUCTION_GAME_CONFIG.getRegion(regionId);
  const rig = new CameraRig();
  rig.configure(region, viewport);
  return { rig, region, viewport };
}

describe("TASK-015C CameraRig：follow / free / layout 与坐标边界", () => {
  it("follow：死区内镜头不动；超出死区后平滑追赶；地图小于视口时居中", () => {
    const large = rigFor("scene_old_street");
    large.rig.snapToPlayer({ x: 704, y: 856 });
    expect(large.rig.getCenter()).toEqual({ x: 704, y: 856 });
    // 玩家在 96×64 死区内移动：镜头中心保持不变
    large.rig.update({ x: 734, y: 876 }, 1 / 60);
    expect(large.rig.getCenter()).toEqual({ x: 704, y: 856 });
    // 向右走出死区（>48px），目标 = player.x - 48
    const p = { x: 784, y: 856 };
    large.rig.update(p, 1 / 60);
    expect(large.rig.getTarget().x).toBe(784 - 48);
    const mid = large.rig.getCenter().x;
    expect(mid).toBeGreaterThan(704);
    expect(mid).toBeLessThan(784 - 48);
    // 80ms 半衰期：一帧(16.7ms)约追 13.4%；再推进多帧后收敛到目标（0.5px 内直接贴合）
    for (let i = 0; i < 120; i += 1) large.rig.update(p, 1 / 60);
    expect(large.rig.getCenter().x).toBeCloseTo(784 - 48, 6);
    // 小图（960<1280）在 follow 始终水平居中
    const small = rigFor("scene_shop");
    small.rig.snapToPlayer({ x: 800, y: 500 });
    expect(small.rig.getCenter().x).toBe(480);
    small.rig.update({ x: 900, y: 500 }, 1 / 60);
    expect(small.rig.getCenter().x).toBe(480);
  });

  it("free：小地图仍允许 ±96px 观察偏移；panByScreen 拖右→中心左移；玩家移动自动回 follow", () => {
    const { rig } = rigFor("scene_shop");
    rig.snapToPlayer({ x: 480, y: 150 });
    rig.panByScreen(40, 10);
    expect(rig.getMode()).toBe("free");
    expect(rig.getCenter().x).toBe(480 - 40);
    expect(rig.getCenter().y).toBe(352 - 10);
    // 远距离拖拽被 ±96 边界限制（小图 free）
    rig.panByScreen(-9999, 9999);
    expect(rig.getCenter().x).toBe(480 + 96);
    expect(rig.getCenter().y).toBe(352 - 96);
    expect(cameraFreeBounds({ width: 960, height: 704 }, { width: 1280, height: 720 }, 96)).toEqual({ minX: 384, maxX: 576, minY: 256, maxY: 448 });
    // 玩家移动 → 自动 follow，不会把镜头留在别处（小图 follow 目标居中 → 平滑回中）
    rig.update({ x: 490, y: 150 }, 1 / 60);
    expect(rig.getMode()).toBe("follow");
    expect(rig.getCenter().x).toBeGreaterThan(480);
    expect(rig.getCenter().x).toBeLessThan(566);
    for (let i = 0; i < 120; i += 1) rig.update({ x: 490, y: 150 }, 1 / 60);
    expect(rig.getCenter().x).toBeCloseTo(480, 6);
    // 玩家静止时仍可自由拖动（自由镜头不依赖移动）
    rig.panByScreen(10, 0);
    expect(rig.getMode()).toBe("free");
    expect(rig.update({ x: 490, y: 150 }, 1 / 60).x).toBe(480 - 10);
  });

  it("layout：小图/大图允许 96px 观察余量，地图更小时按视口差追加；装修手形平移不移动玩家", () => {
    const shop = rigFor("scene_shop");
    shop.rig.snapToPlayer({ x: 480, y: 150 });
    shop.rig.enterLayout({ x: 480, y: 150 });
    expect(shop.rig.getMode()).toBe("layout");
    const sb = cameraLayoutBounds({ width: 960, height: 704 }, { width: 1280, height: 720 }, 96);
    expect(sb.minX).toBeLessThan(480);
    expect(sb.maxX).toBe(736);
    shop.rig.panByScreen(-99999, 0); // 拖到最右
    expect(shop.rig.getCenter().x).toBeCloseTo(sb.maxX, 6);
    const street = rigFor("scene_old_street");
    street.rig.snapToPlayer({ x: 704, y: 856 });
    street.rig.enterLayout({ x: 704, y: 856 });
    const stb = cameraLayoutBounds({ width: 2048, height: 1536 }, { width: 1280, height: 720 }, 96);
    expect(stb).toEqual({ minX: 544, maxX: 1504, minY: 264, maxY: 1272 });
    street.rig.panByScreen(-9999, 9999);
    expect(street.rig.getCenter()).toEqual({ x: 1504, y: 264 });
    // 退出装修恢复跟随并立即定位（不残留 layout/free 偏移）
    street.rig.exitLayout({ x: 704, y: 856 });
    expect(street.rig.getMode()).toBe("follow");
    expect(street.rig.getCenter()).toEqual(computeCameraCenter(street.region, { x: 704, y: 856 }, street.viewport));
  });

  it("IJKL 键盘 panByKeyboard 秒速 480；follow 自动进入 free；F recenter 回 follow；切场景 snap 清偏移", () => {
    const { rig, region, viewport } = rigFor("scene_old_street");
    rig.snapToPlayer({ x: 704, y: 856 });
    const start = rig.getCenter();
    rig.panByKeyboard(480 / 60, 0); // 一帧
    expect(rig.getMode()).toBe("free");
    expect(rig.getCenter().x).toBeCloseTo(start.x + 8, 6);
    rig.panByKeyboard(0, 20);
    expect(rig.getCenter().y).toBeCloseTo(start.y + 20, 6);
    rig.recenter({ x: 704, y: 856 }, false);
    expect(rig.getMode()).toBe("follow");
    expect(rig.getCenter()).toEqual(computeCameraCenter(region, { x: 704, y: 856 }, viewport));
    // 切场景：configure 新地图并 snap；无上一地图残留
    rig.configure(PRODUCTION_GAME_CONFIG.getRegion("scene_shop"), viewport);
    rig.snapToPlayer({ x: 480, y: 150 });
    expect(rig.getCenter()).toEqual({ x: 480, y: 352 });
    expect(rig.getWorld()).toEqual({ width: 960, height: 704 });
  });

  it("视口变化重新限制边界；reset/snap 不修改玩家位置，不消费随机", () => {
    const { rig } = rigFor("scene_old_street", { width: 1280, height: 720 });
    rig.snapToPlayer({ x: 1200, y: 1200 });
    rig.panByScreen(-9999, 0);
    expect(rig.getCenter().x).toBe(1408); // free 大地图按边界限制（非 layout 的 96px 余量）
    // 更窄视口：可见范围变大 → free 边界重算（2048×1536, 1024×900）
    rig.configure(PRODUCTION_GAME_CONFIG.getRegion("scene_old_street"), { width: 1024, height: 900 });
    expect(rig.getCenter().x).toBeLessThanOrEqual(2048 - 1024 / 2);
    expect(rig.getMode()).toBe("free");
    rig.snapToPlayer({ x: 500, y: 500 });
    expect(rig.getMode()).toBe("follow");
    expect(rig.getCenter()).toEqual(computeCameraCenter(PRODUCTION_GAME_CONFIG.getRegion("scene_old_street"), { x: 500, y: 500 }, { width: 1024, height: 900 }));
    expect(DEFAULT_CAMERA_RIG_TUNING.keyboardPanSpeedPxPerSecond).toBe(480);
  });
});
