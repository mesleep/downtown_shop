/** TASK-035C: independent, versioned store environment values. All immutable data, no engine/clock. */
export const STORE_ENVIRONMENT_SCHEMA_VERSION = 1 as const;
export const WALLPAPERS = {
  original: { name: "原墙面", comfort: 0 },
  warm: { name: "暖米色墙纸", comfort: 2 },
  fresh: { name: "清新绿墙纸", comfort: 2 },
} as const;
export const FLOOR_MATERIALS = {
  original: { name: "原地砖", comfort: 0 },
  wood: { name: "浅木纹", comfort: 2 },
  stone: { name: "灰白石砖", comfort: 2 },
} as const;
export const SHELF_REWARDS = {
  sign: { name: "陈列招牌", unlockLevel: 2, bonusBps: 400 },
  light: { name: "陈列灯", unlockLevel: 3, bonusBps: 600 },
} as const;
export const WALL_DECORATIONS = {
  frame: { name: "墙面挂画", bonusBps: 300, radiusCells: 3 },
  lantern: { name: "墙面暖灯", bonusBps: 400, radiusCells: 2 },
} as const;
export const SPEAKER_TIERS = {
  basic: { name: "基础音响", radiusCells: 2, comfort: 1 },
  quality: { name: "优质音响", radiusCells: 3, comfort: 2 },
  premium: { name: "高级音响", radiusCells: 4, comfort: 3 },
} as const;
export const STORE_TRACKS = {
  town_shop: { name: "小镇商店主题", genre: "原创游戏主题", resourcePath: "audio/bgm/bgm_town_shop_v1", isAvailable: true },
  soft_jazz: { name: "轻爵士", genre: "爵士", resourcePath: null, isAvailable: false },
  light_instrumental: { name: "轻音乐", genre: "器乐", resourcePath: null, isAvailable: false },
  fresh_pop: { name: "清新流行", genre: "流行", resourcePath: null, isAvailable: false },
  quiet_ambient: { name: "安静氛围", genre: "氛围", resourcePath: null, isAvailable: false },
} as const;
export type WallpaperId = keyof typeof WALLPAPERS;
export type FloorMaterialId = keyof typeof FLOOR_MATERIALS;
export type ShelfRewardKind = keyof typeof SHELF_REWARDS;
export type WallDecorationKind = keyof typeof WALL_DECORATIONS;
export type SpeakerQuality = keyof typeof SPEAKER_TIERS;
export type StoreTrackId = keyof typeof STORE_TRACKS;
export interface WallPosition { readonly wallId: string; readonly slot: number }
export interface ShelfAttachment { readonly hostId: string; readonly kind: ShelfRewardKind }
export interface WallDecoration extends WallPosition { readonly kind: WallDecorationKind }
export interface StoreSpeaker extends WallPosition {
  readonly quality: SpeakerQuality;
  readonly trackId: StoreTrackId;
  readonly volume: number;
  readonly enabled: boolean;
}
export interface StoreEnvironmentSnapshot {
  readonly schemaVersion: typeof STORE_ENVIRONMENT_SCHEMA_VERSION;
  readonly wallpaperId: WallpaperId;
  readonly floorMaterialId: FloorMaterialId;
  readonly shelfAttachments: readonly ShelfAttachment[];
  readonly wallDecorations: readonly WallDecoration[];
  readonly speaker: StoreSpeaker | null;
}
export type StoreEnvironmentCommand =
  | { readonly kind: "wallpaper"; readonly id: WallpaperId }
  | { readonly kind: "floor"; readonly id: FloorMaterialId }
  | { readonly kind: "mountShelf"; readonly hostId: string; readonly reward: ShelfRewardKind }
  | { readonly kind: "unmountShelf"; readonly hostId: string; readonly reward: ShelfRewardKind }
  | { readonly kind: "mountWall"; readonly position: WallPosition; readonly decoration: WallDecorationKind }
  | { readonly kind: "unmountWall"; readonly position: WallPosition }
  | { readonly kind: "configureSpeaker"; readonly speaker: StoreSpeaker | null };
export const STORE_ENVIRONMENT_ATTRACTION_CAP_BPS = 3000;
export const MAX_STORE_COMFORT = 7;
export const EMPTY_STORE_ENVIRONMENT: StoreEnvironmentSnapshot = Object.freeze({
  schemaVersion: STORE_ENVIRONMENT_SCHEMA_VERSION,
  wallpaperId: "original",
  floorMaterialId: "original",
  shelfAttachments: Object.freeze([]),
  wallDecorations: Object.freeze([]),
  speaker: null,
});
export function applyStoreExperienceScore(baseScore: number, observedComfort: number, completed: boolean): number {
  if (!Number.isFinite(baseScore)) throw new Error("STORE_ENVIRONMENT_INVALID_SCORE");
  const extra = completed && Number.isFinite(observedComfort)
    ? Math.max(0, Math.min(MAX_STORE_COMFORT, Math.trunc(observedComfort))) : 0;
  return Math.max(0, Math.min(100, Math.trunc(baseScore) + extra));
}
