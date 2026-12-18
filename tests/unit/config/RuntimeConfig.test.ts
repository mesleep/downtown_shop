import { describe, expect, it } from "vitest";
import type { ConfigSource } from "../../../assets/scripts/application/config/ConfigSource";
import { ConfigValidationError } from "../../../assets/scripts/domain/config/ConfigValidator";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { readProductionConfigRaw } from "../../fixtures/config/ProductionConfigFixture";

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

function cloneProductionRaw(): {
  manifest: Record<string, unknown>;
  collections: Map<string, Record<string, unknown>>;
} {
  const raw = readProductionConfigRaw();
  return {
    manifest: JSON.parse(JSON.stringify(raw.manifest)) as Record<string, unknown>,
    collections: new Map(
      [...raw.collections].map(([name, value]) => [
        name,
        JSON.parse(JSON.stringify(value)) as Record<string, unknown>,
      ]),
    ),
  };
}

describe("TASK-004 游戏启动与运行时配置", () => {
  it("C17 配置加载/校验失败不创建不完整世界，GameRuntime 保持未初始化", async () => {
    const bundle = cloneProductionRaw();
    const items = (bundle.collections.get("items") as { items: Array<Record<string, unknown>> }).items;
    items[0]!.basePurchasePriceCents = -1;
    const source = new MemoryConfigSource(bundle.manifest, bundle.collections);
    await expect(GameRuntime.getOrLoad(source)).rejects.toBeInstanceOf(ConfigValidationError);
    expect(GameRuntime.peek()).toBeNull();
  });

  it("C15/C16 新会话/移动速度读取配置；重复启动/场景切换复用同一注册表、会话与导航", async () => {
    const bundle = cloneProductionRaw();
    const balanceFile = bundle.collections.get("balance") as {
      balance: Record<string, unknown>;
    };
    balanceFile.balance.realMillisecondsPerGameMinute = 500;
    balanceFile.balance.moveSpeedUnitsPerSecond = 200;
    const source = new MemoryConfigSource(bundle.manifest, bundle.collections);
    const runtime = await GameRuntime.getOrLoad(source);
    expect(runtime.session.getConfig().timeSpeed.realMillisecondsPerGameMinute).toBe(500);
    expect(runtime.session.getTime()).toEqual({ dayIndex: 0, minuteOfDay: 480 });
    expect(runtime.navigation.getMoveSpeed()).toBe(200);
    runtime.session.advanceRealTime(500);
    expect(runtime.session.getTime()).toEqual({ dayIndex: 0, minuteOfDay: 481 });

    const forbiddenReload: ConfigSource = {
      async loadCollection(): Promise<unknown> {
        throw new Error("配置注册表不应在场景切换/后续启动时重新加载");
      },
    };
    const reused = await GameRuntime.getOrLoad(forbiddenReload);
    expect(reused).toBe(runtime);
    expect(reused.config).toBe(runtime.config);
    expect(reused.session).toBe(runtime.session);
    expect(reused.navigation).toBe(runtime.navigation);
    expect(reused.config.getContentVersion()).toBe("0.1.0");
    expect(reused.config.getItemCount()).toBe(10);
  });
});
