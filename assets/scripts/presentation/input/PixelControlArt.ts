/**
 * TASK-009F 像素风摇杆 / 交互按钮的纯几何与配色（不依赖 cc，可在 vitest 直接单测）。
 *
 * 设计目标：
 * - 与《小城有间店》pixel-v1 调色板一致：深青墨描边 + 暖木底 + 金/奶油高光；硬边像素块、无渐变无抗锯齿。
 * - 全部用 4px 像素块的轴对齐矩形拼出“阶梯圆/阶梯环/切角键帽”，由 PixelControlPainter 用
 *   Cocos Graphics.rect + fill 逐层绘制（不用圆角/圆/描边，避免边缘发虚）。
 * - 仅负责“画成什么样”；触摸区域、摇杆死区/半径、按下语义仍由 VirtualJoystick / VirtualInteractButton
 *   原样维护（内容尺寸 190×190 / 190×76，摇杆半径 68，旋钮行程 68）。
 */

export type RgbaTuple = readonly [number, number, number, number];

export interface PixelRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PixelYRange {
  readonly min?: number;
  readonly max?: number;
}

export interface PixelControlLayer {
  readonly id: string;
  readonly color: RgbaTuple;
  readonly rects: readonly PixelRect[];
}

/** 像素块边长：与 UI 32×32 商品图标 / 48×72 角色的粗颗粒一致，2× 于 1px 美术像素。 */
export const CONTROL_PIXEL_STEP = 4;

/** 触摸几何常量（与 TASK-009A 起的旧实现逐值一致，禁止仅因换皮而改变）。 */
export const JOYSTICK_TOUCH_SIZE = 190;
export const JOYSTICK_RADIUS = 68;
export const JOYSTICK_KNOB_SIZE = 56;
export const JOYSTICK_KNOB_MAX_OFFSET = JOYSTICK_RADIUS;
export const INTERACT_TOUCH_WIDTH = 190;
export const INTERACT_TOUCH_HEIGHT = 76;
export const INTERACT_LABEL_TEXT = "交互 E";
export const INTERACT_LABEL_FONT_SIZE = 28;
export const INTERACT_LABEL_LINE_HEIGHT = 34;
export const INTERACT_LABEL_WIDTH = 170;
export const INTERACT_LABEL_HEIGHT = 50;

/** pixel-v1 调色板（十六进制注释便于对照 docs/art/ART-STYLE-GUIDE.md）。 */
export const PIXEL_CONTROL_COLORS = {
  ink: [38, 54, 56, 255], // #263638
  inkDeep: [30, 42, 44, 240],
  dish: [34, 49, 51, 238], // #223133 暖墨色盘面
  shadow: [30, 42, 44, 120],
  wood: [181, 127, 79, 255], // #B57F4F
  woodLight: [207, 154, 100, 255], // #CF9A64
  woodDark: [117, 77, 49, 255], // #754D31
  woodMid: [150, 101, 62, 255], // #96653E
  gold: [239, 191, 96, 255], // #EFBF60
  goldLight: [250, 217, 134, 255], // #FAD986
  goldHi: [255, 239, 181, 255], // #FFEFB5
  goldMid: [212, 158, 68, 255], // #D49E44
  goldDark: [169, 122, 54, 255], // #A97A36
  cream: [255, 249, 236, 255], // #FFF9EC
  tick: [239, 191, 96, 190],
} as const satisfies Record<string, RgbaTuple>;

/**
 * 硬边阶梯圆：每一条 4px 高的横带取中心线处圆内接半宽（向下取整到 4px 网格），
 * 生成互不重叠的轴对齐矩形。结果左右/上下对称，无任何抗锯齿。
 */
export function pixelCircleRects(cx: number, cy: number, radius: number, step: number = CONTROL_PIXEL_STEP): PixelRect[] {
  if (!Number.isFinite(radius) || radius <= 0 || !Number.isFinite(step) || step <= 0) return [];
  const half = Math.ceil(radius / step) * step;
  const rects: PixelRect[] = [];
  for (let y0 = cy - half; y0 < cy + half; y0 += step) {
    const yc = y0 + step / 2 - cy;
    if (Math.abs(yc) > radius) continue;
    const halfWidth = Math.floor(Math.sqrt(Math.max(0, radius * radius - yc * yc)) / step) * step;
    if (halfWidth <= 0) continue;
    rects.push({ x: cx - halfWidth, y: y0, width: halfWidth * 2, height: step });
  }
  return rects;
}

/**
 * 硬边阶梯圆环（annulus）：同一横带内分别取外圆/内孔半宽，输出左右两段矩形；
 * 当 |y| 超出内孔半径时该带为完整整条（环的顶部/底部封口）。yRange 以像素带中心过滤，
 * 用于给木环/金环做“上半高光、下半暗部”的分色。
 */
export function pixelAnnulusRects(
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number,
  step: number = CONTROL_PIXEL_STEP,
  yRange: PixelYRange = {},
): PixelRect[] {
  if (
    !Number.isFinite(outerRadius) ||
    !Number.isFinite(innerRadius) ||
    outerRadius <= 0 ||
    innerRadius < 0 ||
    outerRadius <= innerRadius ||
    !Number.isFinite(step) ||
    step <= 0
  ) {
    return [];
  }
  const half = Math.ceil(outerRadius / step) * step;
  const rects: PixelRect[] = [];
  for (let y0 = cy - half; y0 < cy + half; y0 += step) {
    const yc = y0 + step / 2 - cy;
    if (yRange.min !== undefined && yc < yRange.min) continue;
    if (yRange.max !== undefined && yc > yRange.max) continue;
    if (Math.abs(yc) >= outerRadius) continue;
    const outerHalf = Math.floor(Math.sqrt(outerRadius * outerRadius - yc * yc) / step) * step;
    if (outerHalf <= 0) continue;
    const innerHalf = Math.abs(yc) < innerRadius
      ? Math.floor(Math.sqrt(innerRadius * innerRadius - yc * yc) / step) * step
      : 0;
    if (innerHalf <= 0) {
      rects.push({ x: cx - outerHalf, y: y0, width: outerHalf * 2, height: step });
      continue;
    }
    if (innerHalf >= outerHalf) continue;
    const thickness = outerHalf - innerHalf;
    rects.push({ x: cx - outerHalf, y: y0, width: thickness, height: step });
    rects.push({ x: cx + innerHalf, y: y0, width: thickness, height: step });
  }
  return rects;
}

/**
 * 阶梯切角矩形（像素键帽）：上下各 cornerSteps 条 4px 像素带逐级内缩，形成切角。
 * 要求 height 为 step 的整数倍（本文件用到的高度 68/60/48/40 均满足）。
 */
export function pixelChamferedRectRects(
  cx: number,
  cy: number,
  width: number,
  height: number,
  step: number = CONTROL_PIXEL_STEP,
  cornerSteps = 2,
): PixelRect[] {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 || step <= 0) return [];
  const bands = Math.max(1, Math.round(height / step));
  const rects: PixelRect[] = [];
  for (let index = 0; index < bands; index += 1) {
    const edgeDistance = Math.min(index, bands - 1 - index);
    const inset = Math.max(0, cornerSteps - edgeDistance) * step;
    const bandWidth = width - inset * 2;
    if (bandWidth <= 0) continue;
    rects.push({
      x: cx - width / 2 + inset,
      y: cy - height / 2 + index * step,
      width: bandWidth,
      height: step,
    });
  }
  return rects;
}

const C = PIXEL_CONTROL_COLORS;

/**
 * 摇杆底盘（由下到上）：投影 → 深墨描边 → 暖木盘 → 木纹高光/暗部 → 墨色凹盘 → 金环（上亮下暗）→ 四向刻度。
 * 外径 84（含描边）落在 190×190 触摸区（±95）内。
 */
export function buildJoystickBaseLayers(): PixelControlLayer[] {
  return [
    { id: "joystick-shadow", color: C.shadow, rects: pixelCircleRects(0, -4, 84) },
    { id: "joystick-outline", color: C.ink, rects: pixelCircleRects(0, 0, 84) },
    { id: "joystick-wood-base", color: C.wood, rects: pixelCircleRects(0, 0, 78) },
    { id: "joystick-wood-highlight", color: C.woodLight, rects: pixelAnnulusRects(0, 0, 78, 64, CONTROL_PIXEL_STEP, { min: 8 }) },
    { id: "joystick-wood-shadow", color: C.woodDark, rects: pixelAnnulusRects(0, 0, 78, 64, CONTROL_PIXEL_STEP, { max: -8 }) },
    { id: "joystick-dish", color: C.dish, rects: pixelCircleRects(0, 0, 64) },
    { id: "joystick-gold-ring", color: C.goldMid, rects: pixelAnnulusRects(0, 0, 64, 60) },
    { id: "joystick-gold-ring-highlight", color: C.goldLight, rects: pixelAnnulusRects(0, 0, 64, 60, CONTROL_PIXEL_STEP, { min: 12 }) },
    { id: "joystick-gold-ring-shadow", color: C.goldDark, rects: pixelAnnulusRects(0, 0, 64, 60, CONTROL_PIXEL_STEP, { max: -12 }) },
    {
      id: "joystick-ticks",
      color: C.tick,
      rects: [
        { x: -2, y: 44, width: 4, height: 8 },
        { x: -2, y: -52, width: 4, height: 8 },
        { x: -52, y: -2, width: 8, height: 4 },
        { x: 44, y: -2, width: 8, height: 4 },
      ],
    },
  ];
}

/**
 * 摇杆旋钮（56×56 节点内）：投影 → 墨描边 → 金色钮面 → 下缘暗弧 → 左上高光 → 小高光 → 木质铆钉。
 * 半径 28，行程 68（与旧版一致）：最远时 68+28=96 略出 95 触摸框，属旧版既有表现，未改。
 */
export function buildJoystickKnobLayers(): PixelControlLayer[] {
  return [
    { id: "knob-shadow", color: C.shadow, rects: pixelCircleRects(0, -2, 26) },
    { id: "knob-outline", color: C.ink, rects: pixelCircleRects(0, 0, 28) },
    { id: "knob-gold-body", color: C.gold, rects: pixelCircleRects(0, 0, 24) },
    { id: "knob-body-shadow", color: C.goldDark, rects: pixelAnnulusRects(0, 0, 24, 18, CONTROL_PIXEL_STEP, { max: -8 }) },
    { id: "knob-highlight", color: C.goldLight, rects: pixelCircleRects(-3, 4, 16) },
    { id: "knob-glint", color: C.goldHi, rects: pixelCircleRects(-7, 8, 8) },
    { id: "knob-rivet", color: C.woodMid, rects: pixelCircleRects(0, 0, 6) },
    { id: "knob-rivet-glint", color: C.woodLight, rects: [{ x: -4, y: 0, width: 4, height: 4 }] },
  ];
}

/**
 * 交互键帽（190×76 触摸区，±95/±38 内）：
 * 投影 → 深墨切角描边 → 金边（上亮下暗）→ 墨色内框 → 暖木面板 → 木面高光/暗部 → 四角金铆钉。
 * 文字“交互 E”由 VirtualInteractButton 以奶油色 + 深墨描边叠在木面中央（见 INTERACT_LABEL_*）。
 */
export function buildInteractButtonLayers(): PixelControlLayer[] {
  return [
    { id: "button-shadow", color: C.shadow, rects: pixelChamferedRectRects(0, -4, 184, 68) },
    { id: "button-outline", color: C.ink, rects: pixelChamferedRectRects(0, 0, 184, 68) },
    { id: "button-gold-rim", color: C.goldMid, rects: pixelChamferedRectRects(0, 0, 176, 60) },
    { id: "button-ink-inner", color: C.ink, rects: pixelChamferedRectRects(0, 0, 164, 48) },
    { id: "button-wood-face", color: C.wood, rects: pixelChamferedRectRects(0, 0, 156, 40) },
    { id: "button-rim-highlight", color: C.goldLight, rects: [{ x: -80, y: 26, width: 160, height: 4 }] },
    { id: "button-rim-shadow", color: C.goldDark, rects: [{ x: -80, y: -30, width: 160, height: 4 }] },
    { id: "button-wood-highlight", color: C.woodLight, rects: [{ x: -74, y: 8, width: 148, height: 4 }] },
    { id: "button-wood-shadow", color: C.woodDark, rects: [{ x: -74, y: -12, width: 148, height: 4 }] },
    {
      id: "button-rivets",
      color: C.goldHi,
      rects: [
        { x: -74, y: 4, width: 4, height: 4 },
        { x: 70, y: 4, width: 4, height: 4 },
        { x: -74, y: -8, width: 4, height: 4 },
        { x: 70, y: -8, width: 4, height: 4 },
      ],
    },
  ];
}

/**
 * 摇杆触摸向量（与旧 applyTouchVector 逐运算一致）：位移 / 半径，长度 > 1 时归一到 1。
 * 纯函数便于单测半径/边界/对角归一化；不读写任何状态。
 */
export function joystickVectorFromTouch(
  startX: number,
  startY: number,
  x: number,
  y: number,
  radius: number = JOYSTICK_RADIUS,
): { readonly x: number; readonly y: number } {
  if (!Number.isFinite(radius) || radius <= 0) return { x: 0, y: 0 };
  let dx = (x - startX) / radius;
  let dy = (y - startY) / radius;
  const magnitude = Math.hypot(dx, dy);
  if (magnitude > 1) {
    dx /= magnitude;
    dy /= magnitude;
  }
  return { x: dx, y: dy };
}
