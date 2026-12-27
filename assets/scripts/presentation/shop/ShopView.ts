import { Label, Node, view } from "cc";
import type { CameraViewport } from "../../application/world/WorldNavigation";
import { layoutInventoryProductIcon, PRODUCT_ICON_SIZE } from "../art/ProductIconLayout";
import { ModalController } from "../ui/ModalController";
import { formatYuan } from "../ui/MoneyFormat";
import { addPurchaseProductRow, addShelfProductRow } from "./ShopProductRow";
import { addShopCartPanel } from "./ShopCartPanel";
import { addShopEmptyState } from "./ShopEmptyState";
import { addShopChipBar } from "./ShopFilterBar";
import {
  computeShopLayout,
  resolvePurchaseRowMetrics,
  resolveShelfDetailMode,
  SHELF_CATEGORY_FILTERS,
  SHELF_STATUS_FILTERS,
  type Box,
  type ShopLayout,
} from "./ShopLayout";
import { addPurchaseDrawer, type PurchaseDrawerHandle } from "./ShopQuantityEditor";
import { addShelfPriceDetail, addShelfRestockDetail, type ShelfDetailCallbacks } from "./ShopShelfDetailPanel";
import {
  addShopBox,
  addShopButton,
  addShopLabel,
  addShopScrollArea,
  shopColor,
  type ShopScrollHandle,
} from "./ShopUiPrimitives";
import type { FinanceScheduleView, ShelfFilter, ShopUiController } from "./ShopUiController";

// TASK-009G：旧 navy/cyan/酒红常量全部替换为统一 token（见 ShopThemeTokens）。
const TEXT = shopColor("warmWhite");
const MUTED = shopColor("mutedText");
const GOLD = shopColor("goldText");
const GREEN = shopColor("mintStroke");
const ACCENT = shopColor("mintStroke");
const RED = shopColor("coralStatus");
const ROW_FILL = shopColor("inkRow");
const ROW_STROKE = shopColor("rowStroke");
const PRIMARY_FILL = shopColor("mintAction");
const PRIMARY_STROKE = shopColor("mintStroke");
const WARN_FILL = shopColor("woodButton");
const WARN_STROKE = shopColor("woodStroke");
const SELECTED_FILL = shopColor("selectedRow");
const SELECTED_STROKE = shopColor("woodStroke");
const ORANGE = shopColor("coralStatus");
const CREAM = shopColor("cream");

function feedbackColor(kind: "info" | "success" | "error"): ReturnType<typeof shopColor> {
  if (kind === "error") return shopColor("coralStatus");
  if (kind === "success") return shopColor("mintStroke");
  return shopColor("goldText");
}

/**
 * TASK-009G 经营弹窗表现层（重写采购 / 补货 / 定价三页；库存、试营业、正式收银、账单沿用原逻辑换 token）。
 * 只读取 ShopUiController 的视图数据并转发操作；不直接修改钱包、库存、订单、配置或价格。
 * 布局/配色/状态映射全部在纯模块 ShopThemeTokens / ShopLayout，视觉件在 ShopProductRow / ShopCartPanel /
 * ShopQuantityEditor / ShopShelfDetailPanel / ShopEmptyState / ShopFilterBar / ShopSliderControl。
 */
export class ShopView {
  private modal: ModalController | null = null;
  private layout: ShopLayout = computeShopLayout(1280, 720);
  private modalKey = "";
  private lastKind: string | null = null;
  private readonly scroll = { purchaseList: 0, cart: 0, shelfList: 0 };
  private destroyed = false;

  public constructor(
    private readonly parent: Node,
    private readonly viewport: CameraViewport,
    private readonly controller: ShopUiController,
    private readonly onChanged: () => void,
    /** TASK-008E：弹窗头部“存档”入口；由 GameBootstrap 接 openInGameSaveMenu，不经过 ShopUiController。 */
    private readonly onOpenSaveMenu?: () => void,
  ) {}

  public render(): void {
    if (this.destroyed) return;
    const kind = this.controller.getActiveModal();
    if (kind === null) {
      this.modal?.destroy();
      this.modal = null;
      this.modalKey = "";
      this.lastKind = null;
      this.resetScroll();
      return;
    }
    const title = kind === "purchase"
      ? "农贸市场 · 批发采购"
      : kind === "inventory"
        ? "库存管理 · 仓库存货"
        : kind === "shelf"
          ? "货架管理 · 陈列与定价"
          : this.controller.isOfficialCheckout()
            ? this.controller.getCheckoutReportTab() === "bills" ? "收银台 · 经营账单" : "收银台 · 正式营业"
            : "收银台 · 试营业顾客";
    const layout = this.resolveLayout();
    this.layout = layout;
    if (this.lastKind !== kind) {
      this.resetScroll();
      this.lastKind = kind;
    }
    const key = `${this.viewport.width}x${this.viewport.height}:${layout.modal.width}x${layout.modal.height}:${layout.compact ? "c" : "n"}`;
    if (this.modal !== null && this.modalKey !== key) {
      this.modal.destroy();
      this.modal = null;
    }
    if (this.modal === null) {
      this.modal = new ModalController(
        this.parent,
        this.viewport,
        title,
        () => {
          this.controller.closeModal();
          this.afterAction();
        },
        this.onOpenSaveMenu === undefined ? undefined : { label: "存档", onClick: this.onOpenSaveMenu },
        { width: layout.modal.width, height: layout.modal.height, offsetX: layout.modal.offsetX, offsetY: layout.modal.offsetY },
      );
      this.modalKey = key;
    } else {
      this.modal.setTitle(title);
      this.modal.clearBody();
    }
    const root = this.modal.bodyRoot;
    if (this.controller.getNumericEditor() !== null) {
      this.renderNumericEditor(root);
      return;
    }
    if (kind === "purchase") this.renderPurchase(root);
    else if (kind === "inventory") this.renderInventory(root);
    else if (kind === "shelf") this.renderShelf(root);
    else this.renderCheckout(kind);
    if (kind !== "purchase" && kind !== "shelf") this.renderFeedback(kind);
  }

  /**
   * TASK-009G 真视口判定：
   * - 真实 FIXED_WIDTH 短屏（如设计可见高 559）→ 用 559 做 compact 布局（modal 487 / body 311，见单测）。
   * - Cocos 预览在窗口变矮时把 1280×720 画布 CSS 压扁（frame 1280×559 但 viewport 仍 1280×720）：
   *   此时同样进入 compact（行 36 / 分类 30 / 抽屉 56 / footer 52），但保留 720 设计高度以避免二次压缩。
   * - 常规 1280×720 以及 >=640 高的视口 → 标准布局。
   */
  private resolveLayout(): ShopLayout {
    const frame = view.getFrameSize();
    const frameHeight = frame.width > 0 ? (this.viewport.width * frame.height) / frame.width : this.viewport.height;
    const squished = frameHeight < this.viewport.height - 24;
    const compact = frameHeight < 640 || this.viewport.height < 640;
    const height = squished ? this.viewport.height : Math.min(this.viewport.height, frameHeight);
    return computeShopLayout(this.viewport.width, height, compact);
  }

  private resetScroll(): void {
    this.scroll.purchaseList = 0;
    this.scroll.cart = 0;
    this.scroll.shelfList = 0;
  }

  private afterAction(): void {
    this.render();
    this.onChanged();
  }

  private act(action: () => unknown): void {
    action();
    this.afterAction();
  }

  /** 非采购/补货页的反馈行：放在底部 footer 安全区（不再压内容）。 */
  private renderFeedback(kind: string): void {
    const modal = this.modal;
    const feedback = this.controller.getFeedback();
    if (modal === null || feedback === null || kind === "purchase" || kind === "shelf") return;
    addShopLabel(
      modal.bodyRoot, "EconomyFeedback", feedback.message,
      this.layout.compact ? 14 : 17,
      { x: 0, y: this.layout.footer.centerY, width: modal.width - 120, height: 30 },
      feedbackColor(feedback.kind), Label.HorizontalAlign.CENTER,
    );
  }

  // —————————————————————————————— 数字键盘 ——————————————————————————————
  private renderNumericEditor(root: Node): void {
    const modal = this.modal;
    const editor = this.controller.getNumericEditor();
    if (modal === null || editor === null) return;
    const n = this.layout.numericEditor;
    const compact = this.layout.compact;
    addShopLabel(root, "NumericTitle", editor.title, n.titleFont,
      { x: 0, y: n.titleY, width: modal.width - 120, height: 36 }, GOLD, Label.HorizontalAlign.CENTER);
    addShopLabel(root, "NumericHint", editor.hint, n.hintFont,
      { x: 0, y: n.hintY, width: modal.width - 100, height: 28 }, MUTED, Label.HorizontalAlign.CENTER);
    addShopBox(root, "NumericFieldBox", n.field, { fill: shopColor("inkPanel"), stroke: shopColor("woodStroke"), strokeWidth: 2, radius: 10 });
    const field = addShopLabel(root, "NumericField", editor.text || " ", n.fieldFont,
      { x: n.field.x, y: n.field.y, width: n.field.width - 24, height: n.field.height - 8 }, TEXT, Label.HorizontalAlign.CENTER);
    const error = addShopLabel(root, "NumericError", editor.error ?? "", compact ? 14 : 17,
      { x: 0, y: n.errorY, width: modal.width - 100, height: compact ? 18 : 20 }, RED, Label.HorizontalAlign.CENTER);
    const refresh = (): void => {
      const live = this.controller.getNumericEditor();
      if (live === null) return;
      field.string = live.text || " ";
      error.string = live.error ?? "";
    };
    const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "backspace"];
    keys.forEach((key, index) => {
      const box = n.keys[index];
      if (box === undefined) return;
      addShopButton(root, {
        name: `NumericKey_${key}`, box, text: key === "backspace" ? "退格" : key, fontSize: n.keyFont, tone: "ghost",
        onClick: () => { this.controller.inputNumericKey(key); refresh(); },
      });
    });
    addShopButton(root, { name: "NumericClear", box: n.clear, text: "清空", fontSize: compact ? 16 : 19, tone: "ghost",
      onClick: () => { this.controller.inputNumericKey("clear"); refresh(); } });
    addShopButton(root, { name: "NumericCancel", box: n.cancel, text: "取消", fontSize: compact ? 16 : 19, tone: "wood",
      onClick: () => { this.controller.cancelNumericEditor(); this.afterAction(); } });
    addShopButton(root, { name: "NumericConfirm", box: n.confirm, text: "确认输入", fontSize: compact ? 16 : 20, tone: "primary",
      onClick: () => { if (this.controller.confirmNumericEditor()) this.afterAction(); else refresh(); } });
    addShopLabel(root, "NumericRule",
      "统一数字键盘：输入错误留在本层；取消不改草稿；确认后仍须提交/补货/确认定价才改变真实状态。",
      compact ? 12 : 15, { x: 0, y: n.ruleY, width: modal.width - 100, height: compact ? 30 : 36 }, MUTED, Label.HorizontalAlign.CENTER, true);
  }

  // —————————————————————————————— 采购 ——————————————————————————————
  private renderPurchase(root: Node): void {
    const modal = this.modal;
    const view = this.controller.getPurchaseView();
    if (modal === null || view === null) return;
    const layout = this.layout;
    const p = layout.purchase;
    const compact = layout.compact;
    const summaryRightText = (v: NonNullable<ReturnType<ShopUiController["getPurchaseView"]>>): string =>
      compact
        ? `本次合计 ${formatYuan(v.draftTotalCents)}`
        : `本次合计 ${formatYuan(v.draftTotalCents)} · 预计剩余 ${formatYuan(v.projectedBalanceCents)}`;
    // —— 顶部唯一一层摘要 ——
    addShopLabel(root, "PurchaseFunds", `农贸市场 · 可用资金 ${formatYuan(view.walletBalanceCents)}`, compact ? 14 : 17,
      p.summary.left, GREEN, Label.HorizontalAlign.LEFT);
    addShopLabel(root, "PurchaseCapacity", `仓库余量 ${view.warehouseRemainingCapacity} 件`, compact ? 14 : 17,
      p.summary.center, TEXT, Label.HorizontalAlign.CENTER);
    const summaryRight = addShopLabel(root, "PurchaseTotal", summaryRightText(view), compact ? 14 : 17,
      p.summary.right, view.projectedBalanceCents < 0 ? RED : GOLD, Label.HorizontalAlign.RIGHT);

    // —— 分类合并一行 7 项 ——
    const categoryItems: { key: string | null; label: string }[] = [{ key: null, label: "全部" }];
    for (const category of view.categories) {
      categoryItems.push({ key: category.id, label: category.displayName });
      for (const child of category.children) categoryItems.push({ key: child.id, label: child.displayName });
    }
    addShopChipBar(root, categoryItems.slice(0, p.categoryChips.length).map((item, index) => ({
      key: item.key, label: item.label, box: p.categoryChips[index] as Box,
      active: view.selectedCategoryId === item.key,
      onSelect: (key) => { this.scroll.purchaseList = 0; this.act(() => this.controller.setPurchaseCategoryFilter(key)); },
    })), compact ? 15 : 16, "PurchaseCategory");

    // —— 左列：商品列表（TASK-016 行度量：全部 10 项可压缩全显；抽屉/compact 时内部滚动，不穿 footer） ——
    const selectedLine = view.visibleLines.find((line) => line.itemId === view.selectedItemId) ?? null;
    const listBottom = selectedLine === null ? p.list.bottomWithoutDrawer : p.list.bottomWithDrawer;
    const listHeight = Math.max(p.rowHeight, p.list.top - listBottom);
    const listCenterY = (p.list.top + listBottom) / 2;
    if (view.visibleLines.length === 0) {
      addShopLabel(root, "PurchaseListEmpty", "当前分类暂无商品", compact ? 14 : 16,
        { x: p.left.x, y: listCenterY + 10, width: p.left.width - 40, height: 28 }, MUTED, Label.HorizontalAlign.CENTER);
      addShopLabel(root, "PurchaseListEmptyHint", "可切换上方其它分类查看商品", compact ? 12 : 14,
        { x: p.left.x, y: listCenterY - 18, width: p.left.width - 40, height: 24 }, MUTED, Label.HorizontalAlign.CENTER);
    } else {
      const rowMetrics = resolvePurchaseRowMetrics(view.visibleLines.length, listHeight, p.rowHeight, p.rowGap);
      const contentHeight = rowMetrics.contentHeight;
      const listScroll = addShopScrollAreaForPurchase(root, p, listCenterY, listHeight, contentHeight, this.scroll.purchaseList, (offset) => { this.scroll.purchaseList = offset; });
      this.scroll.purchaseList = listScroll.offset;
      const rowWidth = p.left.width - 12;
      view.visibleLines.forEach((line, index) => {
        const rowY = contentHeight / 2 - index * rowMetrics.rowPitch - rowMetrics.rowPitch / 2;
        addPurchaseProductRow({
          parent: listScroll.content, x: 0, y: rowY, rowWidth, rowHeight: rowMetrics.rowBoxHeight,
          line, selected: line.itemId === view.selectedItemId, compact,
          onSelect: () => this.act(() => this.controller.selectPurchaseItem(line.itemId)),
        });
      });
    }

    // —— 左列底部固定编辑抽屉（不插入列表、不推动任何商品行） ——
    let drawer: PurchaseDrawerHandle | null = null;
    if (selectedLine !== null) {
      const itemId = selectedLine.itemId;
      drawer = addPurchaseDrawer(root, {
        layout: p, compact, line: selectedLine,
        callbacks: {
          onStep: (delta) => this.act(() => this.controller.stepPurchaseQuantity(itemId, delta)),
          onInputQuantity: () => this.act(() => this.controller.openPurchaseQuantityEditor(itemId)),
          onQuick: (value) => this.act(() => this.controller.stepPurchaseQuantity(itemId, value)),
          onClear: () => this.act(() => this.controller.setPurchaseQuantity(itemId, 0)),
          onSliderInput: (fraction) => {
            this.controller.setPurchaseQuantityFromSlider(itemId, fraction);
            const live = this.controller.getPurchaseView();
            const liveLine = live?.lines.find((line) => line.itemId === itemId) ?? null;
            if (live !== null && liveLine !== null) {
              drawer?.refresh(liveLine);
              summaryRight.string = summaryRightText(live);
              summaryRight.color = live.projectedBalanceCents < 0 ? RED : GOLD;
            }
          },
          onSliderCommit: () => this.afterAction(),
        },
      });
    }

    // —— 右列：独立购物车面板（最多 6 行内部滚动） ——
    const cartHandle = addShopCartPanel({
      parent: root, layout, view, initialScrollOffset: this.scroll.cart,
      onScroll: (offset) => { this.scroll.cart = offset; },
      onStep: (itemId, delta) => this.act(() => this.controller.stepPurchaseQuantity(itemId, delta)),
      onRemove: (itemId) => this.act(() => this.controller.removePurchaseLine(itemId)),
    });
    this.scroll.cart = cartHandle.offset;

    // —— footer：固定内底；左清空 / 中轻量提示或反馈 / 右确认采购 ——
    addShopButton(root, {
      name: "PurchaseClearDraft", box: p.footer.clear, text: "清空清单", fontSize: compact ? 15 : 18, tone: "wood",
      onClick: () => this.act(() => this.controller.clearPurchaseDraft()),
    });
    const feedback = this.controller.getFeedback();
    addShopLabel(
      root, "PurchaseFooterHint",
      feedback !== null ? feedback.message : `采购数量 ${view.draftQuantity} 件 · 仓库占用 ${view.warehouseUsed}/${view.warehouseCapacity}`,
      feedback !== null ? (compact ? 12 : 14) : (compact ? 12 : 15),
      p.footer.hint,
      feedback !== null ? feedbackColor(feedback.kind) : MUTED,
      Label.HorizontalAlign.CENTER,
    );
    addShopButton(root, {
      name: "PurchaseConfirm", box: p.footer.confirm, text: `确认采购 · ${formatYuan(view.draftTotalCents)}`,
      fontSize: compact ? 17 : 21, tone: "primary",
      onClick: () => this.act(() => this.controller.submitPurchase()),
    });
  }

  // —————————————————————————————— 库存（沿用 TASK-008C 信息，换主题 + 安全区） ——————————————————————————————
  private renderInventory(root: Node): void {
    const modal = this.modal;
    const view = this.controller.getInventoryView();
    if (modal === null || view === null) return;
    const layout = this.layout;
    const compact = layout.compact;
    const w = modal.width;
    const top = layout.body.top - (compact ? 14 : 16);
    modal.addLabel("InventoryOccupancy", `仓库占用 ${view.warehouseUsed} / ${view.warehouseCapacity} 件`, compact ? 16 : 22,
      layout.content.left + 210, top, 420, 32, ACCENT, Label.HorizontalAlign.LEFT);
    modal.addLabel("InventoryValue", `仓库库存价值 ${formatYuan(view.warehouseValueCents)}`, compact ? 16 : 22,
      layout.content.right - 210, top, 420, 32, GOLD, Label.HorizontalAlign.RIGHT);
    const rowTop = top - (compact ? 36 : 48);
    const bottomInset = compact ? 4 : 42;
    const contentBottom = layout.body.bottom + bottomInset;
    const colW = (layout.content.width - 24) / 2;
    const rowStep = (rowTop - contentBottom) / 5;
    const rowH = Math.min(compact ? 46 : 74, rowStep - (compact ? 4 : 8));
    for (let index = 0; index < view.lines.length; index += 1) {
      const line = view.lines[index];
      if (line === undefined) continue;
      const column = Math.floor(index / 5);
      const row = index % 5;
      const cx = column === 0 ? layout.content.left + colW / 2 : layout.content.right - colW / 2;
      const cy = rowTop - rowStep * row - rowStep / 2;
      addShopBox(root, `InventoryRow_${line.itemId}`, { x: cx, y: cy, width: colW, height: rowH }, {
        fill: shopColor("inkRow"), stroke: shopColor("rowStroke"), strokeWidth: 1.5, radius: 8,
      });
      const left = cx - colW / 2;
      // TASK-009F：商品图标真实 Sprite + 名称右移；缺图/矮行时退回旧位置。
      const iconLayout = layoutInventoryProductIcon(left, cy);
      const icon = rowH >= PRODUCT_ICON_SIZE
        ? modal.addProductIcon(`InventoryIcon_${line.itemId}`, line.itemId, iconLayout.iconX, iconLayout.iconY)
        : null;
      modal.addLabel(`InventoryName_${line.itemId}`, line.name, compact ? 15 : 21,
        icon === null ? left + 120 : iconLayout.nameX, cy + (compact ? 8 : 14), iconLayout.nameWidth, compact ? 22 : 28, TEXT);
      modal.addLabel(
        `InventoryCounts_${line.itemId}`,
        `仓库 ${line.warehouseQuantity}${line.unit} · 货架 ${line.shelfQuantity}${line.unit} · 已预留 ${line.reservedQuantity}${line.unit}`,
        compact ? 12 : 18, cx, cy - (compact ? 10 : 15), colW - 48, compact ? 18 : 26, ACCENT, Label.HorizontalAlign.CENTER,
      );
      modal.addLabel(
        `InventoryCost_${line.itemId}`, `存货成本 ${formatYuan(line.totalCostCents)}`, compact ? 12 : 18,
        cx + colW / 2 - 110, cy + (compact ? 8 : 14), 200, compact ? 22 : 28, GOLD, Label.HorizontalAlign.RIGHT,
      );
    }
    const feedback = this.controller.getFeedback();
    if (feedback !== null) {
      modal.addLabel("EconomyFeedback", feedback.message, compact ? 14 : 17, 0, layout.footer.centerY, w - 140, 30,
        feedbackColor(feedback.kind), Label.HorizontalAlign.CENTER);
    } else if (compact) {
      modal.addLabel("InventoryHint", "本页为只读仓库存货总览；补货、下架与定价请前往对应货架交互点。", 12, 0, layout.footer.centerY, w - 140, 26, MUTED, Label.HorizontalAlign.CENTER);
    } else {
      modal.addLabel("InventoryHint", "本页为只读仓库存货总览；补货、下架与定价请前往对应货架交互点。", 17,
        0, layout.body.bottom + 16, w - 160, 28, MUTED, Label.HorizontalAlign.CENTER);
    }
  }

  // —————————————————————————————— 补货 / 定价 ——————————————————————————————
  private renderShelf(root: Node): void {
    const view = this.controller.getShelfView();
    if (view === null) return;
    const layout = this.layout;
    const s = layout.shelf;
    const compact = layout.compact;
    const isRestock = view.tab === "restock";
    const switchTab = (tab: "restock" | "price"): void => {
      this.scroll.shelfList = 0;
      this.act(() => this.controller.setShelfTab(tab));
    };
    // 顶部：补货 / 定价 主 Tab
    addShopButton(root, {
      name: "ShelfTabRestock", box: s.tabs[0], text: "补货", fontSize: compact ? 16 : 18,
      tone: isRestock ? "primary" : "ghost", onClick: () => switchTab("restock"),
    });
    addShopButton(root, {
      name: "ShelfTabPrice", box: s.tabs[1], text: "定价", fontSize: compact ? 16 : 18,
      tone: isRestock ? "ghost" : "primary", onClick: () => switchTab("price"),
    });
    // 右上：全店策略仅保留一个主按钮 + 轻量文字切换（保留原“一键补货/策略切换”两种语义）
    const pricingMode = this.controller.getAutoRestockPricingMode();
    addShopButton(root, {
      name: "ShelfAutoRestock", box: s.strategy.main, text: `一键补货 · ${pricingMode === "reference" ? "参考价" : "保持价"}`,
      fontSize: compact ? 13 : 15, tone: "primary", onClick: () => this.act(() => this.controller.executeStoreAutoRestock()),
    });
    addShopButton(root, {
      name: "ShelfToggleAutoRestockMode", box: s.strategy.toggle,
      text: pricingMode === "reference" ? "改：保持售价" : "改：参考售价", fontSize: compact ? 11 : 13, tone: "link",
      onClick: () => this.act(() => { this.controller.toggleAutoRestockPricingMode(); }),
    });
    // 左栏：两行统一筛选（4 状态 + 7 类别）
    addShopChipBar(root, SHELF_STATUS_FILTERS.map((filter, index) => ({
      key: filter.key, label: filter.label, box: s.statusChips[index] as Box,
      active: view.filter === filter.key,
      onSelect: (key) => { this.scroll.shelfList = 0; this.act(() => this.controller.setShelfFilter(key as ShelfFilter)); },
    })), compact ? 14 : 16, "ShelfFilterStatus");
    addShopChipBar(root, SHELF_CATEGORY_FILTERS.map((filter, index) => ({
      key: filter.key, label: filter.label, box: s.categoryChips[index] as Box,
      active: view.categoryFilter === filter.key,
      onSelect: (key) => { this.scroll.shelfList = 0; this.act(() => this.controller.setShelfCategoryFilter(key)); },
    })), compact ? 13 : 15, "ShelfFilterCategory");

    // 左栏：商品列表（48 / 38px 固定行高 + 内部滚动 + 空提示）
    const listHeight = s.list.height;
    const listCenterY = s.list.top - listHeight / 2;
    if (view.visibleItems.length === 0) {
      const fullLeft = isRestock && view.isFull;
      addShopLabel(root, "ShelfListEmpty", fullLeft ? "货架已满，暂无可补货位" : isRestock ? "当前筛选没有可补货商品" : "当前筛选暂无商品",
        compact ? 14 : 16, { x: s.left.x, y: listCenterY + 10, width: s.left.width - 40, height: 28 }, MUTED, Label.HorizontalAlign.CENTER);
      addShopLabel(root, "ShelfListEmptyHint", fullLeft ? "可切换“已上架 / 全部”查看商品，或前往定价页下架" : "可切换“已上架”或“全部”查看商品",
        compact ? 12 : 14, { x: s.left.x, y: listCenterY - 18, width: s.left.width - 40, height: 24 }, MUTED, Label.HorizontalAlign.CENTER);
    } else {
      const contentHeight = Math.max(listHeight, view.visibleItems.length * s.rowHeight);
      const listScroll = addShopScrollAreaForShelf(root, s, listCenterY, listHeight, contentHeight, this.scroll.shelfList, (offset) => { this.scroll.shelfList = offset; });
      this.scroll.shelfList = listScroll.offset;
      const rowWidth = s.left.width - 12;
      view.visibleItems.forEach((item, index) => {
        const rowY = contentHeight / 2 - index * s.rowHeight - s.rowHeight / 2;
        addShelfProductRow({
          parent: listScroll.content, x: 0, y: rowY, rowWidth, rowHeight: s.rowBoxHeight,
          item, compact,
          onSelect: () => this.act(() => this.controller.selectShelfItem(item.itemId)),
        });
      });
    }

    // 右栏：满态 / 空态 / 未选择 / 详情
    const mode = resolveShelfDetailMode({
      tab: view.tab, isFull: view.isFull, visibleItemCount: view.visibleItems.length, hasDetail: view.detail !== null,
    });
    if (mode === "full") {
      addShopEmptyState(root, {
        box: s.full.box, iconKind: "crate", iconY: s.full.iconY,
        title: "货架已满", titleY: s.full.titleY,
        hint: "当前没有可补货空间", hintY: s.full.hintY,
        hint2: "下架未预留商品后可释放货架位置", hint2Y: s.full.hint2Y,
        emphasis: "full",
        button: { box: s.full.button, text: "去定价页", onClick: () => switchTab("price") },
      });
    } else if (mode === "empty") {
      addShopEmptyState(root, {
        box: s.empty.box, iconKind: "crate", iconY: s.empty.iconY,
        title: "当前筛选没有可补货商品", titleY: s.empty.titleY,
        hint: "请切换“已上架”或“全部”查看商品", hintY: s.empty.hintY,
      });
    } else if (mode === "none" || view.detail === null) {
      addShopEmptyState(root, {
        box: s.empty.box, iconKind: null, iconY: s.empty.iconY,
        title: "请选择左侧商品", titleY: s.empty.titleY,
        hint: "从左侧列表选择商品后查看库存与操作", hintY: s.empty.hintY,
      });
    } else {
      const detail = view.detail;
      const callbacks: ShelfDetailCallbacks = {
        onGoPriceTab: () => switchTab("price"),
        onRestockStep: (delta) => this.act(() => {
          const d = this.controller.getShelfView()?.detail;
          if (d === undefined || d === null) return;
          this.controller.setShelfQuantity(Math.max(0, Math.min(d.maxRestockQuantity, d.restockDraftQuantity + delta)));
        }),
        onRestockSet: (quantity) => this.act(() => {
          const d = this.controller.getShelfView()?.detail;
          if (d === undefined || d === null) return;
          this.controller.setShelfQuantity(Math.min(d.maxRestockQuantity, quantity));
        }),
        onRestockFillDraft: () => this.act(() => {
          const d = this.controller.getShelfView()?.detail;
          if (d === undefined || d === null) return;
          this.controller.setShelfQuantity(d.maxRestockQuantity);
        }),
        onRestockInput: () => this.act(() => this.controller.openRestockQuantityEditor()),
        onRestockSlider: (fraction) => {
          this.controller.setShelfQuantityFromSlider(fraction);
          return this.controller.getShelfView();
        },
        onRestockCommit: () => this.afterAction(),
        onOneClickFill: () => this.act(() => this.controller.fillShelfToCapacity()),
        onRestockConfirm: () => this.act(() => this.controller.restockSelected()),
        onPriceSlider: (fraction) => {
          this.controller.setShelfPriceFromSlider(fraction);
          return this.controller.getShelfView();
        },
        onPriceCommit: () => this.afterAction(),
        onPricePreview: (cents) => this.act(() => this.controller.previewShelfPrice(cents)),
        onPriceNudge: (delta) => this.act(() => this.controller.nudgeShelfPrice(delta)),
        onPriceInput: () => this.act(() => this.controller.openPriceEditor()),
        onRemoveUnreserved: () => this.act(() => this.controller.removeAllAvailableSelected()),
        onConfirmPrice: () => this.act(() => this.controller.confirmShelfPrice()),
      };
      if (view.tab === "restock") addShelfRestockDetail(root, layout, view, detail, callbacks);
      else addShelfPriceDetail(root, layout, view, detail, callbacks);
    }

    // 底部反馈行（不影响详情卡片）
    const feedback = this.controller.getFeedback();
    if (feedback !== null) {
      addShopLabel(root, "EconomyFeedback", feedback.message, compact ? 13 : 16,
        { x: 0, y: layout.footer.centerY, width: layout.modal.width - 120, height: 30 },
        feedbackColor(feedback.kind), Label.HorizontalAlign.CENTER);
    }
  }

  // —————————————————————————————— 试营业收银（原功能/文案保留；换主题并适配 compact） ——————————————————————————————
  private renderCheckout(kind: string): void {
    if (this.controller.isOfficialCheckout()) { this.renderOfficialCheckout(); return; }
    const modal = this.modal;
    const view = this.controller.getCheckoutView();
    if (modal === null || view === null) return;
    const layout = this.layout;
    const compact = layout.compact;
    const content = layout.content;
    const body = layout.body;
    const top = body.top - 10;
    const colW = (content.width - 24) / 2;
    const leftCenter = content.left + colW / 2;
    const rightCenter = content.right - colW / 2;
    modal.addLabel("TrialHeader", "试营业顾客（临时测试标识，不是随机顾客）", compact ? 16 : 19, leftCenter, top, colW, 30, GOLD, Label.HorizontalAlign.CENTER);
    const buttonY = body.bottom + (compact ? 26 : 34);
    const order = view.order;
    const receipt = view.receipt;
    if (order !== null) {
      modal.addLabel("TrialOrderState", order.status === "reserved" ? "已预留 · 待开始收银" : "收银中 · 付款方式：现金（模拟）", compact ? 18 : 23,
        leftCenter, top - (compact ? 34 : 40), colW, 32, order.status === "reserved" ? ACCENT : GOLD, Label.HorizontalAlign.CENTER);
      modal.addLabel("TrialOrderId", `订单 ${order.orderId} · 顾客 ${order.customerId}`, compact ? 13 : 16,
        leftCenter, top - (compact ? 60 : 70), colW, 24, MUTED, Label.HorizontalAlign.CENTER);
      const lineStep = compact ? 40 : 56;
      const boxH = compact ? 32 : 44;
      let y = top - (compact ? 82 : 100);
      for (const line of order.lines) {
        addShopBox(modal.bodyRoot, `TrialLineBox_${line.itemId}`, { x: leftCenter, y, width: colW - 30, height: boxH }, {
          fill: shopColor("inkRow"), stroke: shopColor("rowStroke"), strokeWidth: 1.5, radius: 8,
        });
        if (compact) {
          modal.addLabel("TrialLineName", `${line.name} × ${line.quantity}`, 14, leftCenter - 82, y, 170, 24, TEXT);
          modal.addLabel("TrialLineTotal", formatYuan(line.lineTotalCents), 15, leftCenter + 90, y, 100, 24, GOLD, Label.HorizontalAlign.RIGHT);
        } else {
          modal.addLabel("TrialLineName", `${line.name} × ${line.quantity}`, 20, leftCenter - 120, y + 8, 270, 28, TEXT);
          modal.addLabel("TrialLinePrice", `${formatYuan(line.unitPriceCents)} / ${line.unit}`, 14, leftCenter - 110, y - 14, 230, 20, MUTED);
          modal.addLabel("TrialLineTotal", formatYuan(line.lineTotalCents), 21, leftCenter + 160, y, 180, 30, GOLD, Label.HorizontalAlign.RIGHT);
        }
        y -= lineStep;
      }
      const lastCenter = y + lineStep;
      const receivableY = compact ? lastCenter - lineStep / 2 - 16 : lastCenter - lineStep / 2 - 22;
      modal.addLabel("TrialReceivable", `应收金额 ${formatYuan(order.totalCents)}`, compact ? 21 : 28,
        leftCenter, receivableY, colW - 40, compact ? 30 : 40, GREEN, Label.HorizontalAlign.CENTER);
      if (!compact) {
        modal.addLabel("TrialPaymentNote", "收银金额由系统自动计算；不要求玩家手动找零。", 15, leftCenter, receivableY - 30, colW - 40, 24, MUTED, Label.HorizontalAlign.CENTER);
      }
      if (order.status === "reserved") {
        addShopButton(modal.bodyRoot, {
          name: "TrialStartServing", box: { x: leftCenter, y: buttonY, width: compact ? 240 : 300, height: compact ? 42 : 54 },
          text: "开始收银", fontSize: compact ? 19 : 24, tone: "primary",
          onClick: () => this.act(() => this.controller.beginServingPendingOrder()),
        });
      } else {
        addShopButton(modal.bodyRoot, {
          name: "TrialCompleteCheckout", box: { x: leftCenter, y: buttonY, width: compact ? 280 : 360, height: compact ? 42 : 54 },
          text: "确认收款并完成交易", fontSize: compact ? 19 : 24, tone: "primary",
          onClick: () => this.act(() => this.controller.completePendingCheckout()),
        });
      }
      if (!compact) {
        modal.addLabel("TrialCancelNote", "关闭收银台将明确取消未完成订单并释放全部预留库存，不产生收入。", 15, leftCenter, buttonY - 42, colW - 20, 24, MUTED, Label.HorizontalAlign.CENTER);
      }
    } else if (receipt !== null) {
      const first = view.firstSaleCelebration;
      modal.addLabel("ReceiptTitle", first ? "小店的第一笔生意！" : "交易完成", compact ? (first ? 22 : 24) : (first ? 28 : 31),
        leftCenter, top - (compact ? 24 : 32), colW, 38, first ? GOLD : GREEN, Label.HorizontalAlign.CENTER);
      if (first) {
        modal.addLabel("FirstSaleSubtitle", `这是你在小城迈出的第一步 · +${formatYuan(receipt.revenueCents)}`, compact ? 15 : 19,
          leftCenter, top - (compact ? 50 : 66), colW, 26, GREEN, Label.HorizontalAlign.CENTER);
      }
      const lineStep = compact ? 30 : 40;
      let y = top - (compact ? 68 : 100);
      for (const line of receipt.lines) {
        modal.addLabel("ReceiptLine", `${line.name} × ${line.quantity} @ ${formatYuan(line.unitPriceCents)}`, compact ? 14 : 21,
          leftCenter, y, colW - 30, compact ? 24 : 32, TEXT, Label.HorizontalAlign.CENTER);
        y -= lineStep;
      }
      const lastLine = y + lineStep;
      modal.addLabel("ReceiptRevenue", `销售收入 ${formatYuan(receipt.revenueCents)}`, compact ? 18 : 24,
        leftCenter, lastLine - lineStep / 2 - (compact ? 14 : 22), colW - 40, compact ? 28 : 36, GOLD, Label.HorizontalAlign.CENTER);
      modal.addLabel("ReceiptCost", `商品成本 ${formatYuan(receipt.costOfGoodsSoldCents)}`, compact ? 16 : 23,
        leftCenter, lastLine - lineStep / 2 - (compact ? 40 : 58), colW - 40, compact ? 24 : 34, TEXT, Label.HorizontalAlign.CENTER);
      modal.addLabel("ReceiptProfit", `本笔毛利润 ${formatYuan(receipt.grossProfitCents)}`, compact ? 19 : 27,
        leftCenter, lastLine - lineStep / 2 - (compact ? 66 : 98), colW - 40, compact ? 30 : 40, GREEN, Label.HorizontalAlign.CENTER);
      if (first && !compact) {
        modal.addLabel("FirstSaleAfter", `当前资金 ${formatYuan(view.walletBalanceCents)} · 剩余商品 ${view.remainingInventoryQuantity} 件`, 19,
          leftCenter, lastLine - lineStep / 2 - 136, colW - 30, 28, ACCENT, Label.HorizontalAlign.CENTER);
      }
      if (!compact) {
        modal.addLabel("ReceiptSource", `数据来自真实销售结果 · 订单 ${receipt.orderId}`, 15,
          leftCenter, lastLine - lineStep / 2 - (first ? 172 : 140), colW - 40, 24, MUTED, Label.HorizontalAlign.CENTER);
      }
      addShopButton(modal.bodyRoot, {
        name: "TrialNextCustomer", box: { x: leftCenter, y: buttonY, width: compact ? 280 : 360, height: compact ? 42 : 54 },
        text: "接待下一位试营业顾客", fontSize: compact ? 18 : 23, tone: "primary",
        onClick: () => this.act(() => this.controller.createTrialCustomerOrder()),
      });
    } else {
      modal.addLabel("TrialIdle", "当前没有进行中的试营业订单", compact ? 19 : 24, leftCenter, top - (compact ? 38 : 60), colW - 30, 36, ACCENT, Label.HorizontalAlign.CENTER);
      modal.addLabel(
        "TrialRule",
        "试营业顾客仅用于验证完整经营链路：\n系统按实际可售货架库存生成合法预留订单，\n最多选购4件且不会超过可用库存；\n暂不实现真实顾客进店、寻路、排队与咨询。",
        compact ? 14 : 20, leftCenter, top - (compact ? 128 : 178), colW - 40, compact ? 150 : 176, MUTED, Label.HorizontalAlign.CENTER, true,
      );
      addShopButton(modal.bodyRoot, {
        name: "TrialCreateCustomer", box: { x: leftCenter, y: buttonY, width: compact ? 260 : 360, height: compact ? 42 : 56 },
        text: "接待试营业顾客", fontSize: compact ? 18 : 24, tone: "primary",
        onClick: () => this.act(() => this.controller.createTrialCustomerOrder()),
      });
      modal.addLabel("TrialIdleHint", "若货架没有可用商品，会显示正常缺货提示，不会生成超卖订单。", compact ? 12 : 16,
        leftCenter, buttonY + (compact ? 34 : 44), colW - 30, 24, MUTED, Label.HorizontalAlign.CENTER);
    }

    // 右栏：经营报告 · 当日摘要
    const dividerX = content.right - colW - 12;
    addShopBox(modal.bodyRoot, "SummaryDivider", { x: dividerX, y: (top + body.bottom) / 2, width: 2, height: Math.max(40, top - body.bottom - 10) }, {
      fill: shopColor("rowStroke"), radius: 1,
    });
    modal.addLabel("SummaryTitle", "经营报告 · 当日摘要", compact ? 17 : 24, rightCenter, top, colW, 34, GOLD, Label.HorizontalAlign.CENTER);
    const rowStep = compact ? 31 : 38;
    const rowH = compact ? 26 : 34;
    view.summaryRows.forEach((row, index) => {
      const y = top - (compact ? 36 : 48) - rowStep * index - rowStep / 2;
      addShopBox(modal.bodyRoot, `SummaryRow_${index}`, { x: rightCenter, y, width: colW - 10, height: rowH }, {
        fill: shopColor(index % 2 === 0 ? "inkRow" : "inkPanel"), stroke: shopColor("rowStroke"), strokeWidth: 1, radius: 6,
      });
      modal.addLabel(`SummaryLabel_${index}`, row.label, compact ? 14 : 19, rightCenter - colW / 2 + 150, y, 260, rowH, CREAM);
      modal.addLabel(`SummaryValue_${index}`, row.value, compact ? 14 : 20, rightCenter + colW / 2 - 140, y, 250, rowH,
        index >= 6 ? GREEN : GOLD, Label.HorizontalAlign.RIGHT);
    });
    const noteY = top - (compact ? 36 : 48) - rowStep * view.summaryRows.length - (compact ? 12 : 18);
    modal.addLabel("SummaryNote", "工资/租金未接入；毛利润 = 营业额 − 销售成本，不是净利润。", compact ? 12 : 16,
      rightCenter, noteY, colW - 20, compact ? 24 : 30, MUTED, Label.HorizontalAlign.CENTER);
  }

  // —————————————————————————————— 正式收银台（原功能/文案保留；换 token） ——————————————————————————————
  private renderOfficialCheckout(): void {
    const modal = this.modal;
    const view = this.controller.getOfficialCheckoutView();
    if (modal === null || view === null) return;
    const w = modal.width;
    const compact = modal.height < 640;
    const tabY = modal.height / 2 - 72;
    const top = tabY - 36;
    const activeTab = this.controller.getCheckoutReportTab();
    const financeTotals = this.controller.getFinanceTotals();
    const unpaidText = financeTotals !== null && financeTotals.unpaidCents > 0 ? ` · 待付 ${formatYuan(financeTotals.unpaidCents)}` : "";
    addShopButton(modal.bodyRoot, {
      name: "CheckoutTabFront", box: { x: -130, y: tabY, width: 230, height: 38 }, text: "收银与统计", fontSize: 18,
      tone: activeTab === "checkout" ? "primary" : "ghost",
      onClick: () => this.act(() => this.controller.setCheckoutReportTab("checkout")),
    });
    addShopButton(modal.bodyRoot, {
      name: "CheckoutTabBills", box: { x: 125, y: tabY, width: 260, height: 38 }, text: `经营账单${unpaidText}`, fontSize: 17,
      tone: activeTab === "bills" ? "primary" : "ghost",
      onClick: () => this.act(() => this.controller.setCheckoutReportTab("bills")),
    });
    if (activeTab === "bills") { this.renderOperatingFinance(top); return; }
    modal.addLabel("OfficialCheckoutHeader", view.stationOccupied ? "收银员在岗 · 自动按游戏时间计时，无需重复点击确认" : "收银台", 20,
      0, top, w - 80, 32, ACCENT, Label.HorizontalAlign.CENTER);
    modal.addLabel("OfficialCheckoutWaiting", `等待顾客 ${view.waitingCount} 人 · 已完成 ${view.completedCount} 笔`, 19,
      -w / 4, top - 42, w / 2 - 40, 30, GOLD, Label.HorizontalAlign.CENTER);
    const active = view.active;
    if (active === null) {
      modal.addLabel("OfficialCheckoutIdle", view.waitingCount > 0 ? "队首顾客尚未走到收银位置，请稍候。" : "当前没有到达收银位置的顾客。\n玩家可在店内等候、接待下一位，或暂离收银岗位。", 24,
        0, top - (compact ? 108 : 145), w - 120, 80, MUTED, Label.HorizontalAlign.CENTER);
    } else {
      const panelW = Math.min(760, w - 140);
      const panelTop = top - (compact ? 64 : 74);
      const panelBottom = compact ? -60 : -108;
      addShopBox(modal.bodyRoot, "OfficialCheckoutPanel", { x: 0, y: (panelTop + panelBottom) / 2, width: panelW, height: panelTop - panelBottom }, {
        fill: shopColor("inkRow"), stroke: shopColor("rowStroke"), strokeWidth: 1.5, radius: 10,
      });
      const extraLines = active.lines.length > (compact ? 2 : 3) ? ` · 共 ${active.lines.length} 种商品` : "";
      modal.addLabel("OfficialCheckoutCustomer", `当前顾客 ${active.customerId.replace("customer_", "")} · ${active.paymentMethod === "cash" ? "现金" : "扫码"}支付（游戏内模拟）${extraLines}`, 21,
        0, top - (compact ? 87 : 94), panelW - 30, 32, TEXT, Label.HorizontalAlign.CENTER);
      const shownLines = active.lines.slice(0, compact ? 2 : 3);
      const lineStep = compact ? 24 : 30;
      let y = top - (compact ? 124 : 134);
      for (const line of shownLines) {
        const item = this.controller.getItemDisplayName(line.itemId);
        modal.addLabel("OfficialCheckoutLine", `${item} × ${line.quantity}    ${formatYuan(line.unitPriceCents * line.quantity)}`, 21,
          0, y, panelW - 60, 30, TEXT, Label.HorizontalAlign.CENTER);
        y -= lineStep;
      }
      const lastLineY = y + lineStep;
      const totalY = lastLineY - (compact ? 32 : 44);
      modal.addLabel("OfficialCheckoutTotal", `应收金额 ${formatYuan(active.totalCents)}`, 30,
        0, totalY, panelW - 40, 40, GREEN, Label.HorizontalAlign.CENTER);
      const percent = Math.floor(view.progressBps / 100);
      const pay = active.paymentMethod === "cash" ? "现金收银中" : "扫码收银中";
      const progressY = totalY - (compact ? 29 : 45);
      modal.addLabel("OfficialCheckoutProgress", `${pay} ${percent}%（${active.startedAtMinute} → ${active.completesAtMinute} 游戏分钟）`, 20,
        0, progressY, panelW - 40, 32, GOLD, Label.HorizontalAlign.CENTER);
      if (!compact) {
        modal.addSlider("OfficialCheckoutProgressBar", { x: 0, y: progressY - 33, width: panelW - 120, height: 28, value: view.progressBps / 10000,
          fill: shopColor("goldText"), onInput: () => undefined, onCommit: () => undefined });
      }
    }
    const last = this.controller.getLastOfficialCheckoutResult();
    if (last !== null && active === null) {
      modal.addLabel("OfficialCheckoutLastReceipt", `最近结算：+${formatYuan(last.revenueCents)} · ${last.paymentMethod === "cash" ? "现金" : "扫码"} · 完成于游戏分钟 ${last.completedAtMinute}`, 18,
        0, -modal.height / 2 + 250, w - 100, 28, GREEN, Label.HorizontalAlign.CENTER);
    }
    const stats = view.statistics;
    modal.addLabel("OfficialCheckoutReport",
      `经营统计 · 到访 ${stats.arrivals} · 成交 ${stats.served} · 缺货离店 ${stats.leftByReason.out_of_stock} · 价格过高 ${stats.leftByReason.price_too_high} · 等待过久 ${stats.leftByReason.queue_timeout + stats.leftByReason.patience_exhausted}`,
      16, 0, -modal.height / 2 + 164, w - 80, 26, MUTED, Label.HorizontalAlign.CENTER);
    const finance = this.controller.getFinanceTotals();
    if (finance !== null) {
      const debt = finance.unpaidCents > 0;
      modal.addLabel("OfficialFinanceReport",
        `费用与净收益基础 · 已付工资 ${formatYuan(finance.wagesPaidCents)} · 已付房租 ${formatYuan(finance.rentPaidCents)} · 待付 ${formatYuan(finance.unpaidCents)}${finance.overdueCents > 0 ? `（逾期 ${formatYuan(finance.overdueCents)}，可从后续回款补缴）` : ""}`,
        15, 0, -modal.height / 2 + 188, w - 80, 26, debt ? ORANGE : MUTED, Label.HorizontalAlign.CENTER);
    }
    const quote = this.controller.getUpgradeQuote();
    if (!compact) {
      modal.addLabel("OfficialGrowthReport",
        quote.nextLevel === null
          ? `当前门店：${quote.currentName}（已达最高等级）`
          : `当前：${quote.currentName} → 下一等级：${quote.nextName} · 升级费 ${formatYuan(quote.costCents ?? 0)} · 真实成交 ${quote.completedSales}/${quote.requiredCompletedSales}${quote.reasons.length > 0 ? ` · ${quote.reasons.join("；")}` : " · 已满足升级条件"}`,
        15, 0, -modal.height / 2 + 212, w - 80, 26, quote.eligible ? GREEN : MUTED, Label.HorizontalAlign.CENTER);
    }
    addShopButton(modal.bodyRoot, {
      name: "OfficialLeaveStation", box: { x: -230, y: -modal.height / 2 + 108, width: 300, height: 52 }, text: "离开收银岗位", fontSize: 22, tone: "wood",
      onClick: () => { this.controller.leaveCheckoutStation(); this.afterAction(); },
    });
    addShopButton(modal.bodyRoot, {
      name: "OfficialUpgradeShop", box: { x: 220, y: -modal.height / 2 + 108, width: 360, height: 52 },
      text: quote.nextLevel === null ? "已达最高门店等级" : `升级为${quote.nextName ?? ""} · ${formatYuan(quote.costCents ?? 0)}`, fontSize: 20,
      tone: quote.eligible ? "primary" : "ghost",
      onClick: () => this.act(() => { this.controller.upgradeShop(); }),
    });
    if (this.controller.getFeedback() === null) {
      modal.addLabel("OfficialCheckoutAutoNote", "本界面不冻结世界时钟；倒计时结束自动接待下一位，离开/关闭会取消当前订单；统一暂停时冻结。", 15,
        0, -modal.height / 2 + 64, w - 100, 26, MUTED, Label.HorizontalAlign.CENTER);
    }
  }

  /** FIX-02：经营账单是正式收银台报告的第二页，只展示统一账本和费用接口的只读/补缴操作。 */
  private renderOperatingFinance(top: number): void {
    const modal = this.modal;
    const view = this.controller.getOperatingFinanceView();
    if (modal === null || view === null) return;
    const w = modal.width;
    const h = modal.height;
    const totals = view.totals;
    modal.addLabel("FinanceWallet", `当前资金 ${formatYuan(view.walletBalanceCents)}`, 21, -w / 2 + 220, top, 380, 30, GREEN);
    modal.addLabel("FinanceTotals", `已付 ${formatYuan(totals.totalPaidCents)} · 待付 ${formatYuan(totals.unpaidCents)}${totals.overdueCents > 0 ? ` · 逾期 ${formatYuan(totals.overdueCents)}` : ""}`, 17,
      w / 2 - 340, top, 580, 30, totals.overdueCents > 0 ? ORANGE : GOLD, Label.HorizontalAlign.RIGHT);
    const cardGap = 18;
    const cardW = Math.floor((w - 48 - cardGap) / 2);
    const leftCenter = -w / 2 + 24 + cardW / 2;
    const rightCenter = w / 2 - 24 - cardW / 2;
    const cardY = top - 60;
    const drawSchedule = (name: string, schedule: FinanceScheduleView, center: number): void => {
      addShopBox(modal.bodyRoot, `Finance${name}Card`, { x: center, y: cardY, width: cardW, height: 72 }, { fill: shopColor("inkRow"), stroke: shopColor("rowStroke"), strokeWidth: 1.5, radius: 8 });
      modal.addLabel(`Finance${name}Title`, `下一次${schedule.kindLabel} · ${schedule.statusLabel}`, 18, center, cardY + 15, cardW - 36, 26, GOLD, Label.HorizontalAlign.CENTER);
      modal.addLabel(`Finance${name}Value`, `${formatYuan(schedule.amountCents)} · ${schedule.dueLabel}到期`, 21, center, cardY - 15, cardW - 36, 30, TEXT, Label.HorizontalAlign.CENTER);
    };
    drawSchedule("Wage", view.nextWage, leftCenter);
    drawSchedule("Rent", view.nextRent, rightCenter);
    const unpaid = view.bills.filter((bill) => bill.canPay);
    const paid = view.bills.filter((bill) => !bill.canPay);
    const visibleBills = [...unpaid.slice(0, 4), ...paid.slice(0, 2)];
    const rowsTop = top - 126;
    const rowsBottom = -h / 2 + 100;
    if (visibleBills.length === 0) {
      modal.addLabel("FinanceBillsEmpty", "暂无已生成账单；到期前会自动出现在这里。", 20, 0, (rowsTop + rowsBottom) / 2, w - 100, 40, MUTED, Label.HorizontalAlign.CENTER);
    } else {
      const rowStep = Math.min(54, (rowsTop - rowsBottom) / Math.max(1, visibleBills.length));
      const rowH = Math.max(28, rowStep - 4);
      visibleBills.forEach((bill, index) => {
        const cy = rowsTop - rowStep * index - rowStep / 2;
        const overdue = bill.status === "overdue";
        addShopBox(modal.bodyRoot, `FinanceBillRow_${bill.billId}`, { x: 0, y: cy, width: w - 80, height: rowH }, {
          fill: overdue ? shopColor("selectedRow") : shopColor("inkRow"), stroke: overdue ? ORANGE : shopColor("rowStroke"), strokeWidth: 1.5, radius: 8,
        });
        modal.addLabel(`FinanceBillName_${bill.billId}`, `${bill.kindLabel} · ${bill.dueLabel}到期`, 17, -w / 2 + 230, cy, 360, 26, TEXT, Label.HorizontalAlign.LEFT);
        modal.addLabel(`FinanceBillAmount_${bill.billId}`, formatYuan(bill.amountCents), 18, -w / 2 + 500, cy, 140, 26, GOLD, Label.HorizontalAlign.RIGHT);
        const stateText = bill.status === "paid"
          ? `已支付 · ${bill.paidAtLabel ?? ""}`
          : bill.status === "upcoming" ? "即将到期"
            : bill.status === "overdue" ? `已逾期 · 宽限至 ${bill.graceUntilLabel}`
              : `待支付 · 宽限至 ${bill.graceUntilLabel}`;
        modal.addLabel(`FinanceBillState_${bill.billId}`, stateText, 14, 100, cy, 260, 26,
          bill.status === "paid" ? GREEN : overdue ? ORANGE : bill.status === "upcoming" ? ACCENT : GOLD, Label.HorizontalAlign.CENTER);
        if (bill.canPay) {
          modal.addButton({
            x: w / 2 - 130, y: cy, width: 138, height: Math.min(36, rowH), text: "补缴", fontSize: 17,
            fill: overdue ? WARN_FILL : PRIMARY_FILL, stroke: overdue ? WARN_STROKE : PRIMARY_STROKE, textColor: TEXT,
            onClick: () => this.act(() => this.controller.payOperatingBill(bill.billId)),
          });
        }
      });
    }
    const hidden = view.bills.length - visibleBills.length;
    if (this.controller.getFeedback() === null) {
      modal.addLabel("FinanceRulesNote",
        `到期自动尝试支付；余额不足转入宽限，逾期后可在此补缴；同一账单不会重复扣款。${hidden > 0 ? ` 其余 ${hidden} 笔见总览。` : ""}`,
        14, 0, -h / 2 + 32, w - 100, 24, MUTED, Label.HorizontalAlign.CENTER);
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.modal?.destroy();
    this.modal = null;
  }
}

interface PurchaseListScroll { readonly content: Node; readonly offset: number; }

function addShopScrollAreaForPurchase(
  root: Node, p: ShopLayout["purchase"], centerY: number, height: number, contentHeight: number,
  initialOffset: number, onScroll: (offset: number) => void,
): ShopScrollHandle & { readonly offset: number } {
  const handle = addShopScrollArea(root, {
    name: "PurchaseListScroll", x: p.left.x, y: centerY, width: p.left.width, height,
    contentWidth: p.left.width, contentHeight, initialOffset, onScroll,
  });
  return Object.assign(handle, { get offset(): number { return handle.getOffset(); } });
}

function addShopScrollAreaForShelf(
  root: Node, s: ShopLayout["shelf"], centerY: number, height: number, contentHeight: number,
  initialOffset: number, onScroll: (offset: number) => void,
): ShopScrollHandle & { readonly offset: number } {
  const handle = addShopScrollArea(root, {
    name: "ShelfListScroll", x: s.left.x, y: centerY, width: s.left.width, height,
    contentWidth: s.left.width, contentHeight, initialOffset, onScroll,
  });
  return Object.assign(handle, { get offset(): number { return handle.getOffset(); } });
}
