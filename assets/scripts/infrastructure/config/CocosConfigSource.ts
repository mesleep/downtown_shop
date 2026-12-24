import { JsonAsset, resources } from "cc";
import type { ConfigSource } from "../../application/config/ConfigSource";

/**
 * Cocos resources JSON 适配器。只接受 configs 下的合法集合名，不读取任意路径/网络。
 */
export class CocosConfigSource implements ConfigSource {
  public loadCollection(collectionName: string): Promise<unknown> {
    // TASK-011A：default-store-layout.json 沿用架构师要求的连字符文件名，故允许 '-'。
    if (!/^[a-z][a-z0-9_-]*$/.test(collectionName)) {
      return Promise.reject(new Error(`Invalid config collection name: ${collectionName}`));
    }
    return new Promise((resolve, reject) => {
      resources.load(`configs/${collectionName}`, JsonAsset, (error: Error | null, asset: JsonAsset) => {
        if (error !== null && error !== undefined) {
          reject(error instanceof Error ? error : new Error(String(error)));
          return;
        }
        if (asset === null || asset === undefined) {
          reject(new Error(`Config asset not found: configs/${collectionName}`));
          return;
        }
        if (asset.json === null || asset.json === undefined) {
          reject(new Error(`Config asset has no JSON: configs/${collectionName}`));
          return;
        }
        resolve(asset.json as unknown);
      });
    });
  }
}
