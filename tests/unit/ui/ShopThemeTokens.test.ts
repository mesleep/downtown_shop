import { describe, expect, it } from "vitest";
import {
  SHOP_BUTTON_TONES,
  SHOP_FONTS,
  SHOP_SLIDER_TOKENS,
  SHOP_TOKEN_HEX,
  contrastRatio,
  hexToRgba,
  resolveShopRowStyle,
  shopRowStatusTag,
  shopRgba,
} from "../../../assets/scripts/presentation/shop/ShopThemeTokens";

describe("TASK-009G 统一 Shop 主题 token（架构师 2026-12-24 规格）", () => {
  it("8 个架构师强制 token 逐值一致：INK_PANEL/INK_ROW/WOOD_BUTTON/WOOD_STROKE/GOLD_TEXT/MINT_ACTION/CORAL_STATUS/MUTED_TEXT", () => {
    expect(SHOP_TOKEN_HEX.inkPanel).toBe("#173044");
    expect(SHOP_TOKEN_HEX.inkRow).toBe("#203D4B");
    expect(SHOP_TOKEN_HEX.woodButton).toBe("#704725");
    expect(SHOP_TOKEN_HEX.woodStroke).toBe("#D7A866");
    expect(SHOP_TOKEN_HEX.goldText).toBe("#F1C96D");
    expect(SHOP_TOKEN_HEX.mintAction).toBe("#2B9278");
    expect(SHOP_TOKEN_HEX.coralStatus).toBe("#E98C78");
    expect(SHOP_TOKEN_HEX.mutedText).toBe("#B9C8C6");
    // 架构师指定的补充色：选中行深木底、暖白旋钮、禁用旋钮、暖白文字。
    expect(SHOP_TOKEN_HEX.selectedRow).toBe("#5C4B2D");
    expect(SHOP_TOKEN_HEX.cream).toBe("#F4E7C7");
    expect(SHOP_TOKEN_HEX.disabledKnob).toBe("#778187");
  });

  it("hexToRgba/shopRgba 正确解析并夹取 alpha；非法输入安全返回", () => {
    expect(hexToRgba("#173044")).toEqual([23, 48, 68, 255]);
    expect(hexToRgba("#F1C96D", 128)).toEqual([241, 201, 109, 128]);
    expect(hexToRgba("173044")).toEqual([23, 48, 68, 255]);
    expect(hexToRgba("#173044", 999)).toEqual([23, 48, 68, 255]);
    expect(hexToRgba("#173044", -20)).toEqual([23, 48, 68, 0]);
    expect(hexToRgba("not-a-color", 80)).toEqual([0, 0, 0, 80]);
    expect(shopRgba("goldText", 10)).toEqual([241, 201, 109, 10]);
  });

  it("核心文字对比度：金/暖白/柔和/珊瑚在深青面板与普通行上 >= 4.5:1；选中深木底用提亮珊瑚 >= 4.5:1", () => {
    for (const bg of ["inkPanel", "inkRow"] as const) {
      for (const fg of ["goldText", "cream", "warmWhite", "mutedText", "coralStatus"] as const) {
        expect(contrastRatio(SHOP_TOKEN_HEX[fg], SHOP_TOKEN_HEX[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    for (const fg of ["goldText", "cream", "warmWhite", "mutedText", "goldText"] as const) {
      expect(contrastRatio(SHOP_TOKEN_HEX[fg], SHOP_TOKEN_HEX.selectedRow), `${fg} on selectedRow`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrastRatio(SHOP_TOKEN_HEX.coralOnSelectedRow, SHOP_TOKEN_HEX.selectedRow)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(SHOP_TOKEN_HEX.coralStatus, SHOP_TOKEN_HEX.inkPanel)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(SHOP_TOKEN_HEX.woodText, SHOP_TOKEN_HEX.woodButton)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(SHOP_TOKEN_HEX.goldText, SHOP_TOKEN_HEX.woodButton)).toBeGreaterThanOrEqual(4.5);
  });

  it("缺货行不整行珊瑚/酒红：普通/选中行填色只用 INK_ROW / #5C4B2D；缺货才加 4px 珊瑚条与珊瑚状态色", () => {
    const legacyWine = ["#462026", "#4C331C", "#162B3A", "#1E3440", "#2D2A18"];
    for (const stock of ["out", "low", "sufficient", "full"] as const) {
      for (const selected of [false, true]) {
        const style = resolveShopRowStyle(stock, selected);
        expect(style.fill).toBe(selected ? "#5C4B2D" : "#203D4B");
        expect(legacyWine).not.toContain(style.fill.toLowerCase());
        expect(style.fill).not.toBe(SHOP_TOKEN_HEX.coralStatus);
        expect(style.stroke).toBe(selected ? SHOP_TOKEN_HEX.woodStroke : SHOP_TOKEN_HEX.rowStroke);
        // 缺货状态条只在缺货出现，且固定 4px 宽（渲染处读 style.strip）；其它状态不得有珊瑚条。
        if (stock === "out") {
          expect(style.strip).toBe(SHOP_TOKEN_HEX.coralStatus);
          expect(style.statusColor).toBe(selected ? SHOP_TOKEN_HEX.coralOnSelectedRow : SHOP_TOKEN_HEX.coralStatus);
        } else {
          expect(style.strip).toBeNull();
          expect(style.statusColor).not.toBe(SHOP_TOKEN_HEX.coralStatus);
          expect(style.statusColor).not.toBe(SHOP_TOKEN_HEX.coralOnSelectedRow);
        }
        // 名称永不整行染红。
        expect([SHOP_TOKEN_HEX.cream, SHOP_TOKEN_HEX.warmWhite]).toContain(style.nameColor);
      }
    }
  });

  it("行状态标签：缺货→缺货；库存不足→库存不足；充足/已满→无标签（减少每行噪声）", () => {
    expect(shopRowStatusTag("out")).toBe("缺货");
    expect(shopRowStatusTag("low")).toBe("库存不足");
    expect(shopRowStatusTag("sufficient")).toBeNull();
    expect(shopRowStatusTag("full")).toBeNull();
    expect(shopRowStatusTag(undefined)).toBeNull();
  });

  it("滑条 token：轨道 12px、旋钮 28px、金边 2px、禁用旋钮 #778187 55%、暖白 #F4E7C7", () => {
    expect(SHOP_SLIDER_TOKENS.trackHeight).toBe(12);
    expect(SHOP_SLIDER_TOKENS.knobDiameter).toBe(28);
    expect(SHOP_SLIDER_TOKENS.knobBorderWidth).toBe(2);
    expect(SHOP_SLIDER_TOKENS.disabledKnobAlphaBps).toBe(55);
    expect(SHOP_TOKEN_HEX[SHOP_SLIDER_TOKENS.track]).toBe("#173044");
    expect(SHOP_TOKEN_HEX[SHOP_SLIDER_TOKENS.knob]).toBe("#F4E7C7");
    expect(SHOP_TOKEN_HEX[SHOP_SLIDER_TOKENS.knobBorder]).toBe("#D7A866");
    expect(SHOP_TOKEN_HEX[SHOP_SLIDER_TOKENS.disabledKnob]).toBe("#778187");
    expect([SHOP_TOKEN_HEX.goldText, SHOP_TOKEN_HEX.mintAction]).toContain(SHOP_TOKEN_HEX[SHOP_SLIDER_TOKENS.fill]);
    expect(SHOP_TOKEN_HEX[SHOP_SLIDER_TOKENS.mintFill]).toBe(SHOP_TOKEN_HEX.mintAction);
  });

  it("按钮 tone：主操作=薄荷绿 MINT_ACTION、次操作=暖木 WOOD_BUTTON、辅助=深青 INK_PANEL、link=无底金字", () => {
    expect(SHOP_BUTTON_TONES.primary.fill).toBe("#2B9278");
    expect(SHOP_BUTTON_TONES.primary.stroke).toBe(SHOP_TOKEN_HEX.mintStroke);
    expect(SHOP_BUTTON_TONES.wood.fill).toBe("#704725");
    expect(SHOP_BUTTON_TONES.wood.stroke).toBe("#D7A866");
    expect(SHOP_BUTTON_TONES.ghost.fill).toBe("#173044");
    expect(SHOP_BUTTON_TONES.ghost.stroke).toBe(SHOP_TOKEN_HEX.panelStroke);
    expect(SHOP_BUTTON_TONES.link.fill).toBe("#00000000");
    expect(SHOP_BUTTON_TONES.link.text).toBe("#F1C96D");
  });

  it("字号规范覆盖行 16、数值 14、分类 16、确认 21/17 等；compact 使用更小但可读的字号", () => {
    expect(SHOP_FONTS.rowName).toBe(16);
    expect(SHOP_FONTS.rowValue).toBe(14);
    expect(SHOP_FONTS.filter).toBe(16);
    expect(SHOP_FONTS.detailNote).toBe(14);
    expect(SHOP_FONTS.buttonLarge).toBe(21);
    expect(SHOP_FONTS.filterCompact).toBe(15);
    expect(SHOP_FONTS.detailNoteCompact).toBe(12);
    expect(SHOP_FONTS.detailNoteCompact).toBeLessThan(SHOP_FONTS.detailNote);
    expect(SHOP_FONTS.rowName).toBeGreaterThanOrEqual(14);
  });
});
