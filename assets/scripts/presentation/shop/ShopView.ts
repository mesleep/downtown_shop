import { Color, Label, Node } from "cc";
import type { CameraViewport } from "../../application/world/WorldNavigation";
import { layoutInventoryProductIcon, PRODUCT_ICON_SIZE } from "../art/ProductIconLayout";
import { ModalController } from "../ui/ModalController";
import { formatYuan } from "../ui/MoneyFormat";
import type { FinanceScheduleView, ShopUiController } from "./ShopUiController";
import { availabilityLabel, priceCentsToSliderFraction, stockStatusLabel, type StockAvailability, type StockStatus } from "./StockStatus";

const TEXT = new Color(240, 244, 248, 255);
const MUTED = new Color(168, 190, 205, 255);
const ACCENT = new Color(140, 220, 255, 255);
const GOLD = new Color(255, 222, 150, 255);
const GREEN = new Color(140, 235, 170, 255);
const RED = new Color(255, 168, 150, 255);
const ROW_FILL = new Color(22, 43, 58, 235);
const ROW_STROKE = new Color(55, 94, 116, 255);
const PRIMARY_FILL = new Color(36, 104, 86, 255);
const PRIMARY_STROKE = new Color(150, 235, 190, 255);
const WARN_FILL = new Color(88, 58, 34, 255);
const WARN_STROKE = new Color(240, 190, 120, 255);
const SELECTED_FILL = new Color(88, 68, 30, 255);
const SELECTED_STROKE = new Color(255, 222, 150, 255);
const ORANGE = new Color(255, 176, 100, 255);
const STATUS_BLUE = new Color(130, 200, 255, 255);

function stockColor(status: StockStatus): Color {
  switch (status) {
    case "out": return RED;
    case "low": return ORANGE;
    case "sufficient": return GREEN;
    case "full": return STATUS_BLUE;
  }
}

function availabilityFill(status: StockAvailability): Color {
  if (status === "out") return new Color(70, 32, 38, 255);
  if (status === "low") return new Color(76, 51, 28, 255);
  return new Color(29, 67, 52, 255);
}

/**
 * 经营弹窗的 Cocos 灰盒渲染层。只读取纯控制器给出的视图数据并转发触摸操作，
 * 不直接修改钱包、库存、订单或配置。
 */
export class ShopView {
  private modal: ModalController | null = null;
  private purchaseCartPage = 0;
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
      );
    } else {
      this.modal.setTitle(title);
      this.modal.clearBody();
    }
    if (this.controller.getNumericEditor() !== null) {
      this.renderNumericEditor();
      return;
    }
    if (kind === "purchase") this.renderPurchase();
    else if (kind === "inventory") this.renderInventory();
    else if (kind === "shelf") this.renderShelf();
    else this.renderCheckout(kind);
    this.renderFeedback(kind);
  }

  private afterAction(): void {
    this.render();
    this.onChanged();
  }

  private act(action: () => unknown): void {
    action();
    this.afterAction();
  }

  private feedbackColor(kind: "info" | "success" | "error"): Color {
    return kind === "error" ? RED : kind === "success" ? GREEN : GOLD;
  }

  private renderNumericEditor(): void {
    const modal = this.modal;
    const editor = this.controller.getNumericEditor();
    if (modal === null || editor === null) return;
    const center = 0;
    modal.addLabel("NumericTitle", editor.title, 25, center, 180, 700, 40, GOLD, Label.HorizontalAlign.CENTER);
    modal.addLabel("NumericHint", editor.hint, 17, center, 138, 850, 30, MUTED, Label.HorizontalAlign.CENTER);

    modal.addRect("NumericFieldBox", center, 78, 540, 64, ROW_FILL, PRIMARY_STROKE);
    modal.addRect("NumericFieldBox", center, 78, 540, 64, ROW_FILL, PRIMARY_STROKE);
    const field = modal.addLabel("NumericField", editor.text || " ", 38, center, 78, 520, 60, TEXT, Label.HorizontalAlign.CENTER);
    // 输入标签在底框之后创建，保持在框上层。
    const error = modal.addLabel("NumericError", editor.error ?? "", 18, center, 24, 700, 28, RED, Label.HorizontalAlign.CENTER);
    const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "backspace"];
    const keyText = (key: string): string => key === "backspace" ? "退格" : key;
    const refresh = (): void => {
      const live = this.controller.getNumericEditor();
      field.string = live?.text || " ";
      error.string = live?.error ?? "";
    };
    keys.forEach((key, index) => {
      const col = index % 3;
      const row = Math.floor(index / 3);
      modal.addButton({
        x: center - 260 + col * 110, y: -32 - row * 58, width: 96, height: 48, text: keyText(key), fontSize: 22,
        onClick: () => { this.controller.inputNumericKey(key); refresh(); },
      });
    });
    modal.addButton({
      x: center + 110, y: -32, width: 170, height: 48, text: "清空", fontSize: 21,
      onClick: () => { this.controller.inputNumericKey("clear"); refresh(); },
    });
    modal.addButton({
      x: center + 110, y: -90, width: 170, height: 48, text: "取消", fontSize: 21,
      fill: WARN_FILL, stroke: WARN_STROKE,
      onClick: () => { this.controller.cancelNumericEditor(); this.afterAction(); },
    });
    modal.addButton({
      x: center + 110, y: -148, width: 170, height: 52, text: "确认输入", fontSize: 22,
      fill: PRIMARY_FILL, stroke: PRIMARY_STROKE, textColor: GREEN,
      onClick: () => { if (this.controller.confirmNumericEditor()) this.afterAction(); else refresh(); },
    });
    modal.addLabel("NumericRule", "统一数字键盘：输入错误留在本层；取消不改草稿；确认后仍须提交/补货/确认定价才改变真实状态。", 16, center, -270, 980, 26, MUTED, Label.HorizontalAlign.CENTER);
  }

  private feedbackY(kind: string): number {
    const h = this.modal?.height ?? 0;
    return kind === "purchase" ? -h / 2 + 94 : -h / 2 + 62;
  }

  private renderFeedback(kind: string): void {
    const modal = this.modal;
    const feedback = this.controller.getFeedback();
    if (modal === null || feedback === null) return;
    modal.addLabel(
      "EconomyFeedback", feedback.message, 19, 0, this.feedbackY(kind),
      modal.width - 150, 40, this.feedbackColor(feedback.kind), Label.HorizontalAlign.CENTER,
    );
  }

  private renderPurchase(): void {
    const modal = this.modal;
    const view = this.controller.getPurchaseView();
    if (modal === null || view === null) return;
    const w = modal.width;
    const h = modal.height;
    // 标题由 ModalController 独占顶部；资金、仓库余量与合计下移到独立信息行，避免相互覆盖。
    const top = h / 2 - 84;
    modal.addLabel("PurchaseFunds", `农贸市场 · 可用资金 ${formatYuan(view.walletBalanceCents)}`, 20, -w / 2 + 215, top, 400, 30, GREEN);
    modal.addLabel("PurchaseCapacity", `仓库余量 ${view.warehouseRemainingCapacity} 件`, 18, 0, top, 200, 30, ACCENT, Label.HorizontalAlign.CENTER);
    const purchaseTotalLabel = modal.addLabel(
      "PurchaseTotal", `合计 ${formatYuan(view.draftTotalCents)} · 预计剩余 ${formatYuan(view.projectedBalanceCents)}`, 18,
      w / 2 - 245, top, 470, 30, view.projectedBalanceCents < 0 ? RED : GOLD, Label.HorizontalAlign.RIGHT,
    );
    const footerY = -h / 2 + 45;
    const feedbackY = this.feedbackY("purchase");
    const leftEdge = -w / 2 + 24;
    const leftWidth = Math.floor((w - 70) * 0.59);
    const gap = 14;
    const rightEdge = leftEdge + leftWidth + gap;
    const rightWidth = w / 2 - 24 - rightEdge;
    const compactHeight = h < 640;
    const navY = top - (compactHeight ? 38 : 42);
    let navX = leftEdge + 52;
    modal.addButton({ x: navX, y: navY, width: 86, height: 36, text: "全部", fontSize: 17,
      fill: view.selectedCategoryId === null ? SELECTED_FILL : ROW_FILL, stroke: view.selectedCategoryId === null ? SELECTED_STROKE : ROW_STROKE,
      onClick: () => this.act(() => this.controller.setPurchaseCategoryFilter(null)) });
    navX += 94;
    for (const category of view.categories) {
      const active = view.selectedCategoryId === category.id;
      modal.addButton({ x: navX + 62, y: navY, width: 124, height: 36, text: category.displayName, fontSize: 17,
        fill: active ? SELECTED_FILL : ROW_FILL, stroke: active ? SELECTED_STROKE : ROW_STROKE,
        onClick: () => this.act(() => this.controller.setPurchaseCategoryFilter(category.id)) });
      navX += 132;
      for (const child of category.children) {
        const chosen = view.selectedCategoryId === child.id;
        modal.addButton({ x: navX + 42, y: navY, width: 84, height: 32, text: child.displayName, fontSize: 15,
          fill: chosen ? PRIMARY_FILL : new Color(29, 54, 68, 255), stroke: chosen ? PRIMARY_STROKE : ROW_STROKE,
          onClick: () => this.act(() => this.controller.setPurchaseCategoryFilter(child.id)) });
        navX += 90;
      }
      navX += 8;
    }
    const bodyTop = navY - (compactHeight ? 28 : 32);
    const bodyBottom = feedbackY + 28;
    const listHeight = bodyTop - bodyBottom;
    const selectedLine = view.visibleLines.find((line) => line.itemId === view.selectedItemId) ?? null;
    const editorHeight = selectedLine === null ? 0 : 88;
    const rowsTop = bodyTop - editorHeight;
    const rowStep = Math.max(32, Math.min(48, (rowsTop - bodyBottom) / Math.max(1, view.visibleLines.length)));
    view.visibleLines.forEach((line, index) => {
      const cy = rowsTop - rowStep * index - rowStep / 2;
      const active = line.itemId === view.selectedItemId;
      const statusText = availabilityLabel(line.stockStatus, "procurement_total");
      modal.addButton({
        x: leftEdge + leftWidth / 2, y: cy, width: leftWidth, height: Math.max(32, rowStep - 4),
        text: `${line.name}  ${formatYuan(line.purchasePriceCents)} · ${statusText} ${line.ownedQuantity}${line.unit} · 已选 ${line.selectedQuantity}`,
        fontSize: 17, fill: active ? SELECTED_FILL : availabilityFill(line.stockStatus),
        stroke: active ? SELECTED_STROKE : ROW_STROKE, textColor: line.stockStatus === "out" ? RED : line.stockStatus === "low" ? ORANGE : GREEN,
        productItemId: line.itemId,
        onClick: () => this.act(() => this.controller.selectPurchaseItem(line.itemId)),
      });
    });
    if (selectedLine !== null) {
      const cy = bodyTop - editorHeight / 2;
      modal.addRect("PurchaseEditorBox", leftEdge + leftWidth / 2, cy, leftWidth, editorHeight - 6, ROW_FILL, SELECTED_STROKE);
      const titleLabel = modal.addLabel("PurchaseEditorTitle", `${selectedLine.name} · 已选 ${selectedLine.selectedQuantity} / 最多 ${selectedLine.maxPurchasableQuantity}`, 17,
        leftEdge + leftWidth / 2, cy + 25, leftWidth - 20, 26, GOLD, Label.HorizontalAlign.CENTER);
      modal.addButton({ x: leftEdge + 30, y: cy - 9, width: 44, height: 38, text: "−", fontSize: 24,
        onClick: () => this.act(() => this.controller.stepPurchaseQuantity(selectedLine.itemId, -1)) });
      const max = Math.max(1, selectedLine.maxPurchasableQuantity);
      modal.addSlider(`PurchaseSlider_${selectedLine.itemId}`, {
        x: leftEdge + 130, y: cy - 9, width: 180, height: 52, value: selectedLine.selectedQuantity / max,
        fill: new Color(255, 196, 90, 255),
        onInput: (fraction) => {
          this.controller.setPurchaseQuantityFromSlider(selectedLine.itemId, fraction);
          const live = this.controller.getPurchaseView();
          if (live === null) return;
          const active = live.lines.find((line) => line.itemId === selectedLine.itemId);
          if (active === undefined) return;
          titleLabel.string = `${active.name} · 已选 ${active.selectedQuantity} / 最多 ${active.maxPurchasableQuantity}`;
          purchaseTotalLabel.string = `合计 ${formatYuan(live.draftTotalCents)} · 预计剩余 ${formatYuan(live.projectedBalanceCents)}`;
          purchaseTotalLabel.color = live.projectedBalanceCents < 0 ? RED : GOLD;
        },
        onCommit: () => this.afterAction(),
      });
      modal.addButton({ x: leftEdge + 235, y: cy - 9, width: 44, height: 38, text: "+", fontSize: 24,
        onClick: () => this.act(() => this.controller.stepPurchaseQuantity(selectedLine.itemId, 1)) });
      modal.addButton({ x: leftEdge + 300, y: cy - 9, width: 86, height: 38, text: "数字输入", fontSize: 16,
        fill: PRIMARY_FILL, stroke: PRIMARY_STROKE,
        onClick: () => this.act(() => this.controller.openPurchaseQuantityEditor(selectedLine.itemId)) });
      ([["10", 10], ["50", 50], ["满", 9999], ["清", -9999]] as const).forEach(([text, value], i) => {
        modal.addButton({ x: leftEdge + 360 + i * 50, y: cy - 9, width: 46, height: 34, text, fontSize: 15,
          fill: text === "清" ? WARN_FILL : new Color(28, 66, 82, 255), stroke: text === "清" ? WARN_STROKE : ROW_STROKE,
          onClick: () => this.act(() => text === "清"
            ? this.controller.setPurchaseQuantity(selectedLine.itemId, 0)
            : this.controller.stepPurchaseQuantity(selectedLine.itemId, value)) });
      });
    }
    modal.addRect("PurchaseCartBox", rightEdge + rightWidth / 2, (bodyTop + bodyBottom) / 2, rightWidth, listHeight, new Color(18, 34, 48, 245), ROW_STROKE);
    modal.addLabel("PurchaseCartTitle", `已选商品 · ${view.cartLines.length} 种 · ${view.draftQuantity} 件`, 19,
      rightEdge + rightWidth / 2, bodyTop - 22, rightWidth - 20, 30, GOLD, Label.HorizontalAlign.CENTER);
    if (view.cartLines.length === 0) {
      modal.addLabel("PurchaseCartEmpty", "尚未选购商品\n点击左侧商品展开数量编辑", 18,
        rightEdge + rightWidth / 2, bodyTop - 100, rightWidth - 30, 60, MUTED, Label.HorizontalAlign.CENTER);
    }
    // 采购清单使用单行、可翻页的紧凑行。此前每项上下堆叠名称和小计，多种商品时行距只剩
    // 41px 并相互覆盖；600 高窗口更无处可放。现在按可用高度计算每页行数，至少保留44px 的
    // 单行操作区，完全保留 17px 商品名与按钮字号，不靠缩字硬塞。
    const cartPageArea = Math.max(1, listHeight - 54);
    const pageSize = Math.max(1, Math.min(10, Math.floor((cartPageArea - 32) / 38)));
    const pageCount = Math.max(1, Math.ceil(view.cartLines.length / pageSize));
    this.purchaseCartPage = Math.max(0, Math.min(this.purchaseCartPage, pageCount - 1));
    const pageStart = this.purchaseCartPage * pageSize;
    const pageLines = view.cartLines.slice(pageStart, pageStart + pageSize);
    const pagerY = bodyBottom + 18;
    const cartRowsTop = bodyTop - 48;
    const rowsBottom = pageCount > 1 ? pagerY + 20 : bodyBottom + 10;
    const cartRowStep = Math.min(46, (cartRowsTop - rowsBottom) / Math.max(1, pageLines.length));
    pageLines.forEach((line, index) => {
      const cy = cartRowsTop - cartRowStep * index - cartRowStep / 2;
      const rowLeft = rightEdge + 14;
      const rowRight = rightEdge + rightWidth - 12;
      const nameWidth = Math.max(120, rightWidth - 254);
      modal.addLabel(`CartName_${line.itemId}`, `${line.name} ×${line.selectedQuantity}`, 17,
        rowLeft + nameWidth / 2, cy, nameWidth, 28, TEXT);
      modal.addLabel(`CartSubtotal_${line.itemId}`, formatYuan(line.lineTotalCents), 17,
        rowRight - 190, cy, 100, 28, GOLD, Label.HorizontalAlign.RIGHT);
      modal.addButton({ x: rowRight - 120, y: cy, width: 34, height: 32, text: "−", fontSize: 20,
        onClick: () => this.act(() => this.controller.stepPurchaseQuantity(line.itemId, -1)) });
      modal.addButton({ x: rowRight - 79, y: cy, width: 34, height: 32, text: "+", fontSize: 20,
        onClick: () => this.act(() => this.controller.stepPurchaseQuantity(line.itemId, 1)) });
      modal.addButton({ x: rowRight - 25, y: cy, width: 46, height: 32, text: "移除", fontSize: 14,
        fill: WARN_FILL, stroke: WARN_STROKE,
        onClick: () => this.act(() => this.controller.removePurchaseLine(line.itemId)) });
    });
    if (pageCount > 1) {
      modal.addButton({ x: rightEdge + rightWidth / 2 - 118, y: pagerY, width: 88, height: 30, text: "上一页", fontSize: 15,
        onClick: () => this.act(() => { this.purchaseCartPage = Math.max(0, this.purchaseCartPage - 1); }) });
      modal.addLabel("PurchaseCartPageInfo", `${this.purchaseCartPage + 1} / ${pageCount} 页`, 15,
        rightEdge + rightWidth / 2, pagerY, 120, 28, MUTED, Label.HorizontalAlign.CENTER);
      modal.addButton({ x: rightEdge + rightWidth / 2 + 118, y: pagerY, width: 88, height: 30, text: "下一页", fontSize: 15,
        onClick: () => this.act(() => { this.purchaseCartPage = Math.min(pageCount - 1, this.purchaseCartPage + 1); }) });
    }
    modal.addButton({
      x: -w / 2 + 125, y: footerY, width: 170, height: 48, text: "清空清单", fontSize: 20,
      fill: WARN_FILL, stroke: WARN_STROKE,
      onClick: () => this.act(() => this.controller.clearPurchaseDraft()),
    });
    modal.addLabel("PurchaseFooterSummary", `采购 ${view.draftQuantity} 件 · 合计 ${formatYuan(view.draftTotalCents)} · 预计剩余 ${formatYuan(view.projectedBalanceCents)} · 仓库占用 ${view.warehouseUsed}/${view.warehouseCapacity}`, 18,
      -70, footerY, 560, 32, view.projectedBalanceCents < 0 ? RED : GOLD, Label.HorizontalAlign.CENTER);
    modal.addButton({
      x: w / 2 - 165, y: footerY, width: 300, height: 52, text: `确认采购 · ${formatYuan(view.draftTotalCents)}`, fontSize: 23,
      fill: PRIMARY_FILL, stroke: PRIMARY_STROKE, textColor: GREEN,
      onClick: () => this.act(() => this.controller.submitPurchase()),
    });
  }

  private renderInventory(): void {
    const modal = this.modal;
    const view = this.controller.getInventoryView();
    if (modal === null || view === null) return;
    const w = modal.width;
    const top = modal.height / 2 - 78;
    modal.addLabel(
      "InventoryOccupancy", `仓库占用 ${view.warehouseUsed} / ${view.warehouseCapacity} 件`, 23,
      -w / 2 + 230, top, 400, 38, ACCENT,
    );
    modal.addLabel(
      "InventoryValue", `仓库库存价值 ${formatYuan(view.warehouseValueCents)}`, 22,
      w / 2 - 240, top, 420, 38, GOLD, Label.HorizontalAlign.RIGHT,
    );
    const contentBottom = -modal.height / 2 + 94;
    const rowTop = top - 50;
    const colW = (w - 80) / 2;
    const rowStep = (rowTop - contentBottom) / 5;
    const rowH = Math.min(74, rowStep - 8);
    for (let index = 0; index < view.lines.length; index += 1) {
      const line = view.lines[index];
      if (line === undefined) continue;
      const column = Math.floor(index / 5);
      const row = index % 5;
      const cx = column === 0 ? -w / 2 + 40 + colW / 2 : w / 2 - 40 - colW / 2;
      const cy = rowTop - rowStep * row - rowStep / 2;
      modal.addRect(`InventoryRow_${line.itemId}`, cx, cy, colW, rowH, ROW_FILL, ROW_STROKE);
      const left = cx - colW / 2;
      // TASK-009F：10 个商品（含 2 个复用格）均在此真实显示；缺图集时 addProductIcon 返回 null，名称退回旧位置。
      const iconLayout = layoutInventoryProductIcon(left, cy);
      // 极矮窗口（行高 < 32）保持旧纯文字布局，避免 32px 图标溢出矮行。
      const icon = rowH >= PRODUCT_ICON_SIZE
        ? modal.addProductIcon(`InventoryIcon_${line.itemId}`, line.itemId, iconLayout.iconX, iconLayout.iconY)
        : null;
      modal.addLabel(
        `InventoryName_${line.itemId}`, line.name, 21,
        icon === null ? left + 120 : iconLayout.nameX, cy + 14, iconLayout.nameWidth, 28, TEXT,
      );
      modal.addLabel(
        `InventoryCounts_${line.itemId}`,
        `仓库 ${line.warehouseQuantity}${line.unit} · 货架 ${line.shelfQuantity}${line.unit} · 已预留 ${line.reservedQuantity}${line.unit}`,
        18, cx, cy - 15, colW - 48, 26, ACCENT, Label.HorizontalAlign.CENTER,
      );
      modal.addLabel(
        `InventoryCost_${line.itemId}`, `存货成本 ${formatYuan(line.totalCostCents)}`, 18,
        cx + colW / 2 - 110, cy + 14, 200, 28, GOLD, Label.HorizontalAlign.RIGHT,
      );
    }
    modal.addLabel(
      "InventoryHint", "本页为只读仓库存货总览；补货、下架与定价请前往对应货架交互点。", 19,
      0, -modal.height / 2 + 62, w - 180, 36, MUTED, Label.HorizontalAlign.CENTER,
    );
  }

  private renderShelf(): void {
    const modal = this.modal;
    const view = this.controller.getShelfView();
    if (modal === null || view === null) return;
    const w = modal.width;
    const tabY = modal.height / 2 - 84;
    const top = tabY - 40;
    const isPrice = view.tab === "price";
    modal.addButton({ x: -85, y: tabY, width: 160, height: 34, text: "补货", fontSize: 18,
      fill: !isPrice ? PRIMARY_FILL : ROW_FILL, stroke: !isPrice ? PRIMARY_STROKE : ROW_STROKE,
      onClick: () => this.act(() => this.controller.setShelfTab("restock")) });
    modal.addButton({ x: 85, y: tabY, width: 160, height: 34, text: "定价", fontSize: 18,
      fill: isPrice ? PRIMARY_FILL : ROW_FILL, stroke: isPrice ? PRIMARY_STROKE : ROW_STROKE,
      onClick: () => this.act(() => this.controller.setShelfTab("price")) });

    const feedbackY = this.feedbackY("shelf");
    const listBottom = feedbackY + 34;
    const leftWidth = Math.min(430, w * 0.38);
    const leftX = -w / 2 + 26 + leftWidth / 2;
    let listTop: number;
    if (isPrice) {
      // 定价页只保留选品列表与价格操作；补货筛选/状态不属于定价任务。
      listTop = top - 46;
      modal.addLabel("ShelfPriceListHint", "选择商品后调整零售价", 15, leftX, top, leftWidth, 28, MUTED, Label.HorizontalAlign.CENTER);
    } else {
      const filters: readonly [typeof view.filter, string][] = [["restockable", "可补货"], ["listed", "已上架"], ["low", "库存不足"], ["all", "全部"]];
      filters.forEach(([value, label], index) => {
        const active = view.filter === value;
        modal.addButton({
          x: leftX - 159 + index * 106, y: top - 8, width: 100, height: 30, text: label, fontSize: 15,
          fill: active ? PRIMARY_FILL : ROW_FILL, stroke: active ? PRIMARY_STROKE : ROW_STROKE,
          onClick: () => this.act(() => this.controller.setShelfFilter(value)),
        });
      });
      const categoryChoices: readonly [string | null, string][] = [[null, "全类"], ["category_food_and_drinks", "食品饮料"], ["category_drinks", "饮料"], ["category_snacks", "零食"], ["category_food", "食品"], ["category_education_and_office", "文教"], ["category_stationery", "文具"]];
      categoryChoices.forEach(([value, label], index) => {
        const active = view.categoryFilter === value;
        modal.addButton({
          x: leftX - 174 + index * 58, y: top - 40, width: 54, height: 28, text: label, fontSize: 13,
          fill: active ? SELECTED_FILL : ROW_FILL, stroke: active ? SELECTED_STROKE : ROW_STROKE,
          onClick: () => this.act(() => this.controller.setShelfCategoryFilter(value)),
        });
      });
      listTop = top - 72;
      if (view.visibleItems.length === 0) {
        const warehouseTotal = view.items.reduce((sum, item) => sum + item.warehouseQuantity, 0);
        if (view.isFull && warehouseTotal > 0) {
          modal.addLabel("ShelfFullNotice",
            `当前货架已满（${view.usedQuantity}/${view.capacity}），仓库仍有 ${warehouseTotal} 件待上架。\n请切到“定价”页下架未预留商品腾空间。`,
            17, leftX, (listTop + listBottom) / 2, leftWidth - 20, 72, ORANGE, Label.HorizontalAlign.CENTER, true);
        } else {
          modal.addLabel("ShelfFilterEmpty", "当前筛选下没有可补货商品\n可切换“已上架 / 全部”查看", 17,
            leftX, (listTop + listBottom) / 2, leftWidth - 20, 56, MUTED, Label.HorizontalAlign.CENTER);
        }
      }
    }
    const rowStep = (listTop - listBottom) / Math.max(1, view.visibleItems.length);
    const rowH = Math.min(48, rowStep - 3);
    for (let index = 0; index < view.visibleItems.length; index += 1) {
      const item = view.visibleItems[index];
      if (item === undefined) continue;
      const y = listTop - rowStep * index - rowStep / 2;
      const saleText = item.reservedQuantity > 0 ? " 可售" + item.availableQuantity : "";
      modal.addButton({
        x: leftX, y, width: leftWidth, height: rowH,
        text: `${item.name} [${stockStatusLabel(item.stockStatus)}]${saleText} 仓${item.warehouseQuantity} 架${item.shelfQuantity} 预留${item.reservedQuantity}`,
        fontSize: 16,
        fill: item.selected ? SELECTED_FILL : ROW_FILL,
        stroke: item.selected ? SELECTED_STROKE : ROW_STROKE,
        textColor: item.selected ? GOLD : stockColor(item.stockStatus),
        productItemId: item.itemId,
        onClick: () => this.act(() => this.controller.selectShelfItem(item.itemId)),
      });
    }
    const rightLeft = -w / 2 + 26 + leftWidth + 26;
    const rightWidth = w / 2 - 24 - rightLeft;
    const rightCenter = rightLeft + rightWidth / 2;
    const detail = view.detail;

    if (isPrice) {
      modal.addLabel("ShelfPriceHeader", `${view.shelfName} · 定价`, 20, rightCenter, top, rightWidth, 32, ACCENT, Label.HorizontalAlign.CENTER);
      if (detail === null) {
        modal.addLabel("ShelfPriceEmpty", "请选择左侧商品后调整零售价。", 20, rightCenter, top - 92, rightWidth, 40, MUTED, Label.HorizontalAlign.CENTER);
        return;
      }
      modal.addLabel(
        "ShelfItemName", `${detail.name} [${stockStatusLabel(detail.stockStatus)}] · 参考价 ${formatYuan(detail.referenceRetailPriceCents)}/${detail.unit}`, 20,
        rightCenter, top - 40, rightWidth - 20, 30, stockColor(detail.stockStatus), Label.HorizontalAlign.CENTER,
      );
      modal.addLabel(
        "ShelfStock",
        `当前实际 ${formatYuan(detail.actualPriceCents)} · 货架 ${detail.shelfQuantity}/${view.capacity} · 预留 ${detail.reservedQuantity} · 可售 ${detail.availableQuantity} · 仓库 ${detail.warehouseQuantity}`,
        16, rightCenter, top - 68, rightWidth, 26, GOLD, Label.HorizontalAlign.CENTER,
      );
      const priceNode = modal.addButton({
        x: rightCenter, y: top - 108, width: rightWidth - 20, height: 34,
        text: `拟设零售价 ${formatYuan(detail.proposedPriceCents)} · 当前实际 ${formatYuan(detail.actualPriceCents)}${detail.priceDirty ? "（草稿未生效）" : ""} · 点击输入`,
        fontSize: 16, fill: ROW_FILL, stroke: ROW_STROKE, textColor: detail.priceDirty ? GOLD : TEXT,
        onClick: () => this.act(() => this.controller.openPriceEditor()),
      });
      const proposedPriceLabel = priceNode.getChildByName("ButtonLabel")!.getComponent(Label)!;
      const grossMarginLabel = modal.addLabel(
        "GrossMargin",
        `${detail.priceBelowCost ? "低于进货价（促销提醒） · " : ""}按配置进价预计单件毛利 ${formatYuan(detail.proposedUnitGrossProfitCents)} · 毛利率 ${(detail.proposedGrossMarginPercentTenths / 10).toFixed(1)}%`,
        15, rightCenter, top - 136, rightWidth - 20, 24, detail.priceBelowCost ? RED : GREEN, Label.HorizontalAlign.CENTER,
      );
      modal.addSlider("PriceSlider", {
        x: rightCenter, y: top - 178, width: rightWidth - 120, height: 56,
        value: priceCentsToSliderFraction(detail.proposedPriceCents, detail.priceSliderMinCents, detail.priceSliderMaxCents),
        fill: new Color(255, 196, 90, 255),
        onInput: (fraction) => {
          this.controller.setShelfPriceFromSlider(fraction);
          const live = this.controller.getShelfView()?.detail;
          if (live === null || live === undefined) return;
          proposedPriceLabel.string = `拟设零售价 ${formatYuan(live.proposedPriceCents)} · 当前实际 ${formatYuan(live.actualPriceCents)}${live.priceDirty ? "（草稿未生效）" : ""}`;
          proposedPriceLabel.color = live.priceDirty ? GOLD : TEXT;
          grossMarginLabel.string = `${live.priceBelowCost ? "低于进货价（促销提醒） · " : ""}按配置进价预计单件毛利 ${formatYuan(live.proposedUnitGrossProfitCents)} · 毛利率 ${(live.proposedGrossMarginPercentTenths / 10).toFixed(1)}%`;
          grossMarginLabel.color = live.priceBelowCost ? RED : GREEN;
        },
        onCommit: () => this.afterAction(),
      });
      const priceY = top - 224;
      const quickPrices: readonly [string, number][] = [
        ["进货价", detail.basePurchasePriceCents],
        ["参考价", detail.referenceRetailPriceCents],
        ["参考+20%", Math.round(detail.referenceRetailPriceCents * 1.2)],
      ];
      quickPrices.forEach(([text, price], index) => {
        modal.addButton({
          x: rightLeft + [46, 124, 206][index]!, y: priceY, width: [72, 76, 88][index]!, height: 40, text, fontSize: 15,
          onClick: () => this.act(() => this.controller.previewShelfPrice(price)),
        });
      });
      for (const [text, delta, index] of [["−¥0.01", -1, 0], ["+¥0.01", 1, 1]] as const) {
        modal.addButton({
          x: rightLeft + 292 + index * 84, y: priceY, width: 80, height: 40, text, fontSize: 15,
          fill: WARN_FILL, stroke: WARN_STROKE,
          onClick: () => this.act(() => this.controller.nudgeShelfPrice(delta)),
        });
      }
      modal.addButton({
        x: rightLeft + 486, y: priceY, width: 120, height: 40, text: "下架未预留", fontSize: 15,
        fill: WARN_FILL, stroke: WARN_STROKE,
        onClick: () => this.act(() => this.controller.removeAllAvailableSelected()),
      });
      modal.addButton({
        x: rightLeft + 666, y: priceY, width: 150, height: 40, text: "确认定价", fontSize: 18,
        fill: PRIMARY_FILL, stroke: PRIMARY_STROKE, textColor: GREEN,
        onClick: () => this.act(() => this.controller.confirmShelfPrice()),
      });
      modal.addLabel(
        "ShelfNote",
        `滑动仅改草稿；确认才调用改价。滑条 ${formatYuan(detail.priceSliderMinCents)}–${formatYuan(detail.priceSliderMaxCents)}；±¥0.01 可越界精调；锁价订单不受影响。`,
        13, rightCenter, top - 272, rightWidth - 6, 22, MUTED, Label.HorizontalAlign.CENTER,
      );
      return;
    }

    modal.addLabel(
      "ShelfHeader", `${view.shelfName}${view.isFull ? " · 整体[已满]" : ""}  占用 ${view.usedQuantity}/${view.capacity} · 可上架 ${view.remainingCapacity}`, 18,
      rightCenter - 75, top, rightWidth - 180, 34, ACCENT, Label.HorizontalAlign.CENTER,
    );
    modal.addButton({
      x: rightLeft + rightWidth - 82, y: top, width: 164, height: 36,
      text: this.controller.getAutoRestockPricingMode() === "reference" ? "一键补货 · 参考价" : "一键补货 · 保持价", fontSize: 15,
      fill: PRIMARY_FILL, stroke: PRIMARY_STROKE, textColor: GREEN,
      onClick: () => this.act(() => this.controller.executeStoreAutoRestock()),
    });
    modal.addButton({
      x: rightLeft + rightWidth - 68, y: top - 32, width: 138, height: 26,
      text: this.controller.getAutoRestockPricingMode() === "reference" ? "改：保持售价" : "改：参考售价", fontSize: 13,
      fill: WARN_FILL, stroke: WARN_STROKE,
      onClick: () => this.act(() => { this.controller.toggleAutoRestockPricingMode(); }),
    });
    if (detail === null) {
      modal.addLabel("ShelfEmpty", "当前没有可管理的商品。", 22, rightCenter, top - 90, rightWidth, 40, MUTED, Label.HorizontalAlign.CENTER);
      return;
    }
    modal.addLabel(
      "ShelfItemName", `${detail.name} [${stockStatusLabel(detail.stockStatus)}] · 参考价 ${formatYuan(detail.referenceRetailPriceCents)}/${detail.unit}`, 21,
      rightCenter - 65, top - 36, rightWidth - 160, 30, stockColor(detail.stockStatus), Label.HorizontalAlign.CENTER,
    );
    modal.addLabel(
      "ShelfStock",
      `货架 ${detail.shelfQuantity}/${view.capacity} · 预留 ${detail.reservedQuantity} · 可用 ${detail.availableQuantity} · 仓库 ${detail.warehouseQuantity}`,
      16, rightCenter, top - 64, rightWidth, 26, GOLD, Label.HorizontalAlign.CENTER,
    );
    const restockDraft = detail.restockDraftQuantity;
    const restockSummaryLabel = modal.addLabel(
      "RestockSummary",
      `补货数量 ${restockDraft} ${detail.unit} · 最多 ${detail.maxRestockQuantity} · 补货后仓库 ${detail.warehouseAfterRestock} · 预计货架 ${view.usedQuantity + restockDraft}/${view.capacity}`,
      16, rightCenter, top - 91, rightWidth - 20, 24,
      detail.warehouseAfterRestock < 0 ? RED : TEXT, Label.HorizontalAlign.CENTER,
    );
    if (view.isFull && detail.maxRestockQuantity <= 0) {
      modal.addLabel("ShelfFullInline", "货架已满，不能再补入；请到“定价”页下架未预留商品腾出容量。", 15, rightCenter, top - 114, rightWidth - 20, 24, ORANGE, Label.HorizontalAlign.CENTER);
    }
    const canRestock = detail.maxRestockQuantity > 0;
    modal.addSlider("RestockSlider", {
      x: rightCenter, y: top - 132, width: rightWidth - 120, height: 56,
      value: canRestock ? restockDraft / detail.maxRestockQuantity : 0,
      disabled: !canRestock,
      onInput: (fraction) => {
        this.controller.setShelfQuantityFromSlider(fraction);
        const live = this.controller.getShelfView();
        const active = live?.detail;
        if (live === null || live === undefined || active === null || active === undefined) return;
        restockSummaryLabel.string = `补货数量 ${active.restockDraftQuantity} ${active.unit} · 最多 ${active.maxRestockQuantity} · 补货后仓库 ${active.warehouseAfterRestock} · 预计货架 ${live.usedQuantity + active.restockDraftQuantity}/${live.capacity}`;
        restockSummaryLabel.color = active.warehouseAfterRestock < 0 || live.usedQuantity + active.restockDraftQuantity > live.capacity ? RED : TEXT;
      },
      onCommit: () => this.afterAction(),
    });
    const controlsY = top - 187;
    modal.addLabel("RestockLabel", "数量", 17, rightLeft + 24, controlsY, 44, 30, TEXT);
    modal.addButton({
      x: rightLeft + 68, y: controlsY, width: 44, height: 40, text: "-", fontSize: 24, disabled: !canRestock,
      onClick: () => this.act(() => this.controller.setShelfQuantity(Math.max(0, restockDraft - 1))),
    });
    modal.addButton({
      x: rightLeft + 122, y: controlsY, width: 44, height: 40, text: "+", fontSize: 24, disabled: !canRestock,
      onClick: () => this.act(() => this.controller.setShelfQuantity(Math.min(detail.maxRestockQuantity, restockDraft + 1))),
    });
    const restockQuick: readonly [string, number][] = [["10件", 10], ["20件", 20], ["填满草稿", detail.maxRestockQuantity]];
    restockQuick.forEach(([text, quantity], index) => {
      modal.addButton({
        x: rightLeft + 186 + index * 78, y: controlsY, width: 74, height: 40, text, fontSize: 16, disabled: !canRestock,
        onClick: () => this.act(() => this.controller.setShelfQuantity(Math.min(detail.maxRestockQuantity, quantity))),
      });
    });
    modal.addButton({
      x: rightLeft + 430, y: controlsY, width: 112, height: 42, text: "一键补满", fontSize: 18, disabled: !canRestock,
      onClick: () => this.act(() => this.controller.fillShelfToCapacity()),
    });
    modal.addButton({
      x: rightLeft + 536, y: controlsY, width: 86, height: 42, text: "输入数量", fontSize: 15, disabled: !canRestock,
      onClick: () => this.act(() => this.controller.openRestockQuantityEditor()),
    });
    modal.addButton({
      x: rightLeft + rightWidth - 84, y: controlsY, width: 160, height: 44, text: "补货上架", fontSize: 21,
      fill: PRIMARY_FILL, stroke: PRIMARY_STROKE, textColor: GREEN, disabled: !canRestock,
      onClick: () => this.act(() => this.controller.restockSelected()),
    });
    modal.addLabel(
      "ShelfRestockNote", "补货只移动库存，不改售价；要修改零售价请切到“定价”页。一键补货按顶部所选策略应用到全店。",
      15, rightCenter, top - 252, rightWidth - 20, 26, MUTED, Label.HorizontalAlign.CENTER,
    );
  }

  private renderCheckout(kind: string): void {
    if (this.controller.isOfficialCheckout()) { this.renderOfficialCheckout(); return; }
    const modal = this.modal;
    const view = this.controller.getCheckoutView();
    if (modal === null || view === null) return;
    const w = modal.width;
    const top = modal.height / 2 - 78;
    const colW = (w - 90) / 2;
    const leftX = -w / 2 + 30;
    const leftCenter = leftX + colW / 2;
    const rightCenter = w / 2 - 30 - colW / 2;
    modal.addLabel("TrialHeader", "试营业顾客（临时测试标识，不是随机顾客）", 19, leftCenter, top, colW, 34, GOLD, Label.HorizontalAlign.CENTER);
    const buttonY = this.feedbackY(kind) + 92;
    const order = view.order;
    const receipt = view.receipt;
    if (order !== null) {
      modal.addLabel(
        "TrialOrderState", order.status === "reserved" ? "已预留 · 待开始收银" : "收银中 · 付款方式：现金（模拟）", 24,
        leftCenter, top - 48, colW, 38, order.status === "reserved" ? ACCENT : GOLD, Label.HorizontalAlign.CENTER,
      );
      modal.addLabel("TrialOrderId", `订单 ${order.orderId} · 顾客 ${order.customerId}`, 17, leftCenter, top - 82, colW, 28, MUTED, Label.HorizontalAlign.CENTER);
      let y = top - 130;
      for (const line of order.lines) {
        modal.addRect(`TrialLineBox_${line.itemId}`, leftCenter, y, colW - 40, 58, ROW_FILL, ROW_STROKE);
        modal.addLabel("TrialLineName", `${line.name} × ${line.quantity}`, 23, leftCenter - 120, y, 280, 34, TEXT);
        modal.addLabel("TrialLinePrice", `${formatYuan(line.unitPriceCents)} / ${line.unit}`, 18, leftCenter - 100, y - 22, 240, 24, MUTED);
        modal.addLabel("TrialLineTotal", formatYuan(line.lineTotalCents), 24, leftCenter + 160, y, 190, 34, GOLD, Label.HorizontalAlign.RIGHT);
        y -= 72;
      }
      modal.addLabel("TrialReceivable", `应收金额 ${formatYuan(order.totalCents)}`, 30, leftCenter, y - 8, colW - 40, 44, GREEN, Label.HorizontalAlign.CENTER);
      modal.addLabel("TrialPaymentNote", "收银金额由系统自动计算；不要求玩家手动找零。", 17, leftCenter, y - 46, colW - 40, 28, MUTED, Label.HorizontalAlign.CENTER);
      if (order.status === "reserved") {
        modal.addButton({
          x: leftCenter, y: buttonY, width: 300, height: 58, text: "开始收银", fontSize: 25,
          fill: PRIMARY_FILL, stroke: PRIMARY_STROKE, textColor: GREEN,
          onClick: () => this.act(() => this.controller.beginServingPendingOrder()),
        });
      } else {
        modal.addButton({
          x: leftCenter, y: buttonY, width: 360, height: 58, text: "确认收款并完成交易", fontSize: 25,
          fill: PRIMARY_FILL, stroke: PRIMARY_STROKE, textColor: GREEN,
          onClick: () => this.act(() => this.controller.completePendingCheckout()),
        });
      }
      modal.addLabel("TrialCancelNote", "关闭收银台将明确取消未完成订单并释放全部预留库存，不产生收入。", 17, leftCenter, buttonY - 48, colW - 20, 28, MUTED, Label.HorizontalAlign.CENTER);
    } else if (receipt !== null) {
      const first = view.firstSaleCelebration;
      modal.addLabel(
        "ReceiptTitle", first ? "小店的第一笔生意！" : "交易完成", first ? 29 : 32,
        leftCenter, top - (first ? 38 : 50), colW, 42, first ? GOLD : GREEN, Label.HorizontalAlign.CENTER,
      );
      if (first) {
        modal.addLabel(
          "FirstSaleSubtitle", `这是你在小城迈出的第一步 · +${formatYuan(receipt.revenueCents)}`, 20,
          leftCenter, top - 72, colW, 28, GREEN, Label.HorizontalAlign.CENTER,
        );
      }
      let y = top - 110;
      for (const line of receipt.lines) {
        modal.addLabel("ReceiptLine", `${line.name} × ${line.quantity} @ ${formatYuan(line.unitPriceCents)}`, 23, leftCenter, y, colW - 30, 34, TEXT, Label.HorizontalAlign.CENTER);
        y -= 44;
      }
      modal.addLabel("ReceiptRevenue", `销售收入 ${formatYuan(receipt.revenueCents)}`, 25, leftCenter, y - 16, colW - 40, 38, GOLD, Label.HorizontalAlign.CENTER);
      modal.addLabel("ReceiptCost", `商品成本 ${formatYuan(receipt.costOfGoodsSoldCents)}`, 24, leftCenter, y - 58, colW - 40, 36, TEXT, Label.HorizontalAlign.CENTER);
      modal.addLabel("ReceiptProfit", `本笔毛利润 ${formatYuan(receipt.grossProfitCents)}`, 28, leftCenter, y - 104, colW - 40, 42, GREEN, Label.HorizontalAlign.CENTER);
      if (first) {
        modal.addLabel(
          "FirstSaleAfter", `当前资金 ${formatYuan(view.walletBalanceCents)} · 剩余商品 ${view.remainingInventoryQuantity} 件`, 20,
          leftCenter, y - 146, colW - 30, 30, ACCENT, Label.HorizontalAlign.CENTER,
        );
      }
      modal.addLabel(
        "ReceiptSource", `数据来自真实销售结果 · 订单 ${receipt.orderId}`, 16,
        leftCenter, y - (first ? 182 : 148), colW - 40, 26, MUTED, Label.HorizontalAlign.CENTER,
      );
      modal.addButton({
        x: leftCenter, y: buttonY, width: 360, height: 58, text: "接待下一位试营业顾客", fontSize: 24,
        fill: PRIMARY_FILL, stroke: PRIMARY_STROKE, textColor: GREEN,
        onClick: () => this.act(() => this.controller.createTrialCustomerOrder()),
      });
    } else {
      modal.addLabel("TrialIdle", "当前没有进行中的试营业订单", 25, leftCenter, top - 70, colW - 30, 40, ACCENT, Label.HorizontalAlign.CENTER);
      modal.addLabel(
        "TrialRule",
        "试营业顾客仅用于验证完整经营链路：\n系统按实际可售货架库存生成合法预留订单，\n最多选购4件且不会超过可用库存；\n暂不实现真实顾客进店、寻路、排队与咨询。",
        21, leftCenter, top - 180, colW - 40, 180, MUTED, Label.HorizontalAlign.CENTER, true,
      );
      modal.addButton({
        x: leftCenter, y: buttonY, width: 360, height: 62, text: "接待试营业顾客", fontSize: 26,
        fill: PRIMARY_FILL, stroke: PRIMARY_STROKE, textColor: GREEN,
        onClick: () => this.act(() => this.controller.createTrialCustomerOrder()),
      });
      modal.addLabel("TrialIdleHint", "若货架没有可用商品，会显示正常缺货提示，不会生成超卖订单。", 17, leftCenter, buttonY - 52, colW - 30, 28, MUTED, Label.HorizontalAlign.CENTER);
    }

    const dividerTop = top + 4;
    const dividerBottom = this.feedbackY(kind) + 52;
    modal.addRect(
      "SummaryDivider", rightCenter - colW / 2, (dividerTop + dividerBottom) / 2,
      2, dividerTop - dividerBottom, ROW_STROKE,
    );
    modal.addLabel("SummaryTitle", "经营报告 · 当日摘要", 26, rightCenter, top, colW, 38, GOLD, Label.HorizontalAlign.CENTER);
    for (let index = 0; index < view.summaryRows.length; index += 1) {
      const row = view.summaryRows[index];
      if (row === undefined) continue;
      const y = top - 52 - index * 46;
      modal.addRect(`SummaryRow_${index}`, rightCenter, y, colW - 30, 40, index % 2 === 0 ? ROW_FILL : new Color(17, 34, 48, 220), ROW_STROKE);
      modal.addLabel(`SummaryLabel_${index}`, row.label, 20, rightCenter - colW / 2 + 155, y, 270, 32, TEXT);
      modal.addLabel(`SummaryValue_${index}`, row.value, 21, rightCenter + colW / 2 - 135, y, 240, 32, index >= 6 ? GREEN : GOLD, Label.HorizontalAlign.RIGHT);
    }
    modal.addLabel(
      "SummaryNote", "工资/租金未接入；毛利润 = 营业额 − 销售成本，不是净利润。", 17,
      rightCenter, top - 52 - view.summaryRows.length * 46 + 4, colW - 20, 32, MUTED, Label.HorizontalAlign.CENTER,
    );
  }

  private renderOfficialCheckout(): void {
    const modal = this.modal;
    const view = this.controller.getOfficialCheckoutView();
    if (modal === null || view === null) return;
    const w = modal.width;
    const tabY = modal.height / 2 - 78;
    const top = tabY - 34;
    const activeTab = this.controller.getCheckoutReportTab();
    const financeTotals = this.controller.getFinanceTotals();
    const unpaidText = financeTotals !== null && financeTotals.unpaidCents > 0
      ? ` · 待付 ${formatYuan(financeTotals.unpaidCents)}` : "";
    modal.addButton({
      x: -130, y: tabY, width: 230, height: 38, text: "收银与统计", fontSize: 18,
      fill: activeTab === "checkout" ? PRIMARY_FILL : ROW_FILL,
      stroke: activeTab === "checkout" ? PRIMARY_STROKE : ROW_STROKE,
      onClick: () => this.act(() => this.controller.setCheckoutReportTab("checkout")),
    });
    modal.addButton({
      x: 125, y: tabY, width: 260, height: 38, text: `经营账单${unpaidText}`, fontSize: 17,
      fill: activeTab === "bills" ? PRIMARY_FILL : ROW_FILL,
      stroke: activeTab === "bills" ? PRIMARY_STROKE : ROW_STROKE,
      onClick: () => this.act(() => this.controller.setCheckoutReportTab("bills")),
    });
    if (activeTab === "bills") {
      this.renderOperatingFinance(top);
      return;
    }
    modal.addLabel("OfficialCheckoutHeader", view.stationOccupied ? "收银员在岗 · 自动按游戏时间计时，无需重复点击确认" : "收银台", 20,
      0, top, w - 80, 32, ACCENT, Label.HorizontalAlign.CENTER);
    modal.addLabel("OfficialCheckoutWaiting", `等待顾客 ${view.waitingCount} 人 · 已完成 ${view.completedCount} 笔`, 19,
      -w / 4, top - 42, w / 2 - 40, 30, GOLD, Label.HorizontalAlign.CENTER);
    // 窄高（1400×600 等）只压缩行距并折叠到两条明细，不改字号；额外明细仍计入应收总额。
    const compact = modal.height < 640;
    const active = view.active;
    if (active === null) {
      modal.addLabel("OfficialCheckoutIdle", view.waitingCount > 0 ? "队首顾客尚未走到收银位置，请稍候。" : "当前没有到达收银位置的顾客。\n玩家可在店内等候、接待下一位，或暂离收银岗位。", 25,
        0, top - (compact ? 108 : 145), w - 120, 80, MUTED, Label.HorizontalAlign.CENTER);
    } else {
      const panelW = Math.min(760, w - 140);
      const panelTop = top - (compact ? 64 : 74);
      const panelBottom = compact ? -60 : -108;
      modal.addRect("OfficialCheckoutPanel", 0, (panelTop + panelBottom) / 2, panelW, panelTop - panelBottom, ROW_FILL, ROW_STROKE);
      const extraLines = active.lines.length > (compact ? 2 : 3) ? ` · 共 ${active.lines.length} 种商品` : "";
      modal.addLabel("OfficialCheckoutCustomer", `当前顾客 ${active.customerId.replace("customer_", "")} · ${active.paymentMethod === "cash" ? "现金" : "扫码"}支付（游戏内模拟）${extraLines}`, 22,
        0, top - (compact ? 87 : 94), panelW - 30, 34, TEXT, Label.HorizontalAlign.CENTER);
      const shownLines = active.lines.slice(0, compact ? 2 : 3);
      const lineStep = compact ? 24 : 30;
      let y = top - (compact ? 124 : 134);
      for (const line of shownLines) {
        const item = this.controller.getItemDisplayName(line.itemId);
        modal.addLabel("OfficialCheckoutLine", `${item} × ${line.quantity}    ${formatYuan(line.unitPriceCents * line.quantity)}`, 22,
          0, y, panelW - 60, 32, TEXT, Label.HorizontalAlign.CENTER);
        y -= lineStep;
      }
      const lastLineY = y + lineStep;
      const totalY = lastLineY - (compact ? 32 : 44);
      modal.addLabel("OfficialCheckoutTotal", `应收金额 ${formatYuan(active.totalCents)}`, 31,
        0, totalY, panelW - 40, 42, GREEN, Label.HorizontalAlign.CENTER);
      const percent = Math.floor(view.progressBps / 100);
      const pay = active.paymentMethod === "cash" ? "现金收银中" : "扫码收银中";
      const progressY = totalY - (compact ? 29 : 45);
      modal.addLabel("OfficialCheckoutProgress", `${pay} ${percent}%（${active.startedAtMinute} → ${active.completesAtMinute} 游戏分钟）`, 21,
        0, progressY, panelW - 40, 34, GOLD, Label.HorizontalAlign.CENTER);
      if (!compact) {
        modal.addSlider("OfficialCheckoutProgressBar", { x: 0, y: progressY - 33, width: panelW - 120, height: 28, value: view.progressBps / 10000,
          fill: new Color(255, 196, 90, 255), onInput: () => undefined, onCommit: () => undefined });
      }
    }
    const last = this.controller.getLastOfficialCheckoutResult();
    if (last !== null && active === null) {
      modal.addLabel("OfficialCheckoutLastReceipt", `最近结算：+${formatYuan(last.revenueCents)} · ${last.paymentMethod === "cash" ? "现金" : "扫码"} · 完成于游戏分钟 ${last.completedAtMinute}`, 19,
        0, -modal.height / 2 + 256, w - 100, 30, GREEN, Label.HorizontalAlign.CENTER);
    }
    const stats = view.statistics;
    modal.addLabel("OfficialCheckoutReport",
      `经营统计 · 到访 ${stats.arrivals} · 成交 ${stats.served} · 缺货离店 ${stats.leftByReason.out_of_stock} · 价格过高 ${stats.leftByReason.price_too_high} · 等待过久 ${stats.leftByReason.queue_timeout + stats.leftByReason.patience_exhausted}`,
      17, 0, -modal.height / 2 + 166, w - 80, 28, MUTED, Label.HorizontalAlign.CENTER);
    const finance = this.controller.getFinanceTotals();
    if (finance !== null) {
      const debt = finance.unpaidCents > 0;
      modal.addLabel("OfficialFinanceReport",
        `费用与净收益基础 · 已付工资 ${formatYuan(finance.wagesPaidCents)} · 已付房租 ${formatYuan(finance.rentPaidCents)} · 待付 ${formatYuan(finance.unpaidCents)}${finance.overdueCents > 0 ? `（逾期 ${formatYuan(finance.overdueCents)}，可从后续回款补缴）` : ""}`,
        16, 0, -modal.height / 2 + 190, w - 80, 28, debt ? new Color(255, 190, 120, 255) : MUTED, Label.HorizontalAlign.CENTER);
    }
    const quote = this.controller.getUpgradeQuote();
    if (!compact) {
      modal.addLabel("OfficialGrowthReport",
        quote.nextLevel === null
          ? `当前门店：${quote.currentName}（已达最高等级）`
          : `当前：${quote.currentName} → 下一等级：${quote.nextName} · 升级费 ${formatYuan(quote.costCents ?? 0)} · 真实成交 ${quote.completedSales}/${quote.requiredCompletedSales}${quote.reasons.length > 0 ? ` · ${quote.reasons.join("；")}` : " · 已满足升级条件"}`,
        16, 0, -modal.height / 2 + 214, w - 80, 28, quote.eligible ? GREEN : MUTED, Label.HorizontalAlign.CENTER);
    }
    modal.addButton({ x: -230, y: -modal.height / 2 + 108, width: 300, height: 52, text: "离开收银岗位", fontSize: 22,
      fill: WARN_FILL, stroke: WARN_STROKE,
      onClick: () => { this.controller.leaveCheckoutStation(); this.afterAction(); } });
    modal.addButton({ x: 220, y: -modal.height / 2 + 108, width: 360, height: 52,
      text: quote.nextLevel === null ? "已达最高门店等级" : `升级为${quote.nextName ?? ""} · ${formatYuan(quote.costCents ?? 0)}`, fontSize: 20,
      fill: quote.eligible ? PRIMARY_FILL : ROW_FILL, stroke: quote.eligible ? PRIMARY_STROKE : ROW_STROKE,
      onClick: () => this.act(() => { this.controller.upgradeShop(); }) });
    if (this.controller.getFeedback() === null) {
      modal.addLabel("OfficialCheckoutAutoNote", "本界面不冻结世界时钟；倒计时结束自动接待下一位，离开/关闭会取消当前订单；统一暂停时冻结。", 16,
        0, -modal.height / 2 + 64, w - 100, 28, MUTED, Label.HorizontalAlign.CENTER);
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
    modal.addLabel("FinanceWallet", `当前资金 ${formatYuan(view.walletBalanceCents)}`, 22, -w / 2 + 220, top, 380, 30, GREEN);
    modal.addLabel("FinanceTotals", `已付 ${formatYuan(totals.totalPaidCents)} · 待付 ${formatYuan(totals.unpaidCents)}${totals.overdueCents > 0 ? ` · 逾期 ${formatYuan(totals.overdueCents)}` : ""}`, 18,
      w / 2 - 340, top, 580, 30, totals.overdueCents > 0 ? ORANGE : GOLD, Label.HorizontalAlign.RIGHT);

    const cardGap = 18;
    const cardW = Math.floor((w - 48 - cardGap) / 2);
    const leftCenter = -w / 2 + 24 + cardW / 2;
    const rightCenter = w / 2 - 24 - cardW / 2;
    const cardY = top - 62;
    const drawSchedule = (name: string, schedule: FinanceScheduleView, center: number): void => {
      modal.addRect(`Finance${name}Card`, center, cardY, cardW, 74, ROW_FILL, ROW_STROKE);
      modal.addLabel(`Finance${name}Title`, `下一次${schedule.kindLabel} · ${schedule.statusLabel}`, 19, center, cardY + 16, cardW - 36, 26, GOLD, Label.HorizontalAlign.CENTER);
      modal.addLabel(`Finance${name}Value`, `${formatYuan(schedule.amountCents)} · ${schedule.dueLabel}到期`, 22, center, cardY - 15, cardW - 36, 30, TEXT, Label.HorizontalAlign.CENTER);
    };
    drawSchedule("Wage", view.nextWage, leftCenter);
    drawSchedule("Rent", view.nextRent, rightCenter);

    const unpaid = view.bills.filter((bill) => bill.canPay);
    const paid = view.bills.filter((bill) => !bill.canPay);
    const visibleBills = [...unpaid.slice(0, 4), ...paid.slice(0, 2)];
    const rowsTop = top - 130;
    const rowsBottom = -h / 2 + 100;
    if (visibleBills.length === 0) {
      modal.addLabel("FinanceBillsEmpty", "暂无已生成账单；到期前会自动出现在这里。", 21, 0, (rowsTop + rowsBottom) / 2, w - 100, 40, MUTED, Label.HorizontalAlign.CENTER);
    } else {
      const rowStep = Math.min(54, (rowsTop - rowsBottom) / Math.max(1, visibleBills.length));
      const rowH = Math.max(28, rowStep - 4);
      visibleBills.forEach((bill, index) => {
        const cy = rowsTop - rowStep * index - rowStep / 2;
        const overdue = bill.status === "overdue";
        modal.addRect(`FinanceBillRow_${bill.billId}`, 0, cy, w - 80, rowH, overdue ? new Color(58, 35, 24, 245) : ROW_FILL,
          overdue ? ORANGE : ROW_STROKE);
        modal.addLabel(`FinanceBillName_${bill.billId}`, `${bill.kindLabel} · ${bill.dueLabel}到期`, 18,
          -w / 2 + 230, cy, 360, 28, TEXT, Label.HorizontalAlign.LEFT);
        modal.addLabel(`FinanceBillAmount_${bill.billId}`, formatYuan(bill.amountCents), 19,
          -w / 2 + 500, cy, 140, 28, GOLD, Label.HorizontalAlign.RIGHT);
        const stateText = bill.status === "paid"
          ? `已支付 · ${bill.paidAtLabel ?? ""}`
          : bill.status === "upcoming" ? "即将到期"
            : bill.status === "overdue" ? `已逾期 · 宽限至 ${bill.graceUntilLabel}`
              : `待支付 · 宽限至 ${bill.graceUntilLabel}`;
        modal.addLabel(`FinanceBillState_${bill.billId}`, stateText, 15, 100, cy, 260, 28,
          bill.status === "paid" ? GREEN : overdue ? ORANGE : bill.status === "upcoming" ? ACCENT : GOLD,
          Label.HorizontalAlign.CENTER);
        if (bill.canPay) {
          modal.addButton({
            x: w / 2 - 130, y: cy, width: 138, height: Math.min(36, rowH), text: "补缴", fontSize: 18,
            fill: overdue ? WARN_FILL : PRIMARY_FILL, stroke: overdue ? WARN_STROKE : PRIMARY_STROKE,
            onClick: () => this.act(() => this.controller.payOperatingBill(bill.billId)),
          });
        }
      });
    }
    const hidden = view.bills.length - visibleBills.length;
    if (this.controller.getFeedback() === null) {
      modal.addLabel("FinanceRulesNote",
        `到期自动尝试支付；余额不足转入宽限，逾期后可在此补缴；同一账单不会重复扣款。${hidden > 0 ? ` 其余 ${hidden} 笔见总览。` : ""}`,
        15, 0, -h / 2 + 34, w - 100, 24, MUTED, Label.HorizontalAlign.CENTER);
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.modal?.destroy();
    this.modal = null;
  }
}
