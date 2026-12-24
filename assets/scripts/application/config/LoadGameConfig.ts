import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import {
  buildGameConfigRegistry,
  ConfigValidationError,
  validateConfigManifest,
  type ConfigIssue,
} from "../../domain/config/ConfigValidator";
import { STORE_LAYOUT_RESOURCE_NAME } from "../../domain/layout/StoreLayoutTypes";
import type { ConfigSource } from "./ConfigSource";

/**
 * 配置加载用例：先读并校验 manifest，再只读取清单列出的受支持集合，最后原子校验/构建注册表。
 * 读取失败、缺文件、未知集合或不合法内容都会抛 ConfigValidationError，不返回残缺世界。
 */
export class LoadGameConfig {
  public constructor(private readonly source: ConfigSource) {}

  public async execute(): Promise<GameConfigRegistry> {
    let manifestRaw: unknown;
    try {
      manifestRaw = await this.source.loadCollection("manifest");
    } catch (error: unknown) {
      throw new ConfigValidationError([{
        collection: "manifest",
        fieldPath: "$",
        code: "MANIFEST_LOAD_FAILED",
        message: error instanceof Error ? error.message : String(error),
      }]);
    }
    const manifest = validateConfigManifest(manifestRaw);
    const rawCollections = new Map<string, unknown>();
    const issues: ConfigIssue[] = [];
    for (const collection of manifest.collections) {
      try {
        rawCollections.set(collection, await this.source.loadCollection(collection));
      } catch (error: unknown) {
        issues.push({
          collection,
          fieldPath: "$",
          code: "COLLECTION_LOAD_FAILED",
          message: `无法读取 ${collection}.json：${error instanceof Error ? error.message : String(error)}`,
        });
      }
    }
    if (issues.length > 0) {
      throw new ConfigValidationError(issues);
    }
    // TASK-011A：default-store-layout.json 是不进 manifest.collections 的加法布局资源
    // （文件名沿用架构师要求的连字符）。读取失败（旧构建/资源未导入）不阻止启动：
    // buildGameConfigRegistry 会回退内置 TS 镜像并记录 STORE_LAYOUT_RESOURCE_MISSING_BUILTIN_FALLBACK
    // 诊断（可通过 registry.getStoreLayoutDiagnostics() 查询），不是静默 catch。
    let storeLayoutLoadError: string | undefined;
    try {
      rawCollections.set(STORE_LAYOUT_RESOURCE_NAME, await this.source.loadCollection(STORE_LAYOUT_RESOURCE_NAME));
    } catch (error: unknown) {
      storeLayoutLoadError = error instanceof Error ? error.message : String(error);
    }
    return storeLayoutLoadError === undefined
      ? buildGameConfigRegistry(manifestRaw, rawCollections)
      : buildGameConfigRegistry(manifestRaw, rawCollections, { storeLayoutLoadError });
  }
}
