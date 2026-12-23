import { describe, expect, it } from "vitest";
import {
  ENVIRONMENT_SEASONS,
  ENVIRONMENT_WEATHER_KINDS,
  environmentDayPhase,
  environmentPatchBudget,
  environmentParticleUnit,
  environmentSeasonForDayIndex,
  resolveWorldEnvironment,
} from "../../../assets/scripts/presentation/environment/WorldEnvironment";

describe("TASK-010B 环境视觉纯解析（季节/昼夜/天气）", () => {
  it("季节映射与 28 日/季一致（含跨年循环）；四季节 tint/patch 各不相同且确定性", () => {
    expect(environmentSeasonForDayIndex(0)).toBe("spring");
    expect(environmentSeasonForDayIndex(27)).toBe("spring");
    expect(environmentSeasonForDayIndex(28)).toBe("summer");
    expect(environmentSeasonForDayIndex(56)).toBe("autumn");
    expect(environmentSeasonForDayIndex(84)).toBe("winter");
    expect(environmentSeasonForDayIndex(112)).toBe("spring");
    expect(environmentSeasonForDayIndex(-5)).toBe("spring");
    const states = ENVIRONMENT_SEASONS.map((season) => resolveWorldEnvironment({ seasonId: season, minuteOfDay: 600, weatherKind: "sunny" }));
    expect(new Set(states.map((s) => JSON.stringify(s.sceneTint))).size).toBe(4);
    expect(states.map((s) => s.patchKey)).toEqual([...ENVIRONMENT_SEASONS]);
    expect(states.map((s) => s.particles[0]?.kind)).toEqual(["petal", "pollen", "leaf", "snow"]);
    expect(resolveWorldEnvironment({ seasonId: "winter", minuteOfDay: 600 })).toEqual(resolveWorldEnvironment({ seasonId: "winter", minuteOfDay: 600 }));
  });
  it("昼夜相位边界：05:00 黎明/07:00 白天/17:00 黄昏/19:00 夜晚；tint overlay 各有区分", () => {
    const phase = (m: number) => environmentDayPhase(m);
    expect([0, 299, 300, 419, 420, 1019, 1020, 1139, 1140, 1439].map(phase)).toEqual([
      "night", "night", "dawn", "dawn", "day", "day", "dusk", "dusk", "night", "night",
    ]);
    expect(phase(1440 + 420)).toBe("day"); // normalize modulo
    const overlays = ["dawn", "day", "dusk", "night"].map((_, i) => resolveWorldEnvironment({ seasonId: "spring", minuteOfDay: [330, 600, 1050, 1200][i]!, weatherKind: "sunny" }).ambientOverlay);
    expect(overlays.map((o) => o.id)).toEqual(["dawn", "day", "dusk", "night"]);
    expect(overlays[0]?.color.a).toBeGreaterThan(0);
    expect(overlays[1]?.color.a).toBe(0);
    expect(overlays[3]?.color.a).toBeGreaterThan(overlays[2]!.color.a);
    expect(resolveWorldEnvironment({ seasonId: "spring", minuteOfDay: 1200, weatherKind: "sunny" }).isDim).toBe(true);
    expect(resolveWorldEnvironment({ seasonId: "spring", minuteOfDay: 600, weatherKind: "sunny" }).isDim).toBe(false);
  });
  it("六种天气各自叠加层/粒子正确；未知天气安全忽略；暴雨比小雨雨滴多；降雪叠加冬雪", () => {
    expect(ENVIRONMENT_WEATHER_KINDS).toEqual(["sunny", "cloudy", "light_rain", "heavy_rain", "high_heat", "snow"]);
    const byWeather = Object.fromEntries(ENVIRONMENT_WEATHER_KINDS.map((w) => [w, resolveWorldEnvironment({ seasonId: "winter", minuteOfDay: 600, weatherKind: w })]));
    expect(new Set(Object.values(byWeather).map((s) => s.weatherOverlay.id)).size).toBe(6);
    const light = byWeather.light_rain!.particles.find((p) => p.kind === "rain")!;
    const heavy = byWeather.heavy_rain!.particles.find((p) => p.kind === "rain")!;
    expect(heavy.count).toBeGreaterThan(light.count);
    expect(heavy.speed).toBeGreaterThan(light.speed);
    expect(heavy.count).toBeGreaterThan(0);
    // 冬天 + 降雪：季节雪 7 + 天气雪 20 = 27；春天降雪只有天气雪 20
    expect(byWeather.snow!.particles.find((p) => p.kind === "snow")!.count).toBe(27);
    expect(resolveWorldEnvironment({ seasonId: "spring", minuteOfDay: 600, weatherKind: "snow" }).particles.find((p) => p.kind === "snow")!.count).toBe(20);
    expect(byWeather.high_heat!.weatherOverlay.color.r).toBeGreaterThan(byWeather.high_heat!.weatherOverlay.color.b);
    expect(byWeather.sunny!.weatherOverlay.color.a).toBe(0);
    const unknown = resolveWorldEnvironment({ seasonId: "monsoon" as never, minuteOfDay: Number.NaN, weatherKind: "tornado" });
    expect(unknown.season).toBe("spring");
    expect(unknown.weather).toBeNull();
    expect(unknown.dayPhase).toBe("day");
    expect(unknown.weatherOverlay.color.a).toBe(0);
  });
  it("季节 patch 预算按区域：室内店稀疏、市场适中、老街最密，未知安全回退", () => {
    expect(environmentPatchBudget("scene_shop")).toBe(4);
    expect(environmentPatchBudget("scene_market")).toBe(6);
    expect(environmentPatchBudget("scene_old_street")).toBe(8);
    expect(environmentPatchBudget(undefined)).toBe(6);
    expect(environmentPatchBudget("unknown")).toBe(6);
  });
  it("表现层粒子摆放伪随机是纯确定性函数（非游戏 RNG），同输入一致且分布 [0,1)", () => {
    const a = Array.from({ length: 20 }, (_, i) => environmentParticleUnit(7, i));
    const b = Array.from({ length: 20 }, (_, i) => environmentParticleUnit(7, i));
    expect(a).toEqual(b);
    expect(a.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(new Set(a).size).toBeGreaterThan(10);
    expect(a).not.toEqual(Array.from({ length: 20 }, (_, i) => environmentParticleUnit(8, i)));
  });
});
