import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { environmentPatchBudget, ENVIRONMENT_SEASONS } from "../../../assets/scripts/presentation/environment/WorldEnvironment";

const ROOT = resolve(__dirname, "../../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

describe("TASK-010B 季节/昼夜/天气视觉接入（资产 + 接线 + 回退）", () => {
  it("11 张 pixel-v3 季节素材落盘为合法 RGBA PNG（4 patches 128×64 + 7 particles）", () => {
    const assets: Array<[string, number, number]> = [
      ["season_spring_patch", 128, 64], ["season_summer_patch", 128, 64], ["season_autumn_patch", 128, 64], ["season_winter_patch", 128, 64],
      ["particle_spring_petal", 12, 12], ["particle_summer_pollen", 16, 16], ["particle_summer_leaf", 16, 16],
      ["particle_autumn_leaf", 16, 16], ["particle_winter_snow", 16, 16], ["particle_rain_drop", 4, 12], ["particle_heat_shimmer", 16, 16],
    ];
    for (const [name, w, h] of assets) {
      const file = resolve(ROOT, "assets/resources/art/environment/seasons", `${name}.png`);
      expect(existsSync(file), name).toBe(true);
      expect(existsSync(`${file}.meta`), `${name}.meta`).toBe(true);
      const buf = readFileSync(file);
      expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect(buf.readUInt32BE(16)).toBe(w); expect(buf.readUInt32BE(20)).toBe(h);
      expect(buf[24]).toBe(8); expect(buf[25]).toBe(6); // RGBA8
      expect(statSync(file).size).toBeGreaterThan(100);
      const meta = JSON.parse(read(`assets/resources/art/environment/seasons/${name}.png.meta`));
      expect(meta.importer).toBe("image");
      expect(Object.keys(meta.subMetas).length).toBeGreaterThan(0);
      expect(meta.importer).not.toBe("*");
    }
  });

  it("GameBootstrap 从权威日历+天气读取并接入渲染；暂停/丢弃帧冻结漂移；销毁清理", () => {
    const src = read("assets/scripts/bootstrap/GameBootstrap.ts");
    expect(src).toContain('import { EnvironmentVisualView } from "../presentation/environment/EnvironmentVisualView"');
    expect(src).toContain('import { resolveWorldEnvironment } from "../presentation/environment/WorldEnvironment"');
    expect(src).toContain("runtime.session.getDate()");
    expect(src).toContain("runtime.getCurrentWeather().kind");
    expect(src).toContain("view.refresh(state, deltaSeconds, runtime.navigation.getCurrentRegion().id)");
    expect(src).toContain("this.refreshWorldEnvironment(0)");
    expect(src).toContain("this.refreshWorldEnvironment(deltaTime)");
    expect(src).toContain("this.environmentView?.destroy()");
    // Read-only environment binding must not add a second weather state or mutate weather in visual code.
    expect(src).not.toContain("environmentView.advance");
    const viewSrc = read("assets/scripts/presentation/environment/EnvironmentVisualView.ts");
    // TASK-009I：季节 patch 跟随 pixelStyle（coarse 走 art/coarse/...；detailed 回退原路径）。
    expect(viewSrc).toContain("const detailedPath = `art/environment/seasons/${name}`;");
    expect(viewSrc).toContain("resolveArtPathForStyle(detailedPath, this.pixelStyle)");
    expect(viewSrc).toContain("WorldEnvironmentOverlay");
    expect(viewSrc).toContain("SeasonDecorationLayer");
    expect(viewSrc).toContain("environmentPatchBudget");
    // Pure resolver reads seasonId/weather kind and never imports cc or writes storage.
    const pure = read("assets/scripts/presentation/environment/WorldEnvironment.ts");
    expect(pure).not.toMatch(/from "cc"/);
    expect(pure).not.toContain("localStorage");
    expect(pure).not.toContain("Math.random");
    for (const season of ENVIRONMENT_SEASONS) expect(pure).toContain(`${season}:`);
    expect(environmentPatchBudget("scene_shop")).toBeLessThan(environmentPatchBudget("scene_old_street"));
  });

  it("缺失季节素材时渲染器有 Graphics 回退且不会阻断玩法（no throw path）", () => {
    const src = read("assets/scripts/presentation/environment/EnvironmentVisualView.ts");
    expect(src).toContain("drawPatchFallbackOrSprites");
    expect(src).toContain("patchGraphics");
    expect(src).toContain("PATCH_LOAD_ATTEMPTS");
    expect(src).toContain("if (frame === null) return;"); // missing patch frame → fallback, no exception
    // Renderer is presentation-only: no save/runtime mutation APIs.
    expect(src).not.toContain("navigation.movePlayer");
    expect(src).not.toContain("session.advance");
    expect(src).not.toContain("saveSlotStore");
    expect(src).not.toContain("Math.random");
  });
});
