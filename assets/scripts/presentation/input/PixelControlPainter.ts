import { Color, Graphics } from "cc";
import type { PixelControlLayer } from "./PixelControlArt";

/**
 * TASK-009F：把 PixelControlArt 的纯几何层画到 Cocos Graphics 上。
 * 每层 = 一种填充色 + 若干轴对齐矩形；Graphics.fill() 后路径分区，下一层从新路径开始，
 * 因此逐层覆盖即可得到硬边像素风，不使用圆/圆角/描边（避免抗锯齿发虚）。
 */
export function paintPixelControlLayers(graphics: Graphics, layers: readonly PixelControlLayer[]): void {
  graphics.clear();
  for (const layer of layers) {
    const [r, g, b, a] = layer.color;
    graphics.fillColor = new Color(r, g, b, a);
    for (const rect of layer.rects) {
      graphics.rect(rect.x, rect.y, rect.width, rect.height);
    }
    graphics.fill();
  }
}
