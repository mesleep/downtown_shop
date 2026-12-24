import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
// NOTE: keep this pure test cc-free (tsconfig.core has no cc type mapping); mirror the runtime key list.
const PIXEL_ART_TOWN_KEYS = [
  "shop_base", "shop_door", "wholesale_storefront", "door_return_shop", "door_return_market",
  "shop_sign_warm", "shop_sign_lightbox", "shop_sign_cloth",
  "shop_awning_red", "shop_awning_cream",
  "shop_lamp_lantern", "shop_lamp_sconce",
  "shop_window_goods", "shop_window_flowers", "shop_door_mat",
  "deco_pot_plant", "deco_pot_flower", "deco_bench", "deco_bike", "deco_menu_board", "deco_drink_barrel",
] as const;
const PIXEL_ART_TOWN_PATH_PREFIX = "art/coarse/town/";
import {
  TOWN_FACADE_SLOTS,
  TOWN_FRONTAGE_CATALOG,
  TOWN_FRONTAGE_CLEAR_RECT,
  TOWN_FRONTAGE_RECT,
  TOWN_DEFAULT_FRONTAGE_MODULES,
  TOWN_SHOP_FACADE_RECT,
  TOWN_WHOLESALE_FACADE_RECT,
  defaultTownExteriorRenderState,
  doorClickRect,
  doorVisualRect,
  facadeSlotArtKey,
  frontageModuleRect,
  pointInTownRect,
  resolveTownExteriorRenderState,
  uiToWorld,
  worldToUi,
  type TownRect,
} from "../../../assets/scripts/presentation/world/TownArtLayout";
import { classifyWorldNodeName } from "../../../assets/scripts/presentation/world/WorldDepthOrder";

function overlaps(a: TownRect, b: TownRect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

describe("TASK-012C/D 店面/外部装饰渲染几何（纯表现层约定）", () => {
  it("自店/批发部立面 rect 与门锚点/净空/前坪一致，不越入门前净空", () => {
    expect(TOWN_SHOP_FACADE_RECT).toEqual({ x: 544, y: 896, width: 320, height: 192 });
    expect(TOWN_WHOLESALE_FACADE_RECT).toEqual({ x: 1184, y: 416, width: 384, height: 224 });
    expect(TOWN_FRONTAGE_RECT).toEqual({ x: 512, y: 768, width: 384, height: 128 });
    expect(TOWN_FRONTAGE_CLEAR_RECT).toEqual({ x: 656, y: 768, width: 96, height: 128 });
    // 门垫是在门槛下方的固定槽位；前坪模块不得覆盖门前净空。
    const mat = TOWN_FACADE_SLOTS.find((slot) => slot.slotId === "door_mat")!;
    expect(mat.rect).toEqual({ x: 680, y: 880, width: 48, height: 16 });
    // 门垫是门槛固定槽位（允许覆盖净空带最前端 16px），但自由前坪模块不得进入净空列。
    for (const module of TOWN_DEFAULT_FRONTAGE_MODULES) {
      const rect = frontageModuleRect(module)!;
      expect(rect.x).toBeGreaterThanOrEqual(TOWN_FRONTAGE_RECT.x);
      expect(rect.y).toBeGreaterThanOrEqual(TOWN_FRONTAGE_RECT.y);
      expect(rect.x + rect.width).toBeLessThanOrEqual(TOWN_FRONTAGE_RECT.x + TOWN_FRONTAGE_RECT.width);
      expect(rect.y + rect.height).toBeLessThanOrEqual(TOWN_FRONTAGE_RECT.y + TOWN_FRONTAGE_RECT.height);
      expect(overlaps(rect, TOWN_FRONTAGE_CLEAR_RECT), module.id).toBe(false);
    }
    const defaults = TOWN_DEFAULT_FRONTAGE_MODULES.map((module) => frontageModuleRect(module)!);
    for (let i = 0; i < defaults.length; i += 1) {
      for (let j = i + 1; j < defaults.length; j += 1) {
        expect(overlaps(defaults[i]!, defaults[j]!), `${i}/${j}`).toBe(false);
      }
    }
  });

  it("facade 6 槽位与默认 catalog 完整；spriteAssetId 对齐 PIXEL_ART_TOWN_KEYS", () => {
    expect(TOWN_FACADE_SLOTS.map((slot) => slot.slotId)).toEqual(["signboard", "awning", "doorlamp", "window_left", "window_right", "door_mat"]);
    expect(TOWN_FACADE_SLOTS.find((slot) => slot.slotId === "signboard")!.rect).toEqual({ x: 640, y: 1024, width: 128, height: 32 });
    expect(TOWN_FACADE_SLOTS.find((slot) => slot.slotId === "awning")!.rect).toEqual({ x: 624, y: 936, width: 160, height: 64 });
    expect(TOWN_FRONTAGE_CATALOG.map((entry) => entry.catalogId)).toEqual([
      "ext_pot_plant", "ext_pot_flower", "ext_bench", "ext_bike", "ext_menu_board", "ext_drink_barrel",
    ]);
    const artKeys = new Set<string>([
      ...TOWN_FACADE_SLOTS.flatMap((slot) => slot.options.map((option) => option.artKey)),
      ...TOWN_FRONTAGE_CATALOG.map((entry) => entry.artKey),
      "shop_base", "shop_door", "wholesale_storefront", "door_return_shop", "door_return_market",
    ]);
    for (const key of artKeys) expect(PIXEL_ART_TOWN_KEYS as readonly string[], key).toContain(key);
    for (const key of PIXEL_ART_TOWN_KEYS) {
      const runtimeFile = resolve(__dirname, "../../../assets/resources", PIXEL_ART_TOWN_PATH_PREFIX, `${key}.png`);
      expect(existsSync(runtimeFile), `${key}.png 已交付到运行时美术`).toBe(true);
    }
    expect(facadeSlotArtKey("signboard", "ext_sign_lightbox")).toBe("shop_sign_lightbox");
    expect(facadeSlotArtKey("signboard", null)).toBeNull();
  });

  it("v2 快照：空槽=置空，不再回退默认；legacy 内景快照回退默认外部布局", () => {
    const legacy = resolveTownExteriorRenderState({ schemaVersion: 1, instances: [{ id: "shelf_snacks_main", area: "interior", spaceId: "shop_floor" }] });
    expect(legacy.hasExplicitExterior).toBe(false);
    expect(legacy.facadeSelections.signboard).toBe("ext_sign_warm");
    expect(legacy.frontageModules.map((m) => m.catalogId)).toEqual(["ext_pot_plant", "ext_bench", "ext_bike"]);

    const v2 = resolveTownExteriorRenderState({
      schemaVersion: 2,
      instances: [
        { id: "facade_signboard", catalogId: "ext_sign_cloth", area: "exterior", spaceId: "shop_facade", slotId: "signboard", gridX: 40, gridY: 64, rotation: 0, level: 1 },
        { id: "facade_awning", catalogId: "ext_awning_cream", area: "exterior", spaceId: "shop_facade", slotId: "awning", gridX: 39, gridY: 58, rotation: 0, level: 1 },
        { id: "ext_default_plant", catalogId: "ext_pot_plant", area: "exterior", spaceId: "shop_frontage", slotId: null, gridX: 1, gridY: 3, rotation: 0, level: 1 },
        { id: "ext_drink_barrel_1", catalogId: "ext_drink_barrel", area: "exterior", spaceId: "shop_frontage", slotId: null, gridX: 21, gridY: 3, rotation: 90, level: 1 },
      ],
    });
    expect(v2.hasExplicitExterior).toBe(true);
    expect(v2.facadeSelections.signboard).toBe("ext_sign_cloth");
    expect(v2.facadeSelections.awning).toBe("ext_awning_cream");
    // absent windows/lamp/mat intentionally empty
    expect(v2.facadeSelections.doorlamp).toBeNull();
    expect(v2.facadeSelections.window_left).toBeNull();
    expect(v2.facadeSelections.door_mat).toBeNull();
    expect(v2.frontageModules.map((m) => m.catalogId)).toEqual(["ext_pot_plant", "ext_drink_barrel"]);
    // 90° rotation swaps footprint cells, still inside frontage? gx21*16+512=848; +3 cells (48) =896 ok.
    expect(frontageModuleRect(v2.frontageModules[1]!)).toEqual({ x: 848, y: 816, width: 48, height: 32 });

    const emptyFrontage = resolveTownExteriorRenderState({
      schemaVersion: 2,
      instances: [
        { id: "facade_signboard", catalogId: "ext_sign_warm", area: "exterior", spaceId: "shop_facade", slotId: "signboard", gridX: 40, gridY: 64, rotation: 0, level: 1 },
      ],
    });
    expect(emptyFrontage.frontageModules).toEqual([]);
  });

  it("门可视化/点击 rect 支持四向 + 最小 64×72 点击窗与站位点判定", () => {
    const up = { x: 704, y: 880, width: 64, height: 80, facing: "up" as const };
    expect(doorVisualRect(up)).toEqual({ x: 672, y: 896, width: 64, height: 80 });
    const upClick = doorClickRect(up);
    expect(upClick.width).toBeGreaterThanOrEqual(64);
    expect(upClick.height).toBeGreaterThanOrEqual(72);
    expect(pointInTownRect(upClick, 704, 880)).toBe(true);
    expect(pointInTownRect(upClick, 672, 950)).toBe(true);
    expect(pointInTownRect(upClick, 600, 880)).toBe(false);

    const down = { x: 480, y: 104, width: 64, height: 64, facing: "down" as const };
    expect(doorVisualRect(down)).toEqual({ x: 448, y: 24, width: 64, height: 64 });
    expect(pointInTownRect(doorClickRect(down), 480, 104)).toBe(true);
    const left = { x: 104, y: 416, width: 64, height: 64, facing: "left" as const };
    expect(doorVisualRect(left)).toEqual({ x: 24, y: 384, width: 64, height: 64 });
    const right = { x: 100, y: 100, width: 64, height: 64, facing: "right" as const };
    expect(doorVisualRect(right)).toEqual({ x: 116, y: 68, width: 64, height: 64 });
  });

  it("世界与 UI 坐标互转 round-trip；城镇层级命名分类正确", () => {
    expect(worldToUi(704, 880, -704, -856, 1280, 720)).toEqual({ x: 640, y: 384 });
    expect(uiToWorld(640, 384, -704, -856, 1280, 720)).toEqual({ x: 704, y: 880 });
    expect(classifyWorldNodeName("TownBase_ShopFacade")).toBe("background");
    expect(classifyWorldNodeName("TownProp_ext_default_plant")).toBe("character");
    expect(classifyWorldNodeName("TownUpper_DoorPrompt")).toBe("other");
  });

  it("默认外观状态可序列化签名且稳定", () => {
    const s = defaultTownExteriorRenderState();
    expect(s.facadeSelections).toMatchObject({
      signboard: "ext_sign_warm", awning: "ext_awning_red", doorlamp: "ext_lamp_lantern",
      window_left: "ext_window_goods", window_right: "ext_window_goods", door_mat: "ext_door_mat",
    });
    expect(s.frontageModules).toHaveLength(3);
  });
});
