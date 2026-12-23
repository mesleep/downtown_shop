import { JsonAsset, resources } from "cc";

/**
 * TASK-009C：游戏运行时从 Creator 资源加载事件内容包 JSON（assets/resources/events/world_events.json）。
 * 运行时随后执行严格白名单校验；加载/导入失败返回 undefined，由组合根回退到内置三示例包，
 * 不因事件资源缺失而阻断核心玩法。Event Studio 导出的内容包即采用同一 JSON 契约。
 */
export function loadCocosWorldEventPack(attempt = 0): Promise<unknown> {
  return new Promise((resolve) => {
    resources.load("events/world_events", JsonAsset, (error: Error | null, asset: JsonAsset | null) => {
      // 成功回调的 error 在 preview 下可能是 undefined；只把真实错误/缺失资产视为失败。
      if (error !== null && error !== undefined || asset === null || asset === undefined) {
        // 与 PixelArtLibrary 相同：冷启动时 resources bundle 可能尚未就绪，短暂重试而非误回退。
        if (attempt + 1 < 12) {
          setTimeout(() => { void loadCocosWorldEventPack(attempt + 1).then(resolve); }, 120);
          return;
        }
        console.warn("[WorldEvents] 无法加载 events/world_events.json，本次使用内置示例包", error);
        resolve(undefined);
        return;
      }
      resolve(asset.json as unknown);
    });
  });
}
