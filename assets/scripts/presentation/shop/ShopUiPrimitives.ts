import {
  Color,
  EventMouse,
  EventTouch,
  Graphics,
  Label,
  Mask,
  Node,
  Sprite,
  UITransform,
} from "cc";
import { PixelArtLibrary } from "../art/PixelArtLibrary";
import { SHOP_BUTTON_TONES, SHOP_TOKEN_HEX, hexToRgba, type ShopButtonTone } from "./ShopThemeTokens";
import { type Box, shopBox, purchaseStockBarWidths } from "./ShopLayout";

/**
 * TASK-009G Shop 表现层最小绘制原语（cc 适配；布局/配色全在纯模块里计算）。
 * 所有坐标均为父节点局部坐标；按钮/行均只挂 TOUCH_END（无禁用即无监听），不读写业务状态。
 */

export function shopColor(token: keyof typeof SHOP_TOKEN_HEX, alpha = 255): Color {
  const [r, g, b, a] = hexToRgba(SHOP_TOKEN_HEX[token], alpha);
  return new Color(r, g, b, a);
}

export function shopHexColor(hex: string, alpha = 255): Color {
  const [r, g, b, a] = hexToRgba(hex, alpha);
  return new Color(r, g, b, a);
}

export interface ShopBoxPaint {
  readonly fill?: Color | null;
  readonly stroke?: Color | null;
  readonly strokeWidth?: number;
  readonly radius?: number;
}

/** 绘制轴对齐（小圆角）底板；只用 Graphics fill/stroke，不创建图片资源。 */
export function addShopBox(parent: Node, name: string, box: Box, paint: ShopBoxPaint = {}): Node {
  const node = new Node(name);
  node.layer = parent.layer;
  node.parent = parent;
  node.addComponent(UITransform).setContentSize(box.width, box.height);
  node.setPosition(box.x, box.y, 0);
  const graphics = node.addComponent(Graphics);
  const radius = Math.max(0, Math.min(paint.radius ?? 8, box.height / 3, box.width / 3));
  if (paint.fill !== undefined && paint.fill !== null) {
    graphics.fillColor = paint.fill;
    graphics.roundRect(-box.width / 2, -box.height / 2, box.width, box.height, radius);
    graphics.fill();
  }
  if (paint.stroke !== undefined && paint.stroke !== null) {
    graphics.lineWidth = paint.strokeWidth ?? 1.5;
    graphics.strokeColor = paint.stroke;
    graphics.roundRect(-box.width / 2, -box.height / 2, box.width, box.height, radius);
    graphics.stroke();
  }
  return node;
}

export function addShopLabel(
  parent: Node,
  name: string,
  text: string,
  fontSize: number,
  box: Box,
  color: Color,
  align: number = Label.HorizontalAlign.LEFT,
  wrap = false,
): Label {
  const node = new Node(name);
  node.layer = parent.layer;
  node.parent = parent;
  node.addComponent(UITransform).setContentSize(box.width, box.height);
  node.setPosition(box.x, box.y, 0);
  const label = node.addComponent(Label);
  label.string = text;
  label.fontSize = fontSize;
  label.lineHeight = Math.round(fontSize * 1.24);
  label.color = color;
  label.horizontalAlign = align;
  label.verticalAlign = Label.VerticalAlign.CENTER;
  label.useSystemFont = true;
  label.fontFamily = "Arial";
  label.enableWrapText = wrap;
  label.overflow = Label.Overflow.CLAMP;
  return label;
}

/** 商品 32×32 图标（TASK-009F 登记表/切帧复用）；缺图集或未知 item 返回 null，调用方回退文字。 */
export function addShopProductIcon(parent: Node, itemId: string, x: number, y: number, size = 32): Node | null {
  const frame = PixelArtLibrary.getCurrent()?.getProductIcon(itemId) ?? null;
  if (frame === null) return null;
  const node = new Node(`Icon_${itemId}`);
  node.layer = parent.layer;
  node.parent = parent;
  node.addComponent(UITransform).setContentSize(size, size);
  node.setPosition(x, y, 0);
  const sprite = node.addComponent(Sprite);
  sprite.sizeMode = Sprite.SizeMode.CUSTOM;
  sprite.type = Sprite.Type.SIMPLE;
  sprite.spriteFrame = frame;
  return node;
}

export interface ShopButtonSpec {
  readonly name?: string;
  readonly box: Box;
  readonly text: string;
  readonly fontSize?: number;
  readonly tone?: ShopButtonTone;
  readonly disabled?: boolean;
  readonly onClick?: () => void;
  readonly paddingX?: number;
  readonly radius?: number;
}

/**
 * 统一按钮：primary=薄荷绿主操作 / wood=暖木次操作 / ghost=深青辅助 / link=文字链接。
 * 保留旧按钮语义：仅 TOUCH_END 入队一次；disabled 时不挂监听、变灰；无动画/无定时器。
 */
export function addShopButton(parent: Node, spec: ShopButtonSpec): Node {
  const tone = spec.disabled === true ? "ghost" : (spec.tone ?? "wood");
  const palette = SHOP_BUTTON_TONES[tone];
  const node = new Node(spec.name ?? `Button_${spec.text}`);
  node.layer = parent.layer;
  node.parent = parent;
  node.addComponent(UITransform).setContentSize(spec.box.width, spec.box.height);
  node.setPosition(spec.box.x, spec.box.y, 0);
  if (tone !== "link") {
    const graphics = node.addComponent(Graphics);
    graphics.lineWidth = 2;
    graphics.fillColor = spec.disabled === true ? shopColor("inkRow") : shopHexColor(palette.fill);
    graphics.strokeColor = spec.disabled === true ? shopColor("rowStroke") : shopHexColor(palette.stroke);
    const radius = Math.min(spec.radius ?? 8, spec.box.height / 4);
    graphics.roundRect(-spec.box.width / 2, -spec.box.height / 2, spec.box.width, spec.box.height, radius);
    graphics.fill();
    graphics.stroke();
  }
  const paddingX = spec.paddingX ?? 6;
  const label = addShopLabel(
    node,
    "Label",
    spec.text,
    spec.fontSize ?? 17,
    shopBox(0, 0, Math.max(24, spec.box.width - paddingX * 2), Math.max(18, spec.box.height - 4)),
    spec.disabled === true ? shopColor("mutedText") : shopHexColor(palette.text),
    Label.HorizontalAlign.CENTER,
  );
  label.verticalAlign = Label.VerticalAlign.CENTER;
  if (tone === "primary" && spec.disabled !== true) {
    // 薄荷绿主按钮文字加 2px 深墨描边，提升 17-21px 标签的可读性（#E9FFF5 on #2B9278 未描边 3.66:1）。
    label.enableOutline = true;
    label.outlineColor = shopColor("inkPanel");
    label.outlineWidth = 2;
  }
  if (spec.disabled !== true && spec.onClick !== undefined) {
    node.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
      event.propagationStopped = true;
      spec.onClick?.();
    });
  }
  return node;
}

export function buttonLabel(node: Node): Label | null {
  return node.getChildByName("Label")?.getComponent(Label) ?? null;
}

/** 简单像素购物篮（空购物车/空态用；Graphics 轴对齐矩形，不新增 PNG 素材）。 */
export function addShopBasketIcon(parent: Node, x: number, y: number, scale = 1): Node {
  const node = new Node("BasketIcon");
  node.layer = parent.layer;
  node.parent = parent;
  node.addComponent(UITransform).setContentSize(48 * scale, 36 * scale);
  node.setPosition(x, y, 0);
  const g = node.addComponent(Graphics);
  const cell = 4 * scale;
  const rect = (cx: number, cy: number, w: number, h: number, color: Color): void => {
    g.fillColor = color;
    g.rect(cx * cell, cy * cell, w * cell, h * cell);
    g.fill();
  };
  const wood = shopColor("woodStroke");
  const gold = shopColor("goldText");
  const ink = shopColor("inkPanel");
  // 提手
  rect(-3, 4, 1, 2, wood);
  rect(-2, 5, 4, 1, wood);
  rect(2, 4, 1, 2, wood);
  // 篮身（上宽下窄 3 阶像素）
  rect(-6, 1, 12, 2, gold);
  rect(-5, -1, 10, 2, gold);
  rect(-4, -3, 8, 2, gold);
  // 篮纹
  rect(-4, 0, 1, 3, ink);
  rect(-1, 0, 1, 3, ink);
  rect(2, 0, 1, 3, ink);
  return node;
}

/** 简单像素木箱（空/满态提示图标）。 */
export function addShopCrateIcon(parent: Node, x: number, y: number, scale = 1): Node {
  const node = new Node("CrateIcon");
  node.layer = parent.layer;
  node.parent = parent;
  node.addComponent(UITransform).setContentSize(40 * scale, 34 * scale);
  node.setPosition(x, y, 0);
  const g = node.addComponent(Graphics);
  const cell = 4 * scale;
  const rect = (cx: number, cy: number, w: number, h: number, color: Color): void => {
    g.fillColor = color;
    g.rect(cx * cell, cy * cell, w * cell, h * cell);
    g.fill();
  };
  const wood = shopColor("woodStroke");
  const gold = shopColor("goldText");
  const ink = shopColor("inkPanel");
  const dark = shopColor("woodButton");
  rect(-5, 2, 10, 1, wood);
  rect(-5, -3, 10, 1, wood);
  rect(-5, -1, 1, 2, wood);
  rect(4, -1, 1, 2, wood);
  rect(-4, -2, 8, 4, dark);
  rect(-4, 2, 1, 3, wood);
  rect(-1, 2, 2, 3, wood);
  rect(3, 2, 1, 3, wood);
  rect(-2, -1, 4, 2, gold);
  rect(-1, 0, 2, 1, ink);
  return node;
}

export function addShopDivider(parent: Node, name: string, x: number, y: number, width: number, color: Color, height = 2): Node {
  return addShopBox(parent, name, shopBox(x, y, width, height), { fill: color, radius: 0 });
}

export interface ShopScrollSpec {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly contentHeight: number;
  readonly contentWidth?: number;
  readonly initialOffset?: number;
  readonly scrollbar?: boolean;
  readonly onScroll?: (offset: number) => void;
}

export interface ShopScrollHandle {
  readonly view: Node;
  readonly content: Node;
  readonly scrollable: boolean;
  getOffset(): number;
  setOffset(offset: number): number;
  setContentHeight(contentHeight: number): void;
  contentTop(): number;
}

/**
 * 内部滚动区域：Mask(GRAPHICS_RECT) 裁切 + content 节点纵向平移 + 右侧细滚动条。
 * 支持触摸/鼠标拖拽与滚轮；拖拽超过 8px 时在捕获阶段拦截 TOUCH_END，避免拖动误触发行点击。
 * 不依赖 ScrollView 的惯性/弹性，避免 H5 与微信手感差异；全部裁切严格限制在视口内。
 */
export function addShopScrollArea(parent: Node, spec: ShopScrollSpec): ShopScrollHandle {
  const layer = parent.layer;
  const view = new Node(spec.name);
  view.layer = layer;
  view.parent = parent;
  view.addComponent(UITransform).setContentSize(spec.width, spec.height);
  view.setPosition(spec.x, spec.y, 0);
  const mask = view.addComponent(Mask);
  mask.type = Mask.Type.GRAPHICS_RECT;

  const contentWidth = spec.contentWidth ?? spec.width;
  let contentHeight = Math.max(spec.height, spec.contentHeight);
  const content = new Node("ScrollContent");
  content.layer = layer;
  content.parent = view;
  content.addComponent(UITransform).setContentSize(contentWidth, contentHeight);

  const scrollbarNode = new Node("Scrollbar");
  scrollbarNode.layer = layer;
  scrollbarNode.parent = view;
  const bar = scrollbarNode.addComponent(Graphics);
  const showBar = spec.scrollbar !== false;

  let offset = 0;
  let dragging = false;
  let dragStartY = 0;
  let dragStartOffset = 0;

  const clampOffset = (value: number): number => {
    const max = Math.max(0, contentHeight - spec.height);
    return Math.max(0, Math.min(max, Number.isFinite(value) ? value : 0));
  };

  const drawScrollbar = (): void => {
    bar.clear();
    if (!showBar) return;
    const max = contentHeight - spec.height;
    if (max <= 0.5) return;
    const trackX = spec.width / 2 - 7;
    const trackHeight = spec.height - 8;
    bar.fillColor = shopColor("mutedText", 46);
    bar.roundRect(trackX - 2, -spec.height / 2 + 4, 4, trackHeight, 2);
    bar.fill();
    const thumbHeight = Math.max(24, trackHeight * (spec.height / contentHeight));
    const travel = Math.max(0, trackHeight - thumbHeight);
    const thumbTop = spec.height / 2 - 4 - travel * (offset / max);
    bar.fillColor = shopColor("goldText", 190);
    bar.roundRect(trackX - 2, thumbTop - thumbHeight, 4, thumbHeight, 2);
    bar.fill();
  };

  const layout = (): void => {
    offset = clampOffset(offset);
    // TASK-016：offset=0 在顶部，offset 增大代表向下查看后续条目，content 必须向上移动。
    // 旧实现写成 `- offset`，会让内容随滚动下移：顶部出现空白，末条永远滚不进来。
    content.setPosition(0, spec.height / 2 - contentHeight / 2 + offset, 0);
    drawScrollbar();
  };

  const applyOffset = (next: number, notify: boolean): void => {
    const clamped = clampOffset(next);
    if (clamped === offset) return;
    offset = clamped;
    layout();
    if (notify) spec.onScroll?.(offset);
  };

  view.on(Node.EventType.TOUCH_START, (event: EventTouch) => {
    dragStartY = event.getUILocation().y;
    dragStartOffset = offset;
    dragging = false;
  }, undefined, true);
  view.on(Node.EventType.TOUCH_MOVE, (event: EventTouch) => {
    if (contentHeight - spec.height <= 0.5) return;
    const dy = event.getUILocation().y - dragStartY;
    if (!dragging && Math.abs(dy) > 8) dragging = true;
    if (dragging) {
      event.propagationStopped = true;
      applyOffset(dragStartOffset + dy, true);
    }
  }, undefined, true);
  const finishDrag = (event: EventTouch): void => {
    if (dragging) event.propagationStopped = true;
    dragging = false;
  };
  view.on(Node.EventType.TOUCH_END, finishDrag, undefined, true);
  view.on(Node.EventType.TOUCH_CANCEL, finishDrag, undefined, true);
  view.on(Node.EventType.MOUSE_WHEEL, (event: EventMouse) => {
    if (contentHeight - spec.height <= 0.5) return;
    const delta = -event.getScrollY() * 0.12;
    if (delta === 0) return;
    event.propagationStopped = true;
    applyOffset(offset + delta, true);
  }, undefined, true);

  contentHeight = Math.max(spec.height, spec.contentHeight);
  offset = clampOffset(spec.initialOffset ?? 0);
  layout();

  return {
    view,
    content,
    get scrollable(): boolean { return contentHeight - spec.height > 0.5; },
    getOffset: () => offset,
    setOffset: (next: number): number => {
      applyOffset(next, false);
      return offset;
    },
    setContentHeight: (next: number): void => {
      contentHeight = Math.max(spec.height, next);
      const ui = content.getComponent(UITransform);
      if (ui !== null) ui.setContentSize(contentWidth, contentHeight);
      layout();
    },
    contentTop: () => contentHeight,
  };
}

/** 预检商品图标是否可用（用于决定行内名称 x+54 或回退 x+14，避免图标缺失时留空白）。 */
export function shopProductIconAvailable(itemId: string): boolean {
  return (PixelArtLibrary.getCurrent()?.getProductIcon(itemId) ?? null) !== null;
}

/** 只读进度条，拖动数量时原地重绘，避免重建触摸节点。 */
export function addShopMeter(parent: Node, name: string, box: Box, current: number, limit: number, added = 0, color = shopColor("mintStroke")) {
  const node = addShopBox(parent, name, box);
  const g = node.getComponent(Graphics)!;
  const draw = (value: number, capacity: number, extra = 0): void => {
    const widths = purchaseStockBarWidths(box.width, value, extra, capacity);
    g.clear();
    const segment = (start: number, width: number, tint: Color, joined = false): void => {
      if (width <= 0) return;
      g.fillColor = tint;
      const x = start - box.width / 2;
      const end = x + width;
      const h = box.height / 2;
      const radius = Math.min(width / 2, box.height / 3);
      const left = start === 0 ? radius : 0;
      const right = joined ? 0 : radius;
      g.moveTo(x + left, -h);
      g.lineTo(end - right, -h);
      if (right) g.quadraticCurveTo(end, -h, end, -h + right);
      g.lineTo(end, h - right);
      if (right) g.quadraticCurveTo(end, h, end - right, h);
      g.lineTo(x + left, h);
      if (left) g.quadraticCurveTo(x, h, x, h - left);
      g.lineTo(x, -h + left);
      if (left) g.quadraticCurveTo(x, -h, x + left, -h);
      g.close();
      g.fill();
    };
    segment(0, box.width, shopColor("panelStroke"));
    segment(0, widths.currentWidth, color, widths.addedWidth > 0);
    segment(widths.currentWidth, widths.addedWidth, shopColor("goldText"));
  };
  draw(current, limit, added);
  return draw;
}
