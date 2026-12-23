import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_WEATHER_RULES } from "../../../assets/scripts/application/weather/DefaultWeatherRules";

const ROOT = resolve(__dirname, "../../..");
const ASSETS = join(ROOT, "assets");
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function readJson(path: string): Record<string, any> {
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, any>;
}

function walk(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else files.push(full);
  }
  return files;
}

const WEATHER_DIRS = [
  "assets/scripts/domain/weather",
  "assets/scripts/application/weather",
  "assets/scripts/infrastructure/weather",
  "assets/resources/weather",
] as const;

describe("TASK-010A 天气资源与 .meta 健康性", () => {
  it("每个新增天气 TS/JSON 资源都有对应 .meta，四个新目录也有 directory .meta", () => {
    for (const relativeDir of WEATHER_DIRS) {
      const directory = join(ROOT, relativeDir);
      expect(existsSync(directory), relativeDir).toBe(true);
      expect(existsSync(`${directory}.meta`), `${relativeDir}.meta`).toBe(true);
      const names = readdirSync(directory).filter((name) => !name.endsWith(".meta"));
      expect(names.length).toBeGreaterThan(0);
      for (const name of names) {
        expect(existsSync(join(directory, `${name}.meta`)), `${relativeDir}/${name}.meta`).toBe(true);
      }
    }
    // 明确列出新增 TS 文件清单（15 个 = 010A 12 个 + 010C 3 个），避免漏 meta 或误删。
    const tsFiles = [
      ...readdirSync(join(ROOT, "assets/scripts/domain/weather")).filter((name) => name.endsWith(".ts")),
      ...readdirSync(join(ROOT, "assets/scripts/application/weather")).filter((name) => name.endsWith(".ts")),
      ...readdirSync(join(ROOT, "assets/scripts/infrastructure/weather")).filter((name) => name.endsWith(".ts")),
    ];
    expect(tsFiles.sort()).toEqual([
      "CocosWeatherRulesSource.ts",
      "DefaultWeatherBusinessRules.ts",
      "DefaultWeatherRules.ts",
      "WeatherBootstrap.ts",
      "WeatherBusinessRules.ts",
      "WeatherInfluence.ts",
      "WeatherInfluenceAdapter.ts",
      "WeatherRandom.ts",
      "WeatherRulesValidator.ts",
      "WeatherRuntime.ts",
      "WeatherSeason.ts",
      "WeatherSeasonCustomerDemandPolicy.ts",
      "WeatherSnapshotValidator.ts",
      "WeatherTimeline.ts",
      "WeatherTypes.ts",
    ]);
  });

  it("new metas 与现有同 importer 健康模板同键集；importer/ver 正确；uuid 为 v4 且全 assets 唯一", () => {
    const templates = {
      json: readJson(join(ROOT, "assets/resources/events/world_events.json.meta")),
      directory: readJson(join(ROOT, "assets/resources/events.meta")),
      typescript: readJson(join(ROOT, "assets/scripts/domain/events/WorldEventTypes.ts.meta")),
    };
    expect(templates.json.importer).toBe("json");
    expect(templates.directory.importer).toBe("directory");
    expect(templates.typescript.importer).toBe("typescript");

    const allMetaUuids = new Map<string, string>();
    for (const file of walk(ASSETS).filter((path) => path.endsWith(".meta"))) {
      const meta = readJson(file);
      if (typeof meta.uuid === "string") {
        expect(allMetaUuids.has(meta.uuid), `duplicate uuid ${meta.uuid} in ${relative(ROOT, file)} and ${allMetaUuids.get(meta.uuid)}`).toBe(false);
        allMetaUuids.set(meta.uuid, relative(ROOT, file));
      }
    }

    const newMetas: { path: string; kind: "json" | "directory" | "typescript" }[] = [
      { path: "assets/resources/weather.meta", kind: "directory" },
      { path: "assets/scripts/domain/weather.meta", kind: "directory" },
      { path: "assets/scripts/application/weather.meta", kind: "directory" },
      { path: "assets/scripts/infrastructure/weather.meta", kind: "directory" },
    ];
    for (const relativeDir of WEATHER_DIRS) {
      for (const name of readdirSync(join(ROOT, relativeDir)).filter((entry) => !entry.endsWith(".meta"))) {
        newMetas.push({
          path: `${relativeDir}/${name}.meta`,
          kind: name.endsWith(".json") ? "json" : "typescript",
        });
      }
    }
    expect(newMetas.length).toBe(21); // 17 (010A) + 3 TS + 1 JSON (010C)

    for (const { path, kind } of newMetas) {
      const meta = readJson(join(ROOT, path));
      const template = templates[kind];
      expect(Object.keys(meta).sort(), path).toEqual(Object.keys(template).sort());
      expect(meta.ver, path).toBe(template.ver);
      expect(meta.importer, path).toBe(template.importer);
      expect(meta.imported, path).toBe(true);
      expect(meta.uuid, path).toMatch(UUID_V4);
      if (kind === "json") expect(meta.files, path).toEqual([".json"]);
      expect(allMetaUuids.get(meta.uuid), path).toBe(path);
    }
  });

  it("weather 资源不进 configs 注册表/指纹：独立内容包，资源 JSON 与内置镜像一致", () => {
    const resource = readJson(join(ROOT, "assets/resources/weather/weather_rules.json"));
    expect(resource).toEqual(DEFAULT_WEATHER_RULES);
    const manifest = readJson(join(ROOT, "assets/resources/configs/manifest.json"));
    expect(manifest.collections).not.toContain("weather");
    expect(existsSync(join(ROOT, "assets/resources/weather/weather_rules.json"))).toBe(true);
    // 元数据随文件提交（Cocos 锁屏期间手写；Creator 重新导入时按 UUID 识别，不会产生新资源）。
    expect(relative(ASSETS, dirname(join(ROOT, "assets/resources/weather/weather_rules.json")))).toBe("resources/weather");
  });
});
