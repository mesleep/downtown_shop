/**
 * TASK-009I 粗像素表现风格注册表（纯 TS，不 import cc / DOM / Node API）。
 *
 * 用户：“美术的像素太精细了，像素点大一点”。采用可回退的 2px 粗像素变体：
 *  - detailed：原素材（art/...；画面契约/测试的原始参考，不改动、不覆盖）；
 *  - coarse：独立目录 art/coarse/...（同画布/同格/同锚点，先缩半再 Nearest 放回，每逻辑像素 2×2）。
 * 默认 coarse（用户要求立即看到更粗像素）；H5 可用 `?pixelStyle=detailed` 对照/回退。
 * 仅世界美术（角色/场景/商品图标/季节 patch）跟随风格；HUD/中文文字/按钮/天气粒子保持原分辨率。
 */
export const PIXEL_ART_STYLES = ["detailed", "coarse"] as const;
export type PixelArtStyle = (typeof PIXEL_ART_STYLES)[number];
export const DEFAULT_PIXEL_ART_STYLE: PixelArtStyle = "coarse";
export const COARSE_PIXEL_BLOCK_PX = 2;
export const COARSE_ART_PREFIX = "art/coarse/";

export function isPixelArtStyle(value: string): value is PixelArtStyle {
  return value === "detailed" || value === "coarse";
}

/** 从查询串选择风格；缺省/非法值回退默认 coarse（可逆，不需重建存档）。 */
export function resolvePixelArtStyle(search: string | null | undefined): PixelArtStyle {
  const raw = search ?? "";
  const match = /(?:^|[?&])pixelStyle=([^&#]*)/i.exec(raw);
  if (match === null) return DEFAULT_PIXEL_ART_STYLE;
  let value = match[1] ?? "";
  try { value = decodeURIComponent(value); } catch { /* keep raw */ }
  const normalized = value.trim().toLowerCase();
  return isPixelArtStyle(normalized) ? normalized : DEFAULT_PIXEL_ART_STYLE;
}

/** 将世界美术详细路径映射到独立 coarse 目录（仅 art/ 前缀；UI/icons/portraits 不调用此函数）。 */
export function toCoarseArtPath(detailedPath: string): string {
  if (!detailedPath.startsWith("art/")) return detailedPath;
  return `${COARSE_ART_PREFIX}${detailedPath.slice("art/".length)}`;
}

export function resolveArtPathForStyle(detailedPath: string, style: PixelArtStyle): string {
  return style === "coarse" ? toCoarseArtPath(detailedPath) : detailedPath;
}

/** 季节地面 patch 的 resources 路径（不含 /spriteFrame）；coarse 走独立目录。 */
export function resolveSeasonPatchPath(seasonKey: "spring" | "summer" | "autumn" | "winter", style: PixelArtStyle): string {
  return resolveArtPathForStyle(`art/environment/seasons/season_${seasonKey}_patch`, style);
}
