import { Color, EventTouch, Graphics, Node, UITransform, Vec3 } from "cc";
import { SHOP_SLIDER_TOKENS, type ShopSliderTone } from "../shop/ShopThemeTokens";
import { type Box, shopSliderGeometry } from "../shop/ShopLayout";
import { shopColor } from "../shop/ShopUiPrimitives";

export interface ShopSliderSpec {
  readonly name?: string;
  /** 中心坐标 + 宽度；height 为触摸命中高度（视觉轨道始终居中）。 */
  readonly box: Box;
  readonly value: number;
  readonly tone?: ShopSliderTone;
  readonly disabled?: boolean;
  /** 辅助细滑条（编辑抽屉）：轨道 10px、旋钮 16px；主滑条保持统一 12px / 28px。 */
  readonly auxiliary?: boolean;
  /** 兼容旧 ModalController.addSlider 的显式填充/描边（采购/补货/定价新 UI 不传，走 token）。 */
  readonly fill?: Color;
  readonly stroke?: Color;
  readonly onInput: (fraction: number) => void;
  readonly onCommit?: () => void;
}

/**
 * TASK-009G 统一滑条（采购数量 / 补货数量 / 零售价共用）：
 * - 轨道 12px：INK_PANEL；已选轨道 GOLD_TEXT 或 MINT_ACTION；
 * - 旋钮：暖白 #F4E7C7 直径 28px + 2px 金描边 WOOD_STROKE；
 * - 禁用：旋钮 #778187 55% 透明，无触摸监听，不触发 onInput/onCommit。
 * 保留旧滑条语义：按下/拖动即 onInput(fraction)，松手 onCommit；fraction ∈ [0,1] 由控制器换算数量/价格。
 */
export function addShopSlider(parent: Node, spec: ShopSliderSpec): Node {
  const node = new Node(spec.name ?? "ShopSlider");
  node.layer = parent.layer;
  node.parent = parent;
  const hitHeight = Math.max(spec.auxiliary === true ? 24 : 44, spec.box.height);
  node.addComponent(UITransform).setContentSize(spec.box.width, hitHeight);
  node.setPosition(spec.box.x, spec.box.y, 0);
  const graphics = node.addComponent(Graphics);
  const half = spec.box.width / 2;
  const disabled = spec.disabled === true;
  const auxiliary = spec.auxiliary === true;
  const trackHeight = auxiliary ? 10 : SHOP_SLIDER_TOKENS.trackHeight;
  const knobDiameter = auxiliary ? 16 : SHOP_SLIDER_TOKENS.knobDiameter;
  const fillColor = disabled
    ? shopColor("mutedText", 90)
    : (spec.fill ?? shopColor(spec.tone === "mint" ? "mintAction" : "goldText"));
  const knobFill = disabled ? shopColor("disabledKnob", 140) : (auxiliary ? shopColor("cream") : spec.stroke ?? shopColor("cream"));
  const knobStroke = disabled ? shopColor("mutedText", 110) : shopColor("woodStroke");
  const trackColor = disabled ? shopColor("panelStroke", 180) : spec.fill === undefined ? shopColor("inkPanel") : spec.fill;

  const geometry = (fraction: number): ReturnType<typeof shopSliderGeometry> =>
    shopSliderGeometry(spec.box.width, fraction, { disabled, trackHeight });
  const scaledKnob = (fraction: number): number => {
    const g = geometry(fraction);
    if (!auxiliary) return g.knobX;
    const radius = half - knobDiameter / 2;
    return -half + knobDiameter / 2 + g.fraction * Math.max(0, 2 * radius);
  };

  const draw = (fraction: number): void => {
    const g = geometry(fraction);
    const knobX = scaledKnob(fraction);
    const radius = knobDiameter / 2;
    graphics.clear();
    // 轨道（lozenge）
    graphics.fillColor = trackColor;
    graphics.roundRect(-half, -trackHeight / 2, spec.box.width, trackHeight, trackHeight / 2);
    graphics.fill();
    // 已选轨道
    if (!disabled && g.fillEnabled) {
      graphics.fillColor = fillColor;
      const fillWidth = Math.max(trackHeight, 2 * half * g.fraction);
      graphics.roundRect(-half, -trackHeight / 2, fillWidth, trackHeight, trackHeight / 2);
      graphics.fill();
    }
    // 中心刻度小点（12px 以上的主滑条）
    if (!auxiliary) {
      graphics.fillColor = shopColor("mutedText", disabled ? 70 : 120);
      for (const ratio of [0.25, 0.5, 0.75]) {
        graphics.rect(-half + spec.box.width * ratio - 1, -1, 2, 2);
      }
      graphics.fill();
    }
    // 旋钮：金色外描边（2px）+ 暖白/禁用灰填充
    graphics.lineWidth = 2;
    graphics.strokeColor = knobStroke;
    graphics.fillColor = knobFill;
    graphics.circle(knobX, 0, Math.max(2, radius - 1));
    graphics.fill();
    graphics.stroke();
  };
  draw(spec.value);
  if (disabled) return node;

  const applyTouch = (event: EventTouch): void => {
    event.propagationStopped = true;
    const location = event.getUILocation();
    const transform = node.getComponent(UITransform);
    if (transform === null) return;
    const local = transform.convertToNodeSpaceAR(new Vec3(location.x, location.y, 0));
    const fraction = Math.max(0, Math.min(1, (local.x + half) / spec.box.width));
    draw(fraction);
    spec.onInput(fraction);
  };
  node.on(Node.EventType.TOUCH_START, applyTouch);
  node.on(Node.EventType.TOUCH_MOVE, applyTouch);
  const finish = (event: EventTouch): void => {
    event.propagationStopped = true;
    applyTouch(event);
    spec.onCommit?.();
  };
  node.on(Node.EventType.TOUCH_END, finish);
  node.on(Node.EventType.TOUCH_CANCEL, finish);
  return node;
}
