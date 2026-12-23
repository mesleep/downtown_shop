import { JsonAsset, resources } from "cc";

/**
 * TASK-010A：从 Creator 资源加载天气规则 JSON（assets/resources/weather/weather_rules.json）。
 * 与事件包一致：冷启动时 resources bundle 可能尚未就绪，短暂重试；加载/导入失败返回 undefined，
 * 由组合根回退到内置默认规则镜像。成功拿到的 raw 仍必须经过 validateWeatherRules 严格校验，
 * 非法规则会 fail-fast，不会被静默接受或悄悄替换。
 */
export function loadCocosWeatherRules(attempt = 0): Promise<unknown> {
  return new Promise((resolve) => {
    resources.load("weather/weather_rules", JsonAsset, (error: Error | null, asset: JsonAsset | null) => {
      if ((error !== null && error !== undefined) || asset === null || asset === undefined) {
        if (attempt + 1 < 12) {
          setTimeout(() => { void loadCocosWeatherRules(attempt + 1).then(resolve); }, 120);
          return;
        }
        console.warn("[Weather] 无法加载 weather/weather_rules.json，本次使用内置默认规则", error);
        resolve(undefined);
        return;
      }
      resolve(asset.json as unknown);
    });
  });
}
