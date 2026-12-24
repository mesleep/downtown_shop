/**
 * TASK-009G 商店 UI 主题 token（纯 TypeScript，不依赖 cc；可单测）。
 *
 * 架构师 2026-12-24 19:26 规格：沿用 pixel-v1 暖木底板，统一替换 ShopView 旧 navy/cyan/酒红 token：
 *   INK_PANEL #173044 · INK_ROW #203D4B · WOOD_BUTTON #704725 · WOOD_STROKE #D7A866
 *   GOLD_TEXT #F1C96D · MINT_ACTION #2B9278 · CORAL_STATUS #E98C78 · MUTED_TEXT #B9C8C6
 * 商品行不得整行酒红/珊瑚：缺货只用左 4px CORAL 状态条 + 名称后 [缺货] + 少量珊瑚文字；
 * 选中行 = #5C4B2D 深木底 + 金色描边。滑条 = INK_PANEL 轨道 12px + 金/薄荷已选 + 28px 暖白旋钮。
 */
export const SHOP_TOKEN_HEX = {
  inkPanel: "#173044",
  inkRow: "#203D4B",
  woodButton: "#704725",
  woodStroke: "#D7A866",
  goldText: "#F1C96D",
  mintAction: "#2B9278",
  coralStatus: "#E98C78",
  mutedText: "#B9C8C6",
  // 选中深木底 (#5C4B2D) 上的珊瑚文字提亮（对比度 5.36:1；普通底仍用 CORAL_STATUS 4.64:1）
  coralOnSelectedRow: "#FFC0AC",
  // —— 由架构师 token 派生的配套色（同一暖木/深青/金色系，不引入新色相）——
  selectedRow: "#5C4B2D",
  cream: "#F4E7C7",
  warmWhite: "#FFF9EC",
  disabledKnob: "#778187",
  woodButtonHover: "#84582E",
  panelStroke: "#3A5A66",
  rowStroke: "#31505E",
  mintStroke: "#74CDB0",
  mintText: "#E9FFF5",
  woodText: "#FFF1D6",
  trackInk: "#173044",
  dropShadow: "#0E1C26",
} as const;

export type ShopColorToken = keyof typeof SHOP_TOKEN_HEX;

export type RgbaTuple = readonly [number, number, number, number];

/** 十六进制 #RRGGBB → RGBA 元组（alpha 0..255）。非法返回不透明黑，避免绘制崩溃。 */
export function hexToRgba(hex: string, alpha = 255): RgbaTuple {
  const match = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (match === null) return [0, 0, 0, Math.max(0, Math.min(255, Math.round(alpha)))];
  const value = parseInt(match[1] as string, 16);
  return [
    (value >> 16) & 0xff,
    (value >> 8) & 0xff,
    value & 0xff,
    Math.max(0, Math.min(255, Math.round(Number.isFinite(alpha) ? alpha : 255))),
  ];
}

export function shopRgba(token: ShopColorToken, alpha = 255): RgbaTuple {
  return hexToRgba(SHOP_TOKEN_HEX[token], alpha);
}

/** 滑条统一规格（采购/补货/定价共用；几何在 ShopLayout.shopSliderGeometry）。 */
export const SHOP_SLIDER_TOKENS = {
  trackHeight: 12,
  knobDiameter: 28,
  knobBorderWidth: 2,
  disabledKnobAlphaBps: 55, // 55%（0..100）；alpha = 255 * 0.55
  track: "inkPanel",
  fill: "goldText",
  mintFill: "mintAction",
  knob: "cream",
  knobBorder: "woodStroke",
  disabledKnob: "disabledKnob",
  disabledTrack: "panelStroke",
} as const;

export type ShopSliderTone = "gold" | "mint";

/** 按钮 tone：primary=薄荷绿主操作；wood=暖木次操作；ghost=深青辅助；link=文字链接。 */
export type ShopButtonTone = "primary" | "wood" | "ghost" | "link";

export interface ShopButtonPalette {
  readonly fill: string;
  readonly stroke: string;
  readonly text: string;
}

export const SHOP_BUTTON_TONES: Readonly<Record<ShopButtonTone, ShopButtonPalette>> = {
  primary: { fill: SHOP_TOKEN_HEX.mintAction, stroke: SHOP_TOKEN_HEX.mintStroke, text: SHOP_TOKEN_HEX.mintText },
  wood: { fill: SHOP_TOKEN_HEX.woodButton, stroke: SHOP_TOKEN_HEX.woodStroke, text: SHOP_TOKEN_HEX.woodText },
  ghost: { fill: SHOP_TOKEN_HEX.inkPanel, stroke: SHOP_TOKEN_HEX.panelStroke, text: SHOP_TOKEN_HEX.cream },
  link: { fill: "#00000000", stroke: "#00000000", text: SHOP_TOKEN_HEX.goldText },
};

/** 字号规范（px），统一 Shop 三个主页面。 */
export const SHOP_FONTS = {
  page: 30,
  section: 20,
  summary: 17,
  rowName: 16,
  rowValue: 14,
  filter: 16,
  filterCompact: 15,
  category: 16,
  cartTitle: 17,
  cartRow: 15,
  cartNameCompact: 14,
  drawerInfo: 16,
  drawerInfoCompact: 14,
  detailTitle: 21,
  detailTitleCompact: 18,
  detailBody: 15,
  detailBodyCompact: 13,
  detailNote: 14,
  detailNoteCompact: 12,
  button: 17,
  buttonLarge: 21,
  buttonCompact: 15,
  hint: 15,
  hintCompact: 13,
} as const;

/** 统一行配色：缺货行绝不整行填充珊瑚/酒红；只用 strip + 珊瑚状态文字。 */
export interface ShopRowStyle {
  readonly fill: string;
  readonly stroke: string;
  readonly strip: string | null;
  readonly nameColor: string;
  readonly valueColor: string;
  readonly statusColor: string;
  readonly statsColor: string;
}

export type ShopStockVisual = "out" | "low" | "sufficient" | "full";

export function resolveShopRowStyle(stock: ShopStockVisual | undefined, selected: boolean): ShopRowStyle {
  const out = stock === "out";
  return {
    fill: selected ? SHOP_TOKEN_HEX.selectedRow : SHOP_TOKEN_HEX.inkRow,
    stroke: selected ? SHOP_TOKEN_HEX.woodStroke : SHOP_TOKEN_HEX.rowStroke,
    strip: out ? SHOP_TOKEN_HEX.coralStatus : null,
    nameColor: selected ? SHOP_TOKEN_HEX.warmWhite : SHOP_TOKEN_HEX.cream,
    valueColor: selected ? SHOP_TOKEN_HEX.goldText : SHOP_TOKEN_HEX.warmWhite,
    statusColor: out
      ? (selected ? SHOP_TOKEN_HEX.coralOnSelectedRow : SHOP_TOKEN_HEX.coralStatus)
      : stock === "low" ? SHOP_TOKEN_HEX.goldText : SHOP_TOKEN_HEX.mutedText,
    statsColor: selected ? SHOP_TOKEN_HEX.goldText : SHOP_TOKEN_HEX.mutedText,
  };
}

/** 状态标签文案：缺货=coral；库存不足=gold；其余不显示标签（减少每行噪声）。 */
export function shopRowStatusTag(stock: ShopStockVisual | undefined): string | null {
  if (stock === "out") return "缺货";
  if (stock === "low") return "库存不足";
  return null;
}

/** WCAG 2.x 相对亮度对比度（仅测试/复核用，不参与运行时绘制）。 */
export function contrastRatio(hexA: string, hexB: string): number {
  const luminance = (hex: string): number => {
    const [r, g, b] = hexToRgba(hex);
    const channel = (value: number): number => {
      const normalized = value / 255;
      return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  };
  const a = luminance(hexA);
  const b = luminance(hexB);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}
