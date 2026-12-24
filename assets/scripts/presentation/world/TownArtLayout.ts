/**
 * TASK-012C/D — pure town storefront/exterior rendering geometry (Cocos-free, world y-up).
 * Mirrors the agreed geometry in docs/evidence/UI-FOLLOWUP-3-2026-12-25/architect-reply-0040.md
 * after converting screen y-down specs to game world y-up (2048×1536 → worldY=1536-screenY).
 */
import { getDoorClickRect, getDoorVisualRect, type DoorRectSource } from "../../domain/world/DoorPortal";

export const TOWN_WORLD_WIDTH = 2048;
export const TOWN_WORLD_HEIGHT = 1536;

export interface TownRect { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
export interface TownPoint { readonly x: number; readonly y: number }

export const TOWN_SHOP_FACADE_RECT: TownRect = { x: 544, y: 896, width: 320, height: 192 };
export const TOWN_WHOLESALE_FACADE_RECT: TownRect = { x: 1184, y: 416, width: 384, height: 224 };

/** Art sprite keys (assets/resources/art/coarse/town/<key>.png). */
export const TOWN_ART = {
  shopBase: "shop_base",
  shopDoor: "shop_door",
  wholesale: "wholesale_storefront",
  returnShop: "door_return_shop",
  returnMarket: "door_return_market",
  signWarm: "shop_sign_warm",
  signLightbox: "shop_sign_lightbox",
  signCloth: "shop_sign_cloth",
  awningRed: "shop_awning_red",
  awningCream: "shop_awning_cream",
  lampLantern: "shop_lamp_lantern",
  lampSconce: "shop_lamp_sconce",
  windowGoods: "shop_window_goods",
  windowFlowers: "shop_window_flowers",
  doorMat: "shop_door_mat",
  potPlant: "deco_pot_plant",
  potFlower: "deco_pot_flower",
  bench: "deco_bench",
  bike: "deco_bike",
  menuBoard: "deco_menu_board",
  drinkBarrel: "deco_drink_barrel",
} as const;

export interface TownFacadeSlotDef {
  readonly slotId: string;
  readonly label: string;
  readonly rect: TownRect;
  readonly defaultCatalogId: string | null;
  readonly options: readonly { readonly catalogId: string; readonly displayName: string; readonly artKey: string; readonly exteriorEffect?: string }[];
}

/** Fixed overlay slots on the self-shop facade (world coords, y-up). */
export const TOWN_FACADE_SLOTS: readonly TownFacadeSlotDef[] = [
  {
    slotId: "signboard", label: "招牌", rect: { x: 640, y: 1024, width: 128, height: 32 }, defaultCatalogId: "ext_sign_warm",
    options: [
      { catalogId: "ext_sign_warm", displayName: "暖木招牌", artKey: TOWN_ART.signWarm, exteriorEffect: "到店权重 +5%" },
      { catalogId: "ext_sign_lightbox", displayName: "灯箱招牌", artKey: TOWN_ART.signLightbox, exteriorEffect: "到店权重 +5%" },
      { catalogId: "ext_sign_cloth", displayName: "布招", artKey: TOWN_ART.signCloth, exteriorEffect: "到店权重 +4%" },
    ],
  },
  {
    slotId: "awning", label: "雨棚", rect: { x: 624, y: 936, width: 160, height: 64 }, defaultCatalogId: "ext_awning_red",
    options: [
      { catalogId: "ext_awning_red", displayName: "红白雨棚", artKey: TOWN_ART.awningRed },
      { catalogId: "ext_awning_cream", displayName: "米绿雨棚", artKey: TOWN_ART.awningCream },
    ],
  },
  {
    slotId: "doorlamp", label: "门灯", rect: { x: 648, y: 936, width: 32, height: 32 }, defaultCatalogId: "ext_lamp_lantern",
    options: [
      { catalogId: "ext_lamp_lantern", displayName: "暖灯笼", artKey: TOWN_ART.lampLantern, exteriorEffect: "到店权重 +3%" },
      { catalogId: "ext_lamp_sconce", displayName: "黄铜壁灯", artKey: TOWN_ART.lampSconce, exteriorEffect: "到店权重 +3%" },
    ],
  },
  {
    slotId: "window_left", label: "左橱窗", rect: { x: 560, y: 936, width: 64, height: 64 }, defaultCatalogId: "ext_window_goods",
    options: [
      { catalogId: "ext_window_goods", displayName: "杂货陈列", artKey: TOWN_ART.windowGoods },
      { catalogId: "ext_window_flowers", displayName: "花艺橱窗", artKey: TOWN_ART.windowFlowers },
    ],
  },
  {
    slotId: "window_right", label: "右橱窗", rect: { x: 784, y: 936, width: 64, height: 64 }, defaultCatalogId: "ext_window_goods",
    options: [
      { catalogId: "ext_window_goods", displayName: "杂货陈列", artKey: TOWN_ART.windowGoods },
      { catalogId: "ext_window_flowers", displayName: "花艺橱窗", artKey: TOWN_ART.windowFlowers },
    ],
  },
  {
    slotId: "door_mat", label: "门垫", rect: { x: 680, y: 880, width: 48, height: 16 }, defaultCatalogId: "ext_door_mat",
    options: [{ catalogId: "ext_door_mat", displayName: "欢迎门垫", artKey: TOWN_ART.doorMat }],
  },
];

export const TOWN_FRONTAGE_RECT: TownRect = { x: 512, y: 768, width: 384, height: 128 };
export const TOWN_FRONTAGE_ORIGIN: TownPoint = { x: 512, y: 768 };
export const TOWN_FRONTAGE_GRID = 16;
export const TOWN_FRONTAGE_COLS = 24;
export const TOWN_FRONTAGE_ROWS = 8;
/** Door clear column for the self-shop: no free frontage module may overlap this world rect. */
export const TOWN_FRONTAGE_CLEAR_RECT: TownRect = { x: 656, y: 768, width: 96, height: 128 };

export interface TownFrontageCatalogDef {
  readonly catalogId: string;
  readonly displayName: string;
  readonly artKey: string;
  readonly cellsX: number;
  readonly cellsY: number;
  readonly rotatable: boolean;
  readonly exteriorEffect?: string;
}

export const TOWN_FRONTAGE_CATALOG: readonly TownFrontageCatalogDef[] = [
  { catalogId: "ext_pot_plant", displayName: "大叶盆栽", artKey: TOWN_ART.potPlant, cellsX: 2, cellsY: 3, rotatable: false },
  { catalogId: "ext_pot_flower", displayName: "开花盆栽", artKey: TOWN_ART.potFlower, cellsX: 2, cellsY: 3, rotatable: false },
  { catalogId: "ext_bench", displayName: "木长椅", artKey: TOWN_ART.bench, cellsX: 4, cellsY: 2, rotatable: true, exteriorEffect: "停留意愿 +2%" },
  { catalogId: "ext_bike", displayName: "老自行车", artKey: TOWN_ART.bike, cellsX: 4, cellsY: 3, rotatable: false },
  { catalogId: "ext_menu_board", displayName: "菜单牌", artKey: TOWN_ART.menuBoard, cellsX: 2, cellsY: 3, rotatable: false },
  { catalogId: "ext_drink_barrel", displayName: "饮料桶", artKey: TOWN_ART.drinkBarrel, cellsX: 2, cellsY: 3, rotatable: false, exteriorEffect: "首次购买意愿 +2%" },
];

export interface TownFrontageModule {
  readonly id: string;
  readonly catalogId: string;
  readonly gridX: number;
  readonly gridY: number;
  readonly rotation: number;
}

export const TOWN_DEFAULT_FRONTAGE_MODULES: readonly TownFrontageModule[] = [
  { id: "ext_default_plant", catalogId: "ext_pot_plant", gridX: 1, gridY: 3, rotation: 0 },
  { id: "ext_default_bench", catalogId: "ext_bench", gridX: 1, gridY: 0, rotation: 0 },
  { id: "ext_default_bike", catalogId: "ext_bike", gridX: 20, gridY: 2, rotation: 0 },
];

export interface TownExteriorRenderState {
  readonly facadeSelections: Readonly<Record<string, string | null>>;
  readonly frontageModules: readonly TownFrontageModule[];
  /** true when snapshot carried explicit exterior data (so an empty frontage stays empty). */
  readonly hasExplicitExterior: boolean;
}

export function defaultTownExteriorRenderState(): TownExteriorRenderState {
  const facadeSelections: Record<string, string | null> = {};
  for (const slot of TOWN_FACADE_SLOTS) facadeSelections[slot.slotId] = slot.defaultCatalogId;
  return { facadeSelections, frontageModules: TOWN_DEFAULT_FRONTAGE_MODULES.map((m) => ({ ...m })), hasExplicitExterior: false };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function facadeSlotArtKey(slotId: string, catalogId: string | null | undefined): string | null {
  if (catalogId === null || catalogId === undefined) return null;
  const slot = TOWN_FACADE_SLOTS.find((candidate) => candidate.slotId === slotId);
  return slot?.options.find((option) => option.catalogId === catalogId)?.artKey ?? null;
}

export function frontageCatalogEntry(catalogId: string): TownFrontageCatalogDef | null {
  return TOWN_FRONTAGE_CATALOG.find((candidate) => candidate.catalogId === catalogId) ?? null;
}

export function frontageModuleRect(module: Pick<TownFrontageModule, "catalogId" | "gridX" | "gridY" | "rotation">): TownRect | null {
  const entry = frontageCatalogEntry(module.catalogId);
  if (entry === null || !Number.isFinite(module.gridX) || !Number.isFinite(module.gridY)) return null;
  const swapped = Math.abs(module.rotation % 180) === 90;
  const cellsX = swapped ? entry.cellsY : entry.cellsX;
  const cellsY = swapped ? entry.cellsX : entry.cellsY;
  return {
    x: TOWN_FRONTAGE_ORIGIN.x + Math.round(module.gridX) * TOWN_FRONTAGE_GRID,
    y: TOWN_FRONTAGE_ORIGIN.y + Math.round(module.gridY) * TOWN_FRONTAGE_GRID,
    width: cellsX * TOWN_FRONTAGE_GRID,
    height: cellsY * TOWN_FRONTAGE_GRID,
  };
}

/** Read committed/draft snapshot from StoreLayoutService (tolerant to v1/interior-only). */
export function resolveTownExteriorRenderState(snapshot: unknown): TownExteriorRenderState {
  const fallback = defaultTownExteriorRenderState();
  if (!isRecord(snapshot)) return fallback;
  const facadeSelections: Record<string, string | null> = { ...fallback.facadeSelections };
  const modulesRaw = Array.isArray(snapshot.modules) ? snapshot.modules : Array.isArray(snapshot.instances) ? snapshot.instances : [];
  let hasExplicitExterior = false;
  // v2 snapshots carry facade selections as explicit spaceId:"shop_facade" instances; a missing
  // slot means deliberately empty (null), not the default. Detect exterior before applying.
  const explicitExterior = modulesRaw.some((raw) => isRecord(raw) && (
    raw.area === "exterior" || raw.spaceId === "shop_facade" || raw.spaceId === "shop_frontage"
  )) || isRecord(snapshot.facadeSelections) || isRecord(snapshot.facadeSlots) || isRecord(snapshot.exterior);
  if (explicitExterior) {
    hasExplicitExterior = true;
    for (const slot of TOWN_FACADE_SLOTS) facadeSelections[slot.slotId] = null;
  }
  const frontageModules: TownFrontageModule[] = [];

  // Optional explicit facadeSelections map if provided by a future/alternate snapshot shape.
  const facadeMap = isRecord(snapshot.facadeSelections) ? snapshot.facadeSelections : isRecord(snapshot.facadeSlots) ? snapshot.facadeSlots : null;
  if (facadeMap !== null) {
    for (const slot of TOWN_FACADE_SLOTS) {
      const value = facadeMap[slot.slotId];
      if (typeof value === "string" || value === null) facadeSelections[slot.slotId] = value;
    }
  }

  for (const raw of modulesRaw) {
    if (!isRecord(raw)) continue;
    const catalogId = typeof raw.catalogId === "string" ? raw.catalogId : "";
    const spaceId = typeof raw.spaceId === "string" ? raw.spaceId : typeof raw.space === "string" ? raw.space : "";
    const area = typeof raw.area === "string" ? raw.area : "";
    const isExterior = area === "exterior" || spaceId === "shop_facade" || spaceId === "shop_frontage";
    if (!isExterior) continue;
    hasExplicitExterior = true;
    if (spaceId === "shop_facade" || catalogId.startsWith("ext_sign_") || catalogId.startsWith("ext_awning_") || catalogId.startsWith("ext_lamp_") || catalogId.startsWith("ext_window_") || catalogId === "ext_door_mat") {
      let slotId = typeof raw.slotId === "string" ? raw.slotId : "";
      if (slotId === "") {
        const matched = TOWN_FACADE_SLOTS.find((slot) => slot.options.some((option) => option.catalogId === catalogId));
        slotId = matched?.slotId ?? "";
      }
      if (slotId !== "" && TOWN_FACADE_SLOTS.some((slot) => slot.slotId === slotId)) {
        facadeSelections[slotId] = catalogId === "" ? null : catalogId;
      }
      continue;
    }
    if (spaceId === "shop_frontage" || catalogId.startsWith("ext_pot_") || catalogId.startsWith("ext_bench") || catalogId.startsWith("ext_bike") || catalogId.startsWith("ext_menu") || catalogId.startsWith("ext_drink")) {
      const entry = frontageCatalogEntry(catalogId);
      const gridX = typeof raw.gridX === "number" && Number.isFinite(raw.gridX) ? raw.gridX : 0;
      const gridY = typeof raw.gridY === "number" && Number.isFinite(raw.gridY) ? raw.gridY : 0;
      const rotation = typeof raw.rotation === "number" && Number.isFinite(raw.rotation) ? raw.rotation : 0;
      if (entry !== null) {
        frontageModules.push({
          id: typeof raw.id === "string" ? raw.id : `ext_${catalogId}_${gridX}_${gridY}`,
          catalogId,
          gridX,
          gridY,
          rotation,
        });
      }
    }
  }

  return {
    facadeSelections,
    frontageModules: hasExplicitExterior ? frontageModules : fallback.frontageModules,
    hasExplicitExterior,
  };
}

export function townExteriorRenderSignature(state: TownExteriorRenderState): string {
  const f = TOWN_FACADE_SLOTS.map((slot) => `${slot.slotId}=${state.facadeSelections[slot.slotId] ?? ""}`).join(",");
  const m = state.frontageModules.map((item) => `${item.id}:${item.catalogId}@${item.gridX},${item.gridY},${item.rotation}`).join(";");
  return `${f}|${m}`;
}

/** Door rect helper (same convention as TASK-012B DoorPortal; kept local for presentation independence). */
export interface TownDoorLike {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly facing: "up" | "down" | "left" | "right";
  readonly artId?: string;
  readonly prompt?: string;
  readonly interactionRadius?: number;
  readonly targetRegionId?: string;
  readonly targetSpawnId?: string;
}

export const TOWN_DOOR_APPROACH_GAP_PX = 16;

export function doorVisualRect(door: Pick<TownDoorLike, "x" | "y" | "width" | "height" | "facing">): TownRect {
  return getDoorVisualRect(door as DoorRectSource);
}

export function doorClickRect(door: Pick<TownDoorLike, "x" | "y" | "width" | "height" | "facing">): TownRect {
  return getDoorClickRect(door as DoorRectSource);
}

export function pointInTownRect(rect: TownRect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
}

/** UI (bottom-left origin) → world for a world-root child at root.position under a centered Canvas. */
export function uiToWorld(uiX: number, uiY: number, rootX: number, rootY: number, viewportWidth: number, viewportHeight: number): TownPoint {
  return { x: uiX - viewportWidth / 2 - rootX, y: uiY - viewportHeight / 2 - rootY };
}

export function worldToUi(worldX: number, worldY: number, rootX: number, rootY: number, viewportWidth: number, viewportHeight: number): TownPoint {
  return { x: viewportWidth / 2 + rootX + worldX, y: viewportHeight / 2 + rootY + worldY };
}
