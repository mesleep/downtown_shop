import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GameSession, type NewSessionOptions } from "../../../assets/scripts/application/session/GameSession";
import {
  WorldNavigation,
  type WorldNavigationOptions,
} from "../../../assets/scripts/application/world/WorldNavigation";
import type { PlayerLocationSnapshot } from "../../../assets/scripts/application/world/PlayerLocationState";
import type { GameConfigRegistry } from "../../../assets/scripts/domain/config/ConfigRegistry";
import { buildGameConfigRegistry } from "../../../assets/scripts/domain/config/ConfigValidator";
import { STORE_LAYOUT_RESOURCE_NAME } from "../../../assets/scripts/domain/layout/StoreLayoutTypes";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
export const PRODUCTION_CONFIG_DIR = resolve(repositoryRoot, "assets/resources/configs");

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

/** 测试/校验工具读取真实资源 JSON；生产运行由 CocosConfigSource 读取，不使用 Node fs。 */
export function readProductionConfigRaw(): {
  manifest: unknown;
  collections: ReadonlyMap<string, unknown>;
} {
  const manifest = readJson(resolve(PRODUCTION_CONFIG_DIR, "manifest.json"));
  const collections = new Map<string, unknown>();
  if (typeof manifest === "object" && manifest !== null && Array.isArray((manifest as { collections?: unknown }).collections)) {
    for (const name of (manifest as { collections: unknown[] }).collections) {
      if (typeof name === "string") {
        collections.set(name, readJson(resolve(PRODUCTION_CONFIG_DIR, `${name}.json`)));
      }
    }
  }
  // TASK-011A：default-store-layout.json 不在 manifest.collections 中（加法布局资源，由
  // LoadGameConfig 额外读取，缺失时回退内置镜像）。测试读取真实 JSON 以覆盖生产路径。
  collections.set(STORE_LAYOUT_RESOURCE_NAME, readJson(resolve(PRODUCTION_CONFIG_DIR, `${STORE_LAYOUT_RESOURCE_NAME}.json`)));
  return { manifest, collections };
}

/**
 * TASK-005/006 历史回归参数：正式 balance 已改为 1000 元/192，但原有用例仍显式
 * 注入 3000 元初始资金及128速度，避免为通过新数值而削弱旧业务/移动距离断言。
 * 新正式参数及 UX-T01 使用 PRODUCTION_GAME_CONFIG。
 */
export const PRODUCTION_GAME_CONFIG: GameConfigRegistry = buildGameConfigRegistry(
  readProductionConfigRaw().manifest,
  readProductionConfigRaw().collections,
);

export const TEST_GAME_CONFIG: GameConfigRegistry = (() => {
  const raw = readProductionConfigRaw();
  const original = raw.collections.get("balance") as { balance: { initialFundsCents: number; moveSpeedUnitsPerSecond: number } };
  const legacy = JSON.parse(JSON.stringify(original)) as typeof original;
  legacy.balance.initialFundsCents = 300000;
  legacy.balance.moveSpeedUnitsPerSecond = 128;
  const collections = new Map<string, unknown>(raw.collections);
  collections.set("balance", legacy);
  return buildGameConfigRegistry(raw.manifest, collections);
})();

export function defaultSessionOptions(): NewSessionOptions {
  const balance = TEST_GAME_CONFIG.getBalance();
  return {
    calendarConfig: balance.calendar,
    timeSpeed: { realMillisecondsPerGameMinute: balance.realMillisecondsPerGameMinute },
    initialTime: balance.initialTime,
    randomSeed: balance.initialRandomSeed,
  };
}

export function createTestSession(overrides: Partial<NewSessionOptions> = {}): GameSession {
  return GameSession.createNew({ ...defaultSessionOptions(), ...overrides });
}

export function defaultTestLocation(): PlayerLocationSnapshot {
  const balance = TEST_GAME_CONFIG.getBalance();
  const region = TEST_GAME_CONFIG.getRegion(balance.initialRegionId);
  const spawn = region.spawns.find((candidate) => candidate.id === balance.initialSpawnId);
  if (spawn === undefined) {
    throw new Error("Production config has no initial spawn.");
  }
  return { regionId: region.id, position: spawn.position, facing: "down" };
}

export function createTestNavigation(
  session: GameSession = createTestSession(),
  options: Partial<WorldNavigationOptions> = {},
): WorldNavigation {
  return new WorldNavigation(session, TEST_GAME_CONFIG.getRegionRegistry(), {
    moveSpeedUnitsPerSecond: TEST_GAME_CONFIG.getBalance().moveSpeedUnitsPerSecond,
    initialLocation: defaultTestLocation(),
    ...options,
  });
}
