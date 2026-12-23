import { describe, expect, it } from "vitest";
import {
  CONTROL_PIXEL_STEP,
  INTERACT_LABEL_FONT_SIZE,
  INTERACT_LABEL_HEIGHT,
  INTERACT_LABEL_LINE_HEIGHT,
  INTERACT_LABEL_TEXT,
  INTERACT_LABEL_WIDTH,
  INTERACT_TOUCH_HEIGHT,
  INTERACT_TOUCH_WIDTH,
  JOYSTICK_KNOB_MAX_OFFSET,
  JOYSTICK_KNOB_SIZE,
  JOYSTICK_RADIUS,
  JOYSTICK_TOUCH_SIZE,
  PIXEL_CONTROL_COLORS,
  buildInteractButtonLayers,
  buildJoystickBaseLayers,
  buildJoystickKnobLayers,
  joystickVectorFromTouch,
  pixelAnnulusRects,
  pixelChamferedRectRects,
  pixelCircleRects,
  type PixelControlLayer,
  type PixelRect,
} from "../../../assets/scripts/presentation/input/PixelControlArt";

function bounds(rects: readonly PixelRect[]): { minX: number; maxX: number; minY: number; maxY: number } {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const rect of rects) {
    minX = Math.min(minX, rect.x);
    maxX = Math.max(maxX, rect.x + rect.width);
    minY = Math.min(minY, rect.y);
    maxY = Math.max(maxY, rect.y + rect.height);
  }
  return { minX, maxX, minY, maxY };
}

function expectPixelBlocks(rects: readonly PixelRect[], step = CONTROL_PIXEL_STEP): void {
  for (const rect of rects) {
    for (const value of [rect.x, rect.y, rect.width, rect.height]) {
      expect(Number.isInteger(value), JSON.stringify(rect)).toBe(true);
      expect(Number.isFinite(value), JSON.stringify(rect)).toBe(true);
    }
    expect(rect.width).toBeGreaterThan(0);
    expect(rect.height).toBeGreaterThan(0);
    expect(rect.width % step, JSON.stringify(rect)).toBe(0);
    expect(rect.height % step, JSON.stringify(rect)).toBe(0);
  }
}

function expectNoOverlap(rects: readonly PixelRect[]): void {
  for (let i = 0; i < rects.length; i += 1) {
    for (let j = i + 1; j < rects.length; j += 1) {
      const a = rects[i] as PixelRect;
      const b = rects[j] as PixelRect;
      const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      expect(overlapX > 0 && overlapY > 0, `${JSON.stringify(a)} 与 ${JSON.stringify(b)} 重叠`).toBe(false);
    }
  }
}

function countOverlapping(rects: readonly PixelRect[], x: number, y: number): number {
  return rects.filter((rect) => x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height).length;
}

describe("TASK-009F 输入控件：触摸几何/行为契约不变", () => {
  it("沿用旧值：摇杆 190×190、半径 68、旋钮 56 且行程 68；交互按钮 190×76；文案 28px “交互 E”", () => {
    expect(JOYSTICK_TOUCH_SIZE).toBe(190);
    expect(JOYSTICK_RADIUS).toBe(68);
    expect(JOYSTICK_KNOB_SIZE).toBe(56);
    expect(JOYSTICK_KNOB_MAX_OFFSET).toBe(68);
    expect(INTERACT_TOUCH_WIDTH).toBe(190);
    expect(INTERACT_TOUCH_HEIGHT).toBe(76);
    expect(INTERACT_LABEL_TEXT).toBe("交互 E");
    expect(INTERACT_LABEL_FONT_SIZE).toBe(28);
    expect(INTERACT_LABEL_LINE_HEIGHT).toBe(34);
    expect(INTERACT_LABEL_WIDTH).toBe(170);
    expect(INTERACT_LABEL_HEIGHT).toBe(50);
  });

  it("joystickVectorFromTouch 与旧 applyTouchVector 运算一致：除半径、超界归一、对角归一、零位移", () => {
    expect(joystickVectorFromTouch(100, 100, 100, 100)).toEqual({ x: 0, y: 0 });
    expect(joystickVectorFromTouch(100, 100, 168, 100)).toEqual({ x: 1, y: 0 });
    expect(joystickVectorFromTouch(100, 100, 32, 100)).toEqual({ x: -1, y: 0 });
    expect(joystickVectorFromTouch(100, 100, 100, 66)).toEqual({ x: 0, y: -0.5 });
    expect(joystickVectorFromTouch(100, 100, 100, 168)).toEqual({ x: 0, y: 1 });
    const beyond = joystickVectorFromTouch(100, 100, 100 - 680, 100 - 340);
    expect(Math.hypot(beyond.x, beyond.y)).toBeCloseTo(1, 10);
    expect(beyond.x).toBeCloseTo(-2 / Math.sqrt(5), 10);
    expect(beyond.y).toBeCloseTo(-1 / Math.sqrt(5), 10);
    const tiny = joystickVectorFromTouch(0, 0, 3.4, -6.8);
    expect(tiny.x).toBeCloseTo(0.05, 10);
    expect(tiny.y).toBeCloseTo(-0.1, 10);
    // 任何位移向量长度不超过 1（旧实现 same clamp）——后续用 *radius 设置旋钮。
    for (let dx = -150; dx <= 150; dx += 15) {
      for (let dy = -150; dy <= 150; dy += 15) {
        const v = joystickVectorFromTouch(50, 50, 50 + dx, 50 + dy);
        expect(Math.hypot(v.x, v.y)).toBeLessThanOrEqual(1 + 1e-12);
        expect(Number.isFinite(v.x)).toBe(true);
        expect(Number.isFinite(v.y)).toBe(true);
      }
    }
    // 滑块位置 = vector * radius：满推恰好 68px（与旧实现一致）。
    expect(joystickVectorFromTouch(0, 0, 68, 0).x * JOYSTICK_RADIUS).toBeCloseTo(68, 10);
    expect(joystickVectorFromTouch(0, 0, 500, 0).x * JOYSTICK_RADIUS).toBeCloseTo(68, 10);
    expect(joystickVectorFromTouch(0, 0, 10, 10, 0)).toEqual({ x: 0, y: 0 });
    expect(joystickVectorFromTouch(0, 0, 10, 10, Number.NaN)).toEqual({ x: 0, y: 0 });
  });
});

describe("TASK-009F 像素几何基元：硬边、4px 网格、对称、无重叠", () => {
  it("pixelCircleRects(0,0,84,4)：4px 横带、左右/上下对称、无重叠、带中心在圆内、圆角误差 <= 1 个像素块", () => {
    const rects = pixelCircleRects(0, 0, 84, 4);
    expect(rects.length).toBeGreaterThan(20);
    expectPixelBlocks(rects);
    expectNoOverlap(rects);
    expect(bounds(rects)).toEqual({ minX: -80, maxX: 80, minY: -84, maxY: 84 });
    const keys = new Set(rects.map((rect) => `${rect.x},${rect.y},${rect.width},${rect.height}`));
    for (const rect of rects) {
      // 水平镜像
      expect(keys.has(`${-rect.x - rect.width},${rect.y},${rect.width},${rect.height}`)).toBe(true);
      // 垂直镜像
      expect(keys.has(`${rect.x},${-rect.y - rect.height},${rect.width},${rect.height}`)).toBe(true);
      // 带中心在圆内，四角不超过圆 + 1 个像素块（量化误差范围）。
      const centerY = rect.y + rect.height / 2;
      expect(Math.abs(centerY)).toBeLessThanOrEqual(84);
      expect(Math.hypot(rect.x + rect.width / 2, centerY)).toBeLessThanOrEqual(84);
      for (const [x, y] of [[rect.x, rect.y], [rect.x + rect.width, rect.y], [rect.x, rect.y + rect.height], [rect.x + rect.width, rect.y + rect.height]] as const) {
        expect(Math.hypot(x, y)).toBeLessThanOrEqual(84 + 4);
      }
    }
    // 圆心 (0,0) 被覆盖（实心圆）。
    expect(countOverlapping(rects, 0, 0)).toBe(1);
    expect(pixelCircleRects(0, 0, 0)).toEqual([]);
    expect(pixelCircleRects(0, 0, -5)).toEqual([]);
    expect(pixelCircleRects(0, 0, Number.NaN)).toEqual([]);
    expect(pixelCircleRects(0, 0, 10, 0)).toEqual([]);
  });

  it("pixelAnnulusRects(0,0,64,60)：环带不覆盖内孔（量化误差 <= 1 块）、左右成对、无重叠、受 yRange 裁切", () => {
    const rects = pixelAnnulusRects(0, 0, 64, 60, 4);
    expect(rects.length).toBeGreaterThan(40);
    expectPixelBlocks(rects);
    expectNoOverlap(rects);
    const box = bounds(rects);
    expect(box.minX).toBeGreaterThanOrEqual(-64);
    expect(box.maxX).toBeLessThanOrEqual(64);
    expect(box.minY).toBeGreaterThanOrEqual(-64);
    expect(box.maxY).toBeLessThanOrEqual(64);
    expect(box.minX).toBe(-60);
    expect(box.maxX).toBe(60);
    for (const rect of rects) {
      const centerY = rect.y + rect.height / 2;
      if (Math.abs(centerY) <= 60 - 2 * 4) {
        // 内孔：横带中心处不得跨过圆心；到圆心的最近距离不小于 内半径 - 1 个像素块。
        expect(rect.x >= 0 || rect.x + rect.width <= 0, JSON.stringify(rect)).toBe(true);
        const nearestX = rect.x >= 0 ? rect.x : rect.x + rect.width;
        expect(Math.hypot(nearestX, centerY)).toBeGreaterThanOrEqual(60 - 4);
        expect(countOverlapping([rect], 0, centerY)).toBe(0);
      }
    }
    expect(countOverlapping(rects, 0, 0)).toBe(0);
    // 外缘被环带覆盖（(58, 2) 位于 56..60 的右半环内）。
    expect(countOverlapping(rects, 58, 2)).toBe(1);

    const top = pixelAnnulusRects(0, 0, 64, 60, 4, { min: 12 });
    const bottom = pixelAnnulusRects(0, 0, 64, 60, 4, { max: -12 });
    expect(top.length).toBeGreaterThan(0);
    expect(bottom.length).toBeGreaterThan(0);
    expect(top.length + bottom.length).toBeLessThan(rects.length);
    for (const rect of top) expect(rect.y + rect.height / 2).toBeGreaterThanOrEqual(12);
    for (const rect of bottom) expect(rect.y + rect.height / 2).toBeLessThanOrEqual(-12);
    expect(pixelAnnulusRects(0, 0, 60, 60)).toEqual([]);
    expect(pixelAnnulusRects(0, 0, 60, 70)).toEqual([]);
    expect(pixelAnnulusRects(0, 0, 64, -1)).toEqual([]);
    expect(pixelAnnulusRects(0, 0, Number.NaN, 60)).toEqual([]);
  });

  it("pixelChamferedRectRects：上下阶梯切角、4px 横带、左右/上下对称、覆盖整高", () => {
    const rects = pixelChamferedRectRects(0, 0, 184, 68, 4, 2);
    expect(rects).toHaveLength(17);
    expectPixelBlocks(rects);
    expectNoOverlap(rects);
    expect(bounds(rects)).toEqual({ minX: -92, maxX: 92, minY: -34, maxY: 34 });
    // 最上/最下两条带各内缩 8px（2 个 4px 步），次带内缩 4px，中间满宽。
    const sorted = [...rects].sort((a, b) => a.y - b.y);
    expect(sorted[0]).toEqual({ x: -84, y: -34, width: 168, height: 4 });
    expect(sorted[1]).toEqual({ x: -88, y: -30, width: 176, height: 4 });
    expect(sorted[2]).toEqual({ x: -92, y: -26, width: 184, height: 4 });
    expect(sorted[14]).toEqual({ x: -92, y: 22, width: 184, height: 4 });
    expect(sorted[15]).toEqual({ x: -88, y: 26, width: 176, height: 4 });
    expect(sorted[16]).toEqual({ x: -84, y: 30, width: 168, height: 4 });
    for (const rect of rects) {
      expect(rect.y + rect.height).toBeLessThanOrEqual(34);
      expect(rect.x >= -92 && rect.x + rect.width <= 92).toBe(true);
    }
    // 相邻横带无缝覆盖整个高度。
    for (let i = 1; i < sorted.length; i += 1) {
      expect((sorted[i] as PixelRect).y).toBe((sorted[i - 1] as PixelRect).y + (sorted[i - 1] as PixelRect).height);
    }
    expect(pixelChamferedRectRects(0, 0, 0, 68)).toEqual([]);
    expect(pixelChamferedRectRects(0, 0, 100, 0)).toEqual([]);
  });
});

function expectLayerContract(layers: readonly PixelControlLayer[], label: string): void {
  expect(layers.length, label).toBeGreaterThanOrEqual(6);
  expect(new Set(layers.map((layer) => layer.id)).size, `${label} layer id 重复`).toBe(layers.length);
  for (const layer of layers) {
    expect(layer.rects.length, `${label}:${layer.id}`).toBeGreaterThan(0);
    expect(layer.color).toHaveLength(4);
    for (const channel of layer.color) {
      expect(Number.isInteger(channel), `${label}:${layer.id}`).toBe(true);
      expect(channel).toBeGreaterThanOrEqual(0);
      expect(channel).toBeLessThanOrEqual(255);
    }
    expect(layer.color[3], `${label}:${layer.id} 全透明层`).toBeGreaterThan(0);
    expectPixelBlocks(layer.rects);
    expectNoOverlap(layer.rects);
  }
}

function colorSet(layers: readonly PixelControlLayer[]): Set<string> {
  return new Set(layers.map((layer) => layer.color.join(",")));
}

describe("TASK-009F 像素控件分层美术（暖木/深墨/金，全部落在原触摸框内）", () => {
  it("摇杆底盘：10 层，范围在 190×190 内的 ±95；含墨描边、木底 2 阶、金环 3 阶与四向刻度", () => {
    const layers = buildJoystickBaseLayers();
    expectLayerContract(layers, "joystick-base");
    expect(layers).toHaveLength(10);
    const rects = layers.flatMap((layer) => layer.rects);
    const box = bounds(rects);
    expect(box.minX).toBeGreaterThanOrEqual(-95);
    expect(box.maxX).toBeLessThanOrEqual(95);
    expect(box.minY).toBeGreaterThanOrEqual(-95);
    expect(box.maxY).toBeLessThanOrEqual(95);
    // 投影中心下移 4px，说明有落影层；最外层是整圆墨描边。
    expect(layers[0]?.id).toBe("joystick-shadow");
    expect(layers[0]?.color).toEqual(PIXEL_CONTROL_COLORS.shadow);
    expect(layers[1]?.id).toBe("joystick-outline");
    expect(layers[1]?.color).toEqual(PIXEL_CONTROL_COLORS.ink);
    const ids = layers.map((layer) => layer.id);
    for (const required of ["joystick-wood-base", "joystick-wood-highlight", "joystick-wood-shadow", "joystick-dish", "joystick-gold-ring", "joystick-gold-ring-highlight", "joystick-gold-ring-shadow", "joystick-ticks"]) {
      expect(ids, required).toContain(required);
    }
    // 木色至少 3 阶（底/高光/暗部）；金色至少 3 阶（金环/亮/暗）。
    const colors = colorSet(layers);
    expect(colors.has(PIXEL_CONTROL_COLORS.wood.join(","))).toBe(true);
    expect(colors.has(PIXEL_CONTROL_COLORS.woodLight.join(","))).toBe(true);
    expect(colors.has(PIXEL_CONTROL_COLORS.woodDark.join(","))).toBe(true);
    expect(colors.has(PIXEL_CONTROL_COLORS.goldMid.join(","))).toBe(true);
    expect(colors.has(PIXEL_CONTROL_COLORS.goldLight.join(","))).toBe(true);
    expect(colors.has(PIXEL_CONTROL_COLORS.goldDark.join(","))).toBe(true);
    expect(colors.size).toBeGreaterThanOrEqual(7);
    // 整圆：中心被覆盖（凹盘），四向刻度 4 条 4px 块存在。
    expect(countOverlapping(rects, 0, 0)).toBeGreaterThan(0);
    expect(layers.find((layer) => layer.id === "joystick-ticks")?.rects).toHaveLength(4);
  });

  it("摇杆旋钮：8 层，全部在 56×56 节点内（±28）；含墨描边、金钮面、亮/暗部与木铆钉", () => {
    const layers = buildJoystickKnobLayers();
    expectLayerContract(layers, "joystick-knob");
    expect(layers).toHaveLength(8);
    const box = bounds(layers.flatMap((layer) => layer.rects));
    expect(box.minX).toBeGreaterThanOrEqual(-28);
    expect(box.maxX).toBeLessThanOrEqual(28);
    expect(box.minY).toBeGreaterThanOrEqual(-28);
    expect(box.maxY).toBeLessThanOrEqual(28);
    expect(layers[0]?.id).toBe("knob-shadow");
    expect(layers[1]?.id).toBe("knob-outline");
    expect(layers[1]?.color).toEqual(PIXEL_CONTROL_COLORS.ink);
    const ids = layers.map((layer) => layer.id);
    for (const required of ["knob-gold-body", "knob-body-shadow", "knob-highlight", "knob-glint", "knob-rivet", "knob-rivet-glint"]) {
      expect(ids, required).toContain(required);
    }
    const colors = colorSet(layers);
    for (const color of [PIXEL_CONTROL_COLORS.gold, PIXEL_CONTROL_COLORS.goldLight, PIXEL_CONTROL_COLORS.goldHi, PIXEL_CONTROL_COLORS.goldDark, PIXEL_CONTROL_COLORS.woodMid]) {
      expect(colors.has(color.join(","))).toBe(true);
    }
    // 钮面圆形：中心被高光/铆钉覆盖，外围金色。
    const rects = layers.flatMap((layer) => layer.rects);
    expect(countOverlapping(rects, 0, 0)).toBeGreaterThan(0);
  });

  it("交互键帽：10 层，落在 190×76（±95/±38）内；墨切角描边 + 金边 + 墨内框 + 木面 + 高光/暗部 + 四角铆钉", () => {
    const layers = buildInteractButtonLayers();
    expectLayerContract(layers, "interact-button");
    expect(layers).toHaveLength(10);
    const rects = layers.flatMap((layer) => layer.rects);
    const box = bounds(rects);
    expect(box).toEqual({ minX: -92, maxX: 92, minY: -38, maxY: 34 });
    expect(box.minX).toBeGreaterThanOrEqual(-95);
    expect(box.maxX).toBeLessThanOrEqual(95);
    expect(box.minY).toBeGreaterThanOrEqual(-38);
    expect(box.maxY).toBeLessThanOrEqual(38);
    const ids = layers.map((layer) => layer.id);
    expect(ids).toEqual([
      "button-shadow", "button-outline", "button-gold-rim", "button-ink-inner", "button-wood-face",
      "button-rim-highlight", "button-rim-shadow", "button-wood-highlight", "button-wood-shadow", "button-rivets",
    ]);
    const colors = colorSet(layers);
    for (const color of [PIXEL_CONTROL_COLORS.ink, PIXEL_CONTROL_COLORS.wood, PIXEL_CONTROL_COLORS.woodLight, PIXEL_CONTROL_COLORS.woodDark, PIXEL_CONTROL_COLORS.goldMid, PIXEL_CONTROL_COLORS.goldLight, PIXEL_CONTROL_COLORS.goldDark, PIXEL_CONTROL_COLORS.goldHi]) {
      expect(colors.has(color.join(","))).toBe(true);
    }
    // 中心为木面（文字区），四角铆钉 4 个 4×4，位于木面内且不挡文字。
    expect(layers.at(-1)?.rects).toHaveLength(4);
    for (const rivet of layers.at(-1)?.rects ?? []) {
      expect(Math.abs(rivet.x + rivet.width / 2)).toBeGreaterThan(60);
      expect(Math.abs(rivet.y + rivet.height / 2)).toBeLessThanOrEqual(12);
    }
    // 文字“交互 E” 28px 的实际字形宽高（约 85×28）落在木面 156×40 内、远离铆钉。
    expect(INTERACT_LABEL_FONT_SIZE).toBeLessThanOrEqual(30);
  });

  it("配色来自 pixel-v1 暖木/暖金/墨色系，且不出现旧版蓝青高亮色（140,220,255 / 18,28,40）", () => {
    const all = [buildJoystickBaseLayers(), buildJoystickKnobLayers(), buildInteractButtonLayers()].flatMap((layers) => layers);
    const colors = colorSet(all);
    for (const legacy of ["140,220,255", "18,28,40", "24,58,72", "205,245,255"]) {
      expect(colors.has(legacy), legacy).toBe(false);
    }
    expect(colors.has(PIXEL_CONTROL_COLORS.ink.join(","))).toBe(true);
    expect(colors.has(PIXEL_CONTROL_COLORS.wood.join(","))).toBe(true);
    expect(colors.has(PIXEL_CONTROL_COLORS.gold.join(","))).toBe(true);
    // 标签用奶油色（配合深墨描边），不在 Graphics 图层中当填充色。
    expect(PIXEL_CONTROL_COLORS.cream).toEqual([255, 249, 236, 255]);
  });
});
