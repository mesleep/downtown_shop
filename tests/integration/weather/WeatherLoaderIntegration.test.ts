import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { ConfigSource } from "../../../assets/scripts/application/config/ConfigSource";
import { validateGameSaveSnapshot } from "../../../assets/scripts/application/save/GameSaveSnapshotValidator";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { WeatherRulesValidationError } from "../../../assets/scripts/domain/weather/WeatherRulesValidator";
import { readProductionConfigRaw } from "../../fixtures/config/ProductionConfigFixture";
import {
  advanceSaveRuntimeBy,
  EMPTY_UI_SEQUENCES,
} from "../../fixtures/save/SaveRuntimeFixture";

const RULES_PATH = resolve(__dirname, "../../../assets/resources/weather/weather_rules.json");

class MemoryConfigSource implements ConfigSource {
  public constructor(
    private readonly manifest: unknown,
    private readonly collections: ReadonlyMap<string, unknown>,
  ) {}

  public async loadCollection(collectionName: string): Promise<unknown> {
    if (collectionName === "manifest") return this.manifest;
    if (!this.collections.has(collectionName)) throw new Error(`Missing ${collectionName}`);
    return this.collections.get(collectionName);
  }
}

function memoryConfigSource(): MemoryConfigSource {
  const raw = readProductionConfigRaw();
  return new MemoryConfigSource(
    JSON.parse(JSON.stringify(raw.manifest)) as unknown,
    new Map([...raw.collections].map(([name, value]) => [name, JSON.parse(JSON.stringify(value)) as unknown])),
  );
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe("TASK-010A 启动装配：天气规则 loader 注入 GameRuntime.getOrLoad", () => {
  it("注入的规则资源非法时 fail-fast（不回退/不创建 runtime）", async () => {
    const source = memoryConfigSource();
    let weatherLoaderCalls = 0;
    const invalidRules = { schemaVersion: 1, rulesVersion: "1.0.0", rng: { algorithm: "xorshift32-v1", defaultSeed: 0 }, forecast: { horizonMinutes: 60, maxEntries: 2 }, kinds: {}, seasons: {} };
    await expect(GameRuntime.getOrLoad(source, undefined, async () => {
      weatherLoaderCalls += 1;
      return invalidRules;
    })).rejects.toBeInstanceOf(WeatherRulesValidationError);
    expect(weatherLoaderCalls).toBe(1);
    expect(GameRuntime.peek()).toBeNull();
  });

  it("资源天气规则经 loader 注入；场景切换/重复 getOrLoad 复用同一 runtime（天气不重置），不重复读取资源", async () => {
    const source = memoryConfigSource();
    const rulesRaw = JSON.parse(readFileSync(RULES_PATH, "utf8")) as unknown;
    let eventLoaderCalls = 0;
    let weatherLoaderCalls = 0;
    const runtime = await GameRuntime.getOrLoad(
      source,
      async () => { eventLoaderCalls += 1; return undefined; }, // 事件包缺失 → 内置示例包；天气规则由 loader 提供
      async () => { weatherLoaderCalls += 1; return rulesRaw; },
    );
    expect(eventLoaderCalls).toBe(1);
    expect(weatherLoaderCalls).toBe(1);
    expect(runtime.weather.getLastProcessedMinute()).toBe(480);

    advanceSaveRuntimeBy(runtime, 50);
    const before = runtime.exportSaveSnapshot({ savedAt: "2026-12-24T12:00:00.000Z", saveId: "weather-loader-001", uiSequences: EMPTY_UI_SEQUENCES });
    expect(before.weather.lastProcessedMinute).toBe(530);
    expect(before.weather.windowSequence).toBeGreaterThanOrEqual(1);
    expect(validateGameSaveSnapshot(clone(before), runtime.config)).toEqual(before);

    // 模拟场景切换/再次启动：配置与资源不得重读，必须复用同一个持有天气状态的 runtime。
    const forbidden: ConfigSource = {
      async loadCollection(): Promise<unknown> { throw new Error("场景切换不应重新加载配置"); },
    };
    let forbiddenLoaderCalls = 0;
    const reused = await GameRuntime.getOrLoad(
      forbidden,
      async () => { forbiddenLoaderCalls += 1; throw new Error("事件包不应在场景切换重新读取"); },
      async () => { forbiddenLoaderCalls += 1; throw new Error("天气规则不应在场景切换重新读取"); },
    );
    expect(reused).toBe(runtime);
    expect(forbiddenLoaderCalls).toBe(0);
    expect(reused.getWeatherSnapshot()).toEqual(before.weather); // 跨场景不重置天气/预报/RNG
    expect(reused.getCurrentWeather()).toEqual(runtime.getCurrentWeather());
    expect(reused.getWeatherForecast()).toEqual(runtime.getWeatherForecast());
    expect(reused.session).toBe(runtime.session);
  });
});
