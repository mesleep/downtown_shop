import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import {
  buildGameConfigRegistry,
  ConfigValidationError,
  validateConfigManifest,
  type ConfigIssue,
} from "../../domain/config/ConfigValidator";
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
    return buildGameConfigRegistry(manifestRaw, rawCollections);
  }
}
