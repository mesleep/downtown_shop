import { describe, expect, it } from "vitest";
import {
  COARSE_ART_PREFIX,
  COARSE_PIXEL_BLOCK_PX,
  DEFAULT_PIXEL_ART_STYLE,
  PIXEL_ART_STYLES,
  isPixelArtStyle,
  resolveArtPathForStyle,
  resolvePixelArtStyle,
  resolveSeasonPatchPath,
  toCoarseArtPath,
} from "../../../assets/scripts/presentation/art/PixelStyleRegistry";

describe("TASK-009I 粗像素风格注册表（coarse 默认、detailed 可回退）", () => {
  it("默认 coarse；查询串 ?pixelStyle=detailed 可回退；缺省/非法值回退默认", () => {
    expect(DEFAULT_PIXEL_ART_STYLE).toBe("coarse");
    expect(PIXEL_ART_STYLES).toEqual(["detailed", "coarse"]);
    expect(COARSE_PIXEL_BLOCK_PX).toBe(2);
    expect(resolvePixelArtStyle("")).toBe("coarse");
    expect(resolvePixelArtStyle(null)).toBe("coarse");
    expect(resolvePixelArtStyle("?pixelStyle=coarse")).toBe("coarse");
    expect(resolvePixelArtStyle("?pixelStyle=detailed")).toBe("detailed");
    expect(resolvePixelArtStyle("?foo=1&pixelStyle=detailed&bar=2")).toBe("detailed");
    expect(resolvePixelArtStyle("?pixelStyle=DETAILED")).toBe("detailed");
    expect(resolvePixelArtStyle("?pixelStyle=coarse%20")).toBe("coarse");
    expect(resolvePixelArtStyle("?pixelStyle=ultra")).toBe("coarse");
    expect(resolvePixelArtStyle("?other=detailed")).toBe("coarse");
    expect(resolvePixelArtStyle("?pixelStyle=")).toBe("coarse");
    expect(isPixelArtStyle("coarse")).toBe(true);
    expect(isPixelArtStyle("detailed")).toBe(true);
    expect(isPixelArtStyle("fine")).toBe(false);
  });

  it("路径映射：世界美术 art/... → art/coarse/...；UI/图标/portrait 不调用粗化映射", () => {
    expect(COARSE_ART_PREFIX).toBe("art/coarse/");
    expect(toCoarseArtPath("art/characters/player/sheet")).toBe("art/coarse/characters/player/sheet");
    expect(toCoarseArtPath("art/environment/scene_shop")).toBe("art/coarse/environment/scene_shop");
    expect(toCoarseArtPath("art/shop/products")).toBe("art/coarse/shop/products");
    expect(toCoarseArtPath("art/environment/seasons/season_spring_patch")).toBe("art/coarse/environment/seasons/season_spring_patch");
    expect(toCoarseArtPath("other/path")).toBe("other/path");
    expect(resolveArtPathForStyle("art/characters/player/sheet", "detailed")).toBe("art/characters/player/sheet");
    expect(resolveArtPathForStyle("art/characters/player/sheet", "coarse")).toBe("art/coarse/characters/player/sheet");
    expect(resolveSeasonPatchPath("spring", "detailed")).toBe("art/environment/seasons/season_spring_patch");
    expect(resolveSeasonPatchPath("winter", "coarse")).toBe("art/coarse/environment/seasons/season_winter_patch");
  });
});
