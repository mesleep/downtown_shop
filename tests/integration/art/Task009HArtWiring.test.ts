import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { alphaAt, cellPixelKey, decodeRgbaPng } from "./pngTestUtils";

const ROOT = resolve(__dirname, "../../..");
const SHEET = resolve(ROOT, "assets/resources/art/ui/customer_status_icons.png");

function source(relativePath: string): string {
  return readFileSync(resolve(ROOT, relativePath), "utf8");
}
/** 去掉注释，避免源码扫描被说明文字误命中。 */
function code(relativePath: string): string {
  return source(relativePath).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

describe("TASK-009H 顾客状态图标资源与接线（192×24、8 格 24×24、无文字）", () => {
  it("正式 sheet：192×24 RGBA、8 格每格 24×24 非空、透明底、8 格互异", () => {
    expect(existsSync(SHEET)).toBe(true);
    const image = decodeRgbaPng(SHEET);
    expect(image.width).toBe(192);
    expect(image.height).toBe(24);
    const keys: string[] = [];
    for (let cell = 0; cell < 8; cell += 1) {
      let opaque = 0;
      let transparent = 0;
      for (let y = 0; y < 24; y += 1) {
        for (let x = 0; x < 24; x += 1) {
          const alpha = alphaAt(image, cell * 24 + x, y);
          if (alpha > 200) opaque += 1;
          if (alpha === 0) transparent += 1;
        }
      }
      expect(opaque, `cell ${cell} 实心像素`).toBeGreaterThanOrEqual(120);
      expect(transparent, `cell ${cell} 透明背景`).toBeGreaterThanOrEqual(40);
      expect(alphaAt(image, cell * 24, 0)).toBe(0);
      keys.push(cellPixelKey(image, cell * 24, 0, 24, 24));
    }
    expect(new Set(keys).size).toBe(8);
  });

  it("PixelArtLibrary：图集入加载清单、按 24×24 精确切格、Nearest、越界/缺图返回 null", () => {
    const lib = code("assets/scripts/presentation/art/PixelArtLibrary.ts");
    expect(lib).toContain('export const PIXEL_ART_CUSTOMER_STATUS_SHEET_PATH = "art/ui/customer_status_icons";');
    expect(lib).toContain("export const CUSTOMER_STATUS_ICON_CELL_SIZE = 24;");
    expect(lib).toContain("export const CUSTOMER_STATUS_ICON_COLUMNS = 8;");
    expect(lib).toContain("PIXEL_ART_CUSTOMER_STATUS_SHEET_PATH,");
    expect(lib).toContain("public getCustomerStatusIcon(cellIndex: number): SpriteFrame | null");
    expect(lib).toContain("this.sliceCell(base, index * CUSTOMER_STATUS_ICON_CELL_SIZE, 0, CUSTOMER_STATUS_ICON_CELL_SIZE, CUSTOMER_STATUS_ICON_CELL_SIZE)");
    expect(lib).toContain("if (index < 0 || index >= CUSTOMER_STATUS_ICON_COLUMNS) return null;");
    // 切片复用统一 Nearest / 非 packable 的 sliceCell。
    expect(lib).toContain("applyNearestFilter(cell)");
    expect(lib).toContain("cell.packable = false;");
  });

  it("CustomerWorldView / CustomerStatusMarker：无文字 Label；头顶 86px、24×24 图标、淡入+上浮+离店漂移、独立标签层", () => {
    const customer = code("assets/scripts/presentation/customer/CustomerWorldView.ts");
    expect(customer).not.toContain("Label");
    expect(customer).not.toContain("STATUS_LABEL");
    expect(customer).not.toContain("STATUS_COLOR");
    expect(customer).toContain("private readonly markers = new Map<string, CustomerStatusMarker>();");
    expect(customer).toContain("this.markers.get(customer.id)?.sync(customer.status, step.x, step.y, deltaSeconds)");
    expect(customer).toContain("marker.destroy()");
    const marker = code("assets/scripts/presentation/customer/CustomerStatusMarker.ts");
    expect(marker).not.toMatch(/\bLabel\b/);
    expect(marker).not.toContain("addComponent(Label)");
    expect(marker).toContain('export const CUSTOMER_STATUS_MARKER_NODE_PREFIX = "CustomerLabel_";');
    expect(marker).toContain("this.prototypeHeight === undefined ? CUSTOMER_STATUS_ICON_ABOVE_HEAD_PX : this.prototypeHeight + 16");
    expect(marker).toContain("footY + height + pose.offsetY");
    expect(marker).toContain("this.art?.getCustomerStatusIcon(pose.cellIndex)");
    expect(marker).toContain("footX + pose.offsetX");
    expect(marker).toContain("this.icon.spriteFrame = frame;");
    expect(marker).toContain("this.shadow.spriteFrame = frame;");
    expect(marker).toContain("this.node.active = false;");
    const view = code("assets/scripts/presentation/customer/CustomerStatusIconView.ts");
    expect(view).toContain("CUSTOMER_STATUS_ICON_ABOVE_HEAD_PX = 86");
    expect(view).toContain("CUSTOMER_STATUS_ICON_FADE_IN_SECONDS = 0.12");
    expect(view).toContain("CUSTOMER_STATUS_ICON_RISE_PX = 2");
    expect(view).toContain("CUSTOMER_STATUS_ICON_LEAVING_DRIFT_PX = 3");
    expect(view).not.toContain("Math.random");
  });

  it("顾客状态映射：8 状态 8 唯一格；queued=5(两人排队)/leaving=6(门)/walking_to_queue=7(小票金币)，避免错配", () => {
    const view = source("assets/scripts/presentation/customer/CustomerStatusIconView.ts");
    expect(view).toContain("queued: 5,");
    expect(view).toContain("leaving: 6,");
    expect(view).toContain("walking_to_queue: 7,");
    for (const status of ["walking_to_browse: 0", "browsing: 1", "walking_to_shelf: 2", "selecting: 3", "waiting_for_queue: 4"]) {
      expect(view).toContain(status);
    }
  });
});

describe("TASK-009H 收银进度条/收款反馈接线（只读服务视图，不改领域/存档）", () => {
  it("GameBootstrap：场景初始化创建进度条/追踪器/收款视图（baseline=completedCount）；每帧同步；暂停冻结；销毁清理", () => {
    const bootstrap = code("assets/scripts/bootstrap/GameBootstrap.ts");
    expect(bootstrap).toContain('import { CheckoutProgressView } from "../presentation/checkout/CheckoutProgressView";');
    expect(bootstrap).toContain('import { CheckoutCashFeedbackView } from "../presentation/checkout/CheckoutCashFeedbackView";');
    expect(bootstrap).toContain('import { CheckoutPresentationTracker } from "../presentation/checkout/CheckoutPresentationTracker";');
    expect(bootstrap).toContain("const checkoutBaseline = runtime.checkoutService.getView().completedCount;");
    expect(bootstrap).toContain("new CheckoutProgressView(worldView.root, region, checkoutBaseline)");
    expect(bootstrap).toContain("new CheckoutPresentationTracker(checkoutBaseline)");
    expect(bootstrap).toContain("new CheckoutCashFeedbackView(");
    expect(bootstrap).toContain("() => debugView.getCashFeedbackAnchors()");
    expect(bootstrap).toContain("this.syncCheckoutPresentation(deltaTime, false);");
    expect(bootstrap).toContain("this.syncCheckoutPresentation(0, true);");
    expect(bootstrap).toContain("this.checkoutPresentationTracker?.observe(view, runtime.checkoutService.getLastResult()) ?? null");
    expect(bootstrap).toContain("if (completion !== null) this.checkoutCashFeedbackView?.play(completion.revenueCents);");
    expect(bootstrap).toContain("this.checkoutProgressView?.destroy();");
    expect(bootstrap).toContain("this.checkoutCashFeedbackView?.destroy();");
    expect(bootstrap).toContain("this.checkoutPresentationTracker = null;");
    // 场景/读档进入用当前已完成笔数建立基线，重进不会重播上次收款。
    expect(bootstrap).toContain("this.checkoutPresentationTracker = new CheckoutPresentationTracker(checkoutBaseline);");
  });

  it("进度条只读 CheckoutServiceView；锚点/色值/尺寸按规格，挂在世界层最上且不碰 HUD 领域", () => {
    const model = code("assets/scripts/presentation/checkout/CheckoutProgressModel.ts");
    expect(model).toContain("readonly busy: boolean;");
    expect(model).toContain("readonly progressBps: number;");
    expect(model).toContain("readonly completedCount: number;");
    expect(model).toContain("CHECKOUT_PROGRESS_OUTER_WIDTH = 124");
    expect(model).toContain("CHECKOUT_PROGRESS_OUTER_HEIGHT = 16");
    expect(model).toContain("CHECKOUT_PROGRESS_TRACK_WIDTH = 112");
    expect(model).toContain("CHECKOUT_PROGRESS_TRACK_HEIGHT = 10");
    expect(model).toContain("CHECKOUT_PROGRESS_TRACK = 0x173044");
    expect(model).toContain("CHECKOUT_PROGRESS_TEAL = 0x42b99a");
    expect(model).toContain("CHECKOUT_PROGRESS_GOLD = 0xf1c96d");
    expect(model).toContain("CHECKOUT_PROGRESS_COMPLETION_HOLD_SECONDS = 0.18");
    expect(model).toContain("CHECKOUT_PROGRESS_COUNTER_TOP_INSET_PX = 20");
    expect(model).toContain("CHECKOUT_PROGRESS_SMOOTHING_PER_SECOND = 18");
    expect(model).toContain('region.obstacles.find((obstacle) => obstacle.kind === "counter")');
    expect(model).not.toContain("ShopEconomy");
    expect(model).not.toContain("wallet");
    expect(model).not.toContain("Math.random");
    const view = code("assets/scripts/presentation/checkout/CheckoutProgressView.ts");
    expect(view).toContain('new Node("CheckoutProgressView")');
    // TASK-009L：视图把可选的连续进度一并交给动画；旧调用不传时仍走 progressBps 兼容路径。
    expect(view).toContain("progressBps: view.progressBps,");
    expect(view).toContain("continuousProgress,");
    expect(view).toContain("const pose = this.animation.sync({");
    // 只画轴对齐硬边矩形（Graphics.rect+fill），沿用像素风。
    expect(view).toContain("g.rect(model.outer.x, model.outer.y, model.outer.width, model.outer.height)");
    expect(view).toContain("g.rect(model.track.x, model.track.y, model.fillWidth, model.track.height)");
    expect(view).not.toContain("roundRect");
    expect(view).not.toContain("circle(");
    expect(view).not.toContain("Label");
  });

  it("收款反馈：只由成交 completedCount/revenueCents 触发；HUD 金额处 +¥/金币/光晕/轻弹；不比较钱包差", () => {
    const cash = code("assets/scripts/presentation/checkout/CheckoutCashFeedbackView.ts");
    expect(cash).toContain("formatCashFeedbackAmount(revenueCents)");
    expect(cash).toContain("evaluateCashFeedback(this.elapsedSeconds)");
    expect(cash).toContain("CASH_FEEDBACK_START_OFFSET_Y + pose.risePx");
    expect(cash).toContain("node.setSiblingIndex(1)");
    // 文字最后创建（在金币之上）；金币使用更低起点，不压金额文字。
    expect(cash.indexOf("this.createGlow(anchors);")).toBeLessThan(cash.indexOf("this.createCoins(anchors);"));
    expect(cash.indexOf("this.createCoins(anchors);")).toBeLessThan(cash.indexOf("this.createText(text, anchors);"));
    expect(cash).toContain("CASH_FEEDBACK_COIN_BASE_OFFSET_Y + coin.dy");
    expect(cash).toContain('this.art?.getIcon("icon_money")');
    expect(cash).toContain("setScale(scale, scale, 1)");
    expect(cash).toContain("setScale(1, 1, 1)");
    expect(cash).not.toContain("Wallet");
    expect(cash).not.toContain("ShopEconomy");
    expect(cash).not.toContain("Math.random");
    const model = code("assets/scripts/presentation/checkout/CashFeedbackModel.ts");
    expect(model).toContain("CASH_FEEDBACK_DURATION_SECONDS = 0.7");
    expect(model).toContain("CASH_FEEDBACK_RISE_PX = 28");
    expect(model).toContain("CASH_FEEDBACK_LABEL_PULSE_SECONDS = 0.14");
    expect(model).toContain("CASH_FEEDBACK_GLOW_SECONDS = 0.22");
    expect(model).not.toContain("Math.random");
    expect(model).not.toContain("wallet");
    const debug = code("assets/scripts/presentation/debug/ClockDebugView.ts");
    expect(debug).toContain("public getCashFeedbackAnchors(): CheckoutCashFeedbackAnchors | null");
    expect(debug).toContain("amount: { x: label.node.position.x, y: label.node.position.y }");
    expect(debug).toContain("labelNode: label.node");
    const tracker = code("assets/scripts/presentation/checkout/CheckoutPresentationTracker.ts");
    expect(tracker).not.toContain("wallet");
    expect(tracker).not.toContain("getWalletBalanceCents");
    expect(tracker).not.toContain("ShopEconomy");
    expect(tracker).toContain("if (view.busy) return null;");
    expect(tracker).toContain("if (!Number.isFinite(view.completedCount) || view.completedCount <= this.lastHandledCompletedCount) return null;");
    expect(tracker).toContain("lastResult: CheckoutServiceResult | null");
    expect(tracker).toContain("this.lastHandledCompletedCount = view.completedCount;");
    expect(tracker).toContain("result.revenueCents");
  });
});
