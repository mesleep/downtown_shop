import { Rect, Size, SpriteFrame, Vec2, resources } from "cc";
import { PRODUCT_ICON_ATLAS, getProductIconCell } from "./ProductIconRegistry";

/**
 * TASK-009A/D 像素美术资源注册表（只读表现层资源）。
 *
 * - 原图/图集位于 assets/resources/art/，由 Creator 导入；纯运行时表现层读取，
 *   不进入玩法状态或存档（事件只通过 visuals.icon/background 资源 ID 关联）。
 * - 全部 SpriteFrame 统一设置 Nearest 采样；加载失败时调用方回退到旧 Graphics 灰盒，
 *   游戏逻辑/存档不因美术缺失而失败。
 * - 角色图集（TASK-009E 起）：8 方向 × 5 行（idle + 4 行走帧），48×72/格，384×360；
 *   方向列 [down, down_left, left, up_left, up, up_right, right, down_right]；旧 2 行图集仍可读取兼容。
 */
export const PIXEL_ART_ENVIRONMENT_PATHS: Readonly<Record<string, string>> = {
  scene_shop: "art/environment/scene_shop",
  scene_market: "art/environment/scene_market",
  scene_old_street: "art/environment/scene_old_street",
};

export const PIXEL_ART_CHARACTER_PATHS: Readonly<Record<string, string>> = {
  player: "art/characters/player/sheet",
  employee: "art/characters/employee/sheet",
  customer_student: "art/characters/customer_student/sheet",
  customer_resident: "art/characters/customer_resident/sheet",
  customer_office_worker: "art/characters/customer_office_worker/sheet",
  customer_frugal_resident: "art/characters/customer_frugal_resident/sheet",
};

export const PIXEL_ART_UI_NAMES = [
  "panel_bg", "button_normal", "button_primary", "button_warn", "button_disabled", "hud_bg", "title_bg",
] as const;

export const PIXEL_ART_ICON_NAMES = [
  "icon_clock", "icon_money", "icon_stock", "icon_shelf_restock", "icon_price_tag", "icon_cart",
  "icon_cashier", "icon_employee", "icon_consult", "icon_bill", "icon_event_heat", "icon_event_rain", "icon_event_sports",
] as const;

const ALL_SPRITE_FRAMES: readonly string[] = [
  ...Object.values(PIXEL_ART_ENVIRONMENT_PATHS),
  ...Object.values(PIXEL_ART_CHARACTER_PATHS),
  ...PIXEL_ART_UI_NAMES.map((name) => `art/ui/${name}`),
  ...PIXEL_ART_ICON_NAMES.map((name) => `art/icons/${name}`),
  "art/characters/portraits/player",
  "art/characters/portraits/employee",
  "art/shop/products",
];

export const PIXEL_ART_CELL_WIDTH = 48;
export const PIXEL_ART_CELL_HEIGHT = 72;
export const PIXEL_ART_DIRECTIONS = [
  "down", "down_left", "left", "up_left", "up", "up_right", "right", "down_right",
] as const;
export type PixelArtDirection = (typeof PIXEL_ART_DIRECTIONS)[number];

export interface CharacterSheetLayout {
  readonly columns: number;
  readonly rows: number;
  readonly cellWidth: number;
  readonly cellHeight: number;
}

type FilterableTexture = {
  setFilters?: (minFilter: number, magFilter: number) => void;
  setMipFilter?: (filter: number) => void;
  setWrapMode?: (wrapS: number, wrapT: number) => void;
};

function applyNearestFilter(frame: SpriteFrame): void {
  try {
    const texture = frame.texture as unknown as FilterableTexture;
    texture.setWrapMode?.(33071, 33071);
    texture.setMipFilter?.(0);
    texture.setFilters?.(1, 1); // NONE=0, NEAREST=1, LINEAR=2
    frame.packable = false;
  } catch {
    // 某些平台/导入设置下只读；不影响加载，仍可用 .meta 的 Nearest 设置。
  }
}

const LOAD_ATTEMPTS = 12;
const LOAD_RETRY_MS = 120;

/**
 * preview/H5 冷启动时第一次 resources.load 可能恰逢 resources bundle 尚未就绪，回调会立即
 * 报 “Bundle resources doesn't contain ...”；稍后重试同一路径即可成功。因此做有限重试，
 * 仅在所有重试都失败后返回 null/回退，不阻塞或伪造资源。
 */
function loadSpriteFrame(path: string, attempt = 0): Promise<SpriteFrame | null> {
  return new Promise((resolve) => {
    resources.load(`${path}/spriteFrame`, SpriteFrame, (error: Error | null, asset: SpriteFrame | null) => {
      // Cocos 3.8 preview 成功回调的 error 可能是 undefined（不是 null）；按真值判断，否则会误判成功为失败。
      if (error !== null && error !== undefined || asset === null || asset === undefined) {
        if (attempt + 1 < LOAD_ATTEMPTS) {
          setTimeout(() => { void loadSpriteFrame(path, attempt + 1).then(resolve); }, LOAD_RETRY_MS);
          return;
        }
        console.warn(`[PixelArt] 资源加载失败或未导入：${path}`, error);
        resolve(null);
        return;
      }
      resolve(asset);
    });
  });
}

export class PixelArtLibrary {
  private static current: PixelArtLibrary | null = null;
  private static loading: Promise<PixelArtLibrary> | null = null;
  private readonly frames = new Map<string, SpriteFrame>();
  private readonly cells = new Map<string, SpriteFrame | null>();
  private loadedCount = 0;

  private constructor() {}

  public static getCurrent(): PixelArtLibrary | null {
    return PixelArtLibrary.current;
  }

  /** 幂等加载；供 GameBootstrap 在初始化表现层前 await。 */
  public static async ensureLoaded(): Promise<PixelArtLibrary> {
    if (PixelArtLibrary.current !== null) return PixelArtLibrary.current;
    if (PixelArtLibrary.loading !== null) return PixelArtLibrary.loading;
    const loading = (async (): Promise<PixelArtLibrary> => {
      const library = new PixelArtLibrary();
      const loaded = await Promise.all(ALL_SPRITE_FRAMES.map((path) => loadSpriteFrame(path)));
      ALL_SPRITE_FRAMES.forEach((path, index) => {
        const frame = loaded[index] ?? null;
        if (frame === null) return;
        applyNearestFilter(frame);
        library.frames.set(path, frame);
        library.loadedCount += 1;
      });
      PixelArtLibrary.current = library;
      return library;
    })();
    PixelArtLibrary.loading = loading;
    try {
      return await loading;
    } finally {
      PixelArtLibrary.loading = null;
    }
  }

  public get loadedFrameCount(): number {
    return this.loadedCount;
  }

  public get(path: string): SpriteFrame | null {
    return this.frames.get(path) ?? null;
  }

  public getScene(regionId: string): SpriteFrame | null {
    const path = PIXEL_ART_ENVIRONMENT_PATHS[regionId];
    return path === undefined ? null : this.get(path);
  }

  public getUi(name: (typeof PIXEL_ART_UI_NAMES)[number] | string): SpriteFrame | null {
    return this.get(`art/ui/${name}`);
  }

  public getIcon(name: string): SpriteFrame | null {
    return this.get(`art/icons/${name}`);
  }

  public getCharacterSheet(characterKey: string): SpriteFrame | null {
    const path = PIXEL_ART_CHARACTER_PATHS[characterKey];
    return path === undefined ? null : this.get(path);
  }

  /** 读取实际导入图集尺寸推导行列（用于 5 行动画图集/旧 2 行兼容，不写死帧数）。 */
  public getCharacterSheetLayout(characterKey: string): CharacterSheetLayout | null {
    const path = PIXEL_ART_CHARACTER_PATHS[characterKey];
    if (path === undefined) return null;
    const base = this.frames.get(path);
    if (base === undefined) return null;
    const width = base.originalSize?.width || base.rect.width;
    const height = base.originalSize?.height || base.rect.height;
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
    return {
      columns: Math.max(1, Math.round(width / PIXEL_ART_CELL_WIDTH)),
      rows: Math.max(1, Math.round(height / PIXEL_ART_CELL_HEIGHT)),
      cellWidth: PIXEL_ART_CELL_WIDTH,
      cellHeight: PIXEL_ART_CELL_HEIGHT,
    };
  }

  /**
   * 按 8 方向列/行切割角色图集（新图集 row0 idle，row1..4 walk）；结果按 (path,col,row,cellW,cellH) 缓存。
   * rect 原点按 Cocos 纹理标准（左上）；若后续截图发现行序相反，仅此处需要调换 row。
   */
  public getCharacterCell(
    characterKey: string,
    directionColumn: number,
    row: number,
    cellWidth = PIXEL_ART_CELL_WIDTH,
    cellHeight = PIXEL_ART_CELL_HEIGHT,
  ): SpriteFrame | null {
    const path = PIXEL_ART_CHARACTER_PATHS[characterKey];
    if (path === undefined) return null;
    const column = ((directionColumn % 8) + 8) % 8;
    const layout = this.getCharacterSheetLayout(characterKey);
    const rows = layout === null ? 1 : Math.max(1, Math.floor(layout.rows));
    const rowIndex = Math.min(rows - 1, Math.max(0, Math.floor(Number.isFinite(row) ? row : 0)));
    const key = `${path}|${column}|${rowIndex}|${cellWidth}|${cellHeight}`;
    if (this.cells.has(key)) return this.cells.get(key) ?? null;
    const base = this.frames.get(path);
    if (base === undefined) {
      this.cells.set(key, null);
      return null;
    }
    try {
      const cell = this.sliceCell(base, column * cellWidth, rowIndex * cellHeight, cellWidth, cellHeight);
      this.cells.set(key, cell);
      return cell;
    } catch (error: unknown) {
      console.warn(`[PixelArt] 切割角色帧失败：${key}`, error);
      this.cells.set(key, null);
      return null;
    }
  }

  /**
   * TASK-009F：按商品登记表把 products.png（4×2，32×32/格）切成商品图标。
   * 与角色帧相同：直接引用整张原图 texture + 精确 32×32 rect（不依赖自动 trim 的 rect），
   * 强制 Nearest，按格缓存；图集未加载/未知 itemId 时返回 null，由 UI 回退纯文字。
   */
  public getProductIcon(itemId: string): SpriteFrame | null {
    const productCell = getProductIconCell(itemId);
    if (productCell === null) return null;
    const base = this.frames.get(PRODUCT_ICON_ATLAS.path);
    if (base === undefined) return null;
    const key = `product|${productCell.x}|${productCell.y}|${productCell.width}|${productCell.height}`;
    if (this.cells.has(key)) return this.cells.get(key) ?? null;
    const sourceWidth = base.originalSize?.width ?? 0;
    const sourceHeight = base.originalSize?.height ?? 0;
    if (
      sourceWidth > 0 &&
      sourceHeight > 0 &&
      (sourceWidth < PRODUCT_ICON_ATLAS.width || sourceHeight < PRODUCT_ICON_ATLAS.height)
    ) {
      console.warn(
        `[PixelArt] 商品图集尺寸不符：期望至少 ${PRODUCT_ICON_ATLAS.width}×${PRODUCT_ICON_ATLAS.height}，实际 ${sourceWidth}×${sourceHeight}`,
      );
      this.cells.set(key, null);
      return null;
    }
    try {
      const cell = this.sliceCell(base, productCell.x, productCell.y, productCell.width, productCell.height);
      this.cells.set(key, cell);
      return cell;
    } catch (error: unknown) {
      console.warn(`[PixelArt] 切割商品图标失败：${itemId}`, error);
      this.cells.set(key, null);
      return null;
    }
  }

  /** 从整张图集原图精确切出一个矩形帧；统一最近邻过滤、无自动 trim 偏移。 */
  private sliceCell(base: SpriteFrame, x: number, y: number, width: number, height: number): SpriteFrame {
    const cell = new SpriteFrame();
    cell.texture = base.texture;
    cell.rect = new Rect(x, y, width, height);
    cell.originalSize = new Size(width, height);
    cell.offset = new Vec2(0, 0);
    cell.packable = false;
    applyNearestFilter(cell);
    return cell;
  }
}
