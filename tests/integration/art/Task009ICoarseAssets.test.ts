import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { alphaAt, decodeRgbaPng } from "./pngTestUtils";

const ROOT = resolve(__dirname, "../../..");
const read = (relativePath: string) => readFileSync(resolve(ROOT, relativePath), "utf8");
const code = (relativePath: string) => read(relativePath).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
const STAGING = "art-source/pixel-v2/coarse";
const RUNTIME = "art/coarse";

const PAIRS: Array<{ detailed: string; coarse: string }> = [
  ...["player", "employee", "customer_student", "customer_resident", "customer_office_worker", "customer_frugal_resident"].map((key) => ({
    detailed: `art/characters/${key}/sheet.png`, coarse: `${RUNTIME}/characters/${key}/sheet.png`,
  })),
  { detailed: "art/shop/products.png", coarse: `${RUNTIME}/shop/products.png` },
  ...["spring", "summer", "autumn", "winter"].map((key) => ({
    detailed: `art/environment/seasons/season_${key}_patch.png`, coarse: `${RUNTIME}/environment/seasons/season_${key}_patch.png`,
  })),
  // TASK-012A：老街由 2048×1024 直线街扩建为 2048×1536 真正街区底图；旧 detailed/coarse 老街保留为历史版本，
  // 不再参与 009I 同尺寸 2px 配对（新街区粗像素底图与外部装饰由 TASK-012 美术测试单独验收）。
  ...["shop", "market"].map((key) => ({
    detailed: `art/environment/scene_${key}.png`, coarse: `${RUNTIME}/environment/scene_${key}.png`,
  })),
];

describe("TASK-009I 2px 粗像素变体（13 张世界美术，画布/布局不变、原素材保留；老街已由 TASK-012 重建）", () => {
  it("coarse 与 detailed 配对 13/13：尺寸相同、RGBA、每个 2×2 块颜色一致、与细像素原图不同", () => {
    expect(PAIRS).toHaveLength(13);
    for (const { detailed, coarse } of PAIRS) {
      const srcFile = resolve(ROOT, "assets/resources", detailed);
      const dstFile = resolve(ROOT, "assets/resources", coarse);
      expect(existsSync(srcFile), detailed).toBe(true);
      expect(existsSync(dstFile), coarse).toBe(true);
      expect(existsSync(`${dstFile}.meta`), `${coarse}.meta 已由 Creator 导入`).toBe(true);
      const meta = JSON.parse(read(`assets/resources/${coarse}.meta`));
      expect(meta.importer).not.toBe("*");
      const src = decodeRgbaPng(srcFile);
      const dst = decodeRgbaPng(dstFile);
      expect(dst.width, coarse).toBe(src.width);
      expect(dst.height, coarse).toBe(src.height);
      expect(dst.width % 2, coarse).toBe(0);
      expect(dst.height % 2, coarse).toBe(0);
      let sameAsSource = true;
      const at = (image: typeof dst, px: number, py: number) => image.rows[py]!.subarray(px * 4, px * 4 + 4).toString("hex");
      for (let y = 0; y < dst.height; y += 2) {
        for (let x = 0; x < dst.width; x += 2) {
          const base = at(dst, x, y);
          if (base !== at(dst, x + 1, y) || base !== at(dst, x, y + 1) || base !== at(dst, x + 1, y + 1)) {
            throw new Error(`${coarse} 的 2×2 块 (${x},${y}) 不一致`);
          }
          if (base !== at(src, x, y) || base !== at(src, x + 1, y) || base !== at(src, x, y + 1) || base !== at(src, x + 1, y + 1)) {
            sameAsSource = false;
          }
        }
      }
      expect(sameAsSource, `${coarse} 应与细像素原图不同（确实粗化）`).toBe(false);
      // 透明/半透明信息保留（非全黑全不透明图）。
      let semi = 0; let opaque = 0;
      for (let y = 0; y < dst.height; y += 2) {
        for (let x = 0; x < dst.width; x += 2) {
          const a = alphaAt(dst, x, y);
          if (a > 0 && a < 255) semi += 1;
          if (a > 0) opaque += 1;
        }
      }
      expect(opaque, `${coarse} 可见块`).toBeGreaterThan(20);
      if (coarse.includes("characters/") || coarse.includes("shop/products") || coarse.includes("seasons/")) {
        expect(semi, `${coarse} 保留半透明粗边`).toBeGreaterThan(0);
      }
    }
  });

  it("staging（art-source/pixel-v2/coarse）14 张与 runtime 副本哈希一致；manifest/QA/生成脚本齐备", () => {
    for (const file of ["build_coarse_art.py", "manifest.json", "qa-report.json", "README.md"]) {
      expect(existsSync(resolve(ROOT, STAGING, file)), file).toBe(true);
    }
    const manifest = JSON.parse(read(`${STAGING}/manifest.json`));
    const assets = Array.isArray(manifest.assets) ? manifest.assets : Object.values(manifest.assets ?? {});
    expect(assets.length).toBe(14);
    const qa = JSON.parse(read(`${STAGING}/qa-report.json`));
    expect(qa.failed ?? 0).toBe(0);
    // staged 与 runtime 副本逐字节一致（按 manifest variant.path）。
    let checked = 0;
    for (const asset of assets as Array<{ variant?: { path?: string; sha256?: string } }>) {
      const rel = asset.variant?.path ?? "";
      if (!rel.startsWith("art-source/pixel-v2/coarse/")) continue;
      const normalized = rel.slice("art-source/pixel-v2/coarse/".length);
      // 老街粗像素原图历史保留在 pixel-v2 staging；运行时已由 TASK-012 街区底图替换。
      if (normalized === "environment/scene_old_street.png") continue;
      const stagingFile = resolve(ROOT, STAGING, normalized);
      const runtimeFile = resolve(ROOT, "assets/resources", RUNTIME, normalized);
      expect(existsSync(stagingFile), normalized).toBe(true);
      expect(existsSync(runtimeFile), normalized).toBe(true);
      expect(readFileSync(stagingFile).equals(readFileSync(runtimeFile)), normalized).toBe(true);
      checked += 1;
    }
    expect(checked).toBe(13);
  });

  it("PixelArtLibrary/GameBootstrap/EnvironmentVisualView：默认 coarse、?pixelStyle=detailed 回退、世界美术随风格、UI/状态图标不粗化", () => {
    const lib = code("assets/scripts/presentation/art/PixelArtLibrary.ts");
    expect(lib).toContain("public static async ensureLoaded(style: PixelArtStyle = DEFAULT_PIXEL_ART_STYLE)");
    expect(lib).toContain("private constructor(public readonly style: PixelArtStyle)");
    expect(lib).toContain("resolveArtPathForStyle(detailedPath, this.style)");
    expect(lib).toContain("this.get(this.worldPath(path))");
    expect(lib).toContain("const productPath = this.worldPath(PRODUCT_ICON_ATLAS.path);");
    expect(lib).toContain("product|${this.style}|");
    // 状态图标/UI 图标仍走原始详细路径（不粗化 24×24 图标）。
    expect(lib).toContain('PIXEL_ART_CUSTOMER_STATUS_SHEET_PATH = "art/ui/customer_status_icons"');
    expect(lib).toContain('return this.get(`art/ui/${name}`)');
    expect(lib).toContain('return this.get(`art/icons/${name}`)');
    const bootstrap = code("assets/scripts/bootstrap/GameBootstrap.ts");
    expect(bootstrap).toContain('import { resolvePixelArtStyle } from "../presentation/art/PixelStyleRegistry"');
    expect(bootstrap).toContain("PixelArtLibrary.ensureLoaded(resolvePixelArtStyle(pixelStyleSearch))");
    expect(bootstrap).toContain("window.location.search");
    const env = code("assets/scripts/presentation/environment/EnvironmentVisualView.ts");
    expect(env).toContain("this.pixelStyle = PixelArtLibrary.getCurrent()?.style ?? DEFAULT_PIXEL_ART_STYLE;");
    expect(env).toContain("resolveArtPathForStyle(detailedPath, this.pixelStyle)");
  });

  it("详细素材存在：主角 015F 原型 384×648 / 其余角色 384×360 / 商品 128×64 / 场景原尺寸 / patch 128×64；importer 非 *", () => {
    const src = decodeRgbaPng(resolve(ROOT, "assets/resources/art/characters/player/sheet.png"));
    expect([src.width, src.height]).toEqual([384, 648]);
    for (const key of ["employee", "customer_student", "customer_resident", "customer_office_worker", "customer_frugal_resident"]) {
      const other = decodeRgbaPng(resolve(ROOT, "assets/resources/art/characters", key, "sheet.png"));
      expect([other.width, other.height], key).toEqual([384, 360]);
    }
    const prod = decodeRgbaPng(resolve(ROOT, "assets/resources/art/shop/products.png"));
    expect([prod.width, prod.height]).toEqual([128, 64]);
    for (const scene of ["shop", "market", "old_street"]) {
      const metaFile = `assets/resources/art/environment/scene_${scene}.png.meta`;
      expect(JSON.parse(read(metaFile)).importer).not.toBe("*");
    }
    expect(decodeRgbaPng(resolve(ROOT, "assets/resources/art/environment/seasons/season_spring_patch.png")).width).toBe(128);
  });
});
