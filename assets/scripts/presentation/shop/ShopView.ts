import {adjustManualPlanLine,MANUAL_BOX_CAPACITY} from "../manual-work/ManualWorkDisplayModel";
import type {PlayerRestockLine} from "../../application/work/PlayerWorkService";
import { Graphics, Label, Node, view } from "cc";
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
  stockChartScale,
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
  addShopMeter,
  buttonLabel,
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
    private viewport: CameraViewport,
    private readonly controller: ShopUiController,
    private readonly onChanged: () => void,
    /** TASK-008E：弹窗头部“存档”入口；由 GameBootstrap 接 openInGameSaveMenu，不经过 ShopUiController。 */
    private readonly onOpenSaveMenu?: () => void,
  ) {}

  /** 窗口变化时即使暂停也要重排已打开的弹窗，保留草稿与滚动位置。 */
  public refreshViewport(): void {
    if (this.destroyed || this.modal === null) return;
    const { width, height } = view.getVisibleSize();
    if (width > 0 && height > 0 && (this.viewport.width !== width || this.viewport.height !== height)) this.render();
  }

  // Rebuilding the checkout body between press and release drops the click.
  private heldCheckoutBody: Node | null = null;
  private manualInventoryPage:"plan"|"stock"="plan";
  private manualShelf:string|null=null;
  private manualDraft:readonly PlayerRestockLine[]=[];
  private manualTargetPage=0;private manualLinePage=0;private manualStockPage=0;
  private confirmCheckoutCancelOrderId:string|null=null;
  public isCheckoutPressed(): boolean {
    return this.heldCheckoutBody !== null && this.modal?.bodyRoot === this.heldCheckoutBody;
  }

  public render(): void {
    this.heldCheckoutBody = null;
    if (this.destroyed) return;
    const kind = this.controller.getActiveModal();
    if (kind === null) {
      this.modal?.destroy();
      this.modal = null;
      this.modalKey = "";
      this.lastKind = null;
      this.manualInventoryPage="plan";this.manualShelf=null;this.manualDraft=[];this.manualTargetPage=0;this.manualLinePage=0;this.manualStockPage=0;this.confirmCheckoutCancelOrderId=null;
      this.resetScroll();
      return;
    }
    const title = kind === "purchase"
      ? "农贸市场 · 批发采购"
      : kind === "inventory"
        ? "库存总览"
        : kind === "shelf"
          ? "货架管理 · 陈列与定价"
          : this.controller.isOfficialCheckout()
            ? this.controller.getCheckoutReportTab() === "bills" ? "收银台 · 经营账单" : this.controller.getCheckoutReportTab()==="devices"?"收银设备 · 独立采购":"收银台 · 正式营业"
            : "收银台 · 试营业顾客";
    const { width, height } = view.getVisibleSize();
    if (width > 0 && height > 0) this.viewport = { width, height };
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
    if (this.controller.isOfficialCheckout()) {
      const release = () => { if (this.heldCheckoutBody === root) this.heldCheckoutBody = null; };
      root.on(Node.EventType.TOUCH_START, () => { this.heldCheckoutBody = root; }, this, true);
      root.on(Node.EventType.TOUCH_END, release, this, true);
      root.on(Node.EventType.TOUCH_CANCEL, release, this, true);
    }
    if (this.controller.getNumericEditor() !== null) {
      this.modal.setTitle("");
      this.renderNumericEditor(root);
      return;
    }
    if (kind === "purchase") this.renderPurchase(root);
    else if (kind === "inventory") {if(this.controller.isManualWork())this.renderManualInventory(root);else this.renderInventory(root);}
    else if (kind === "shelf") this.renderShelf(root);
    else this.renderCheckout(kind);
    if (kind === "checkout") this.renderFeedback(kind);
    // A non-paused v16 report rebuilds a full-size interactive body each game minute.
    // Keep the real persistent header above that body for pointer hit-testing, not just visually.
    if(this.controller.isCheckoutReportOnly()){
      const panel=this.modal.panel;
      for(const name of ["ModalTitle","Button_存档","Button_关闭"]){const header=panel.getChildByName(name);if(header)header.setSiblingIndex(panel.children.length-1);}
    }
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
    const summaryRightText = (v: typeof view): string => `购后余额  ${formatYuan(v.projectedBalanceCents)}`;
    const font = compact ? 14 : 17;
    addShopLabel(root, "PurchaseFunds", `资金  ${formatYuan(view.walletBalanceCents)}`, font, p.summary.left, GREEN);
    stockSymbol(root, p.left.x - 161, p.summary.center.y, false);
    const capacityText = (qty: number) => `仓库  ${view.warehouseUsed + qty} / ${view.warehouseCapacity}`;
    const capacity = addShopLabel(root, "PurchaseCapacity", capacityText(view.draftQuantity), font,
      { ...p.summary.center, x: p.left.x - 54, width: 160 }, TEXT);
    const updateCapacity = addShopMeter(root, "WarehouseMeter",
      { x: p.left.x + 145, y: p.summary.center.y, width: 220, height: 11 },
      view.warehouseUsed, view.warehouseCapacity, view.draftQuantity);
    const summaryRight = addShopLabel(root, "PurchaseTotal", summaryRightText(view), font,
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
      // 展开数量栏或从右侧换商品时，只滚到足以露出整行的位置。
      if (selectedLine) {
        const top = view.visibleLines.indexOf(selectedLine) * rowMetrics.rowPitch;
        this.scroll.purchaseList = Math.max(top + rowMetrics.rowPitch - listHeight, Math.min(top, this.scroll.purchaseList));
      }
      const listScroll = addShopScrollAreaForPurchase(root, p, listCenterY, listHeight, contentHeight, this.scroll.purchaseList, (offset) => { this.scroll.purchaseList = offset; });
      this.scroll.purchaseList = listScroll.offset;
      const rowWidth = p.left.width - 12;
      view.visibleLines.forEach((line, index) => {
        const rowY = contentHeight / 2 - index * rowMetrics.rowPitch - rowMetrics.rowPitch / 2;
        addPurchaseProductRow({
          parent: listScroll.content, x: 0, y: rowY, rowWidth, rowHeight: rowMetrics.rowBoxHeight,
          line, selected: line.itemId === view.selectedItemId, compact,
          onSelect: () => this.act(() => this.controller.selectPurchaseItem(line.itemId)),
          onAdd: () => this.act(() => this.controller.stepPurchaseQuantity(line.itemId, 1)),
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
              cartHandle.refresh?.(live);
              if (confirmLabel) confirmLabel.string = `确认采购   ${formatYuan(live.draftTotalCents)}`;
              footerHint.string = `已选  ${live.cartLines.length} 种  /  ${live.draftQuantity} 件`;
              footerHint.color = MUTED;
              capacity.string = capacityText(live.draftQuantity);
              updateCapacity(live.warehouseUsed, live.warehouseCapacity, live.draftQuantity);
              summaryRight.string = summaryRightText(live);
              summaryRight.color = live.projectedBalanceCents < 0 ? RED : GOLD;
            }
          },
          onSliderCommit: () => this.afterAction(),
        },
      });
    }

    // —— 右列：TASK-017 全库存进度总览（全部库存条目 + 当前库存/本次购买进度条） ——
    const cartHandle = addShopCartPanel({
      parent: root, layout, view, initialScrollOffset: this.scroll.cart,
      onScroll: (offset) => { this.scroll.cart = offset; },
      onSelectItem: (itemId) => this.act(() => {
        if (!view.visibleLines.some(line => line.itemId === itemId)) {
          this.controller.setPurchaseCategoryFilter(null);
          this.scroll.purchaseList = 0;
        }
        this.controller.selectPurchaseItem(itemId);
      }),
    });
    this.scroll.cart = cartHandle.offset;

    // —— footer：固定内底；左清空 / 中轻量提示或反馈 / 右确认采购 ——
    addShopButton(root, {
      name: "PurchaseClearDraft", box: p.footer.clear, text: "清空", fontSize: compact ? 15 : 18, tone: "wood",
      onClick: () => this.act(() => this.controller.clearPurchaseDraft()),
    });
    const hint = p.footer.hint;
    const start = hint.x - hint.width / 2;
    const batchWidth = compact ? 192 : 220;
    const scope = view.selectedCategoryId === null ? "全部" : "本类";
    addShopButton(root, {
      name: "PurchaseBatch", text: `一键进货 · ${scope}各 +1`, fontSize: compact ? 15 : 18, tone: "wood",
      box: { ...p.footer.clear, x: start + batchWidth / 2, width: batchWidth },
      disabled: !view.visibleLines.length,
      onClick: () => this.act(() => this.controller.addPurchaseBatch()),
    });
    addShopButton(root, {
      name: "PurchaseBatchFive", text: `${scope}各 +5`, fontSize: compact ? 15 : 18, tone: "wood",
      box: { ...p.footer.clear, x: start + batchWidth + 55, width: 90 },
      disabled: !view.visibleLines.length,
      onClick: () => this.act(() => this.controller.addPurchaseBatch(5)),
    });
    const inset = batchWidth + 115;
    const feedback = this.controller.getFeedback();
    const footerHint = addShopLabel(
      root, "PurchaseFooterHint",
      feedback !== null ? feedback.message : view.draftQuantity ? `已选  ${view.cartLines.length} 种  /  ${view.draftQuantity} 件` : "点商品选数量",
      feedback !== null ? (compact ? 12 : 14) : (compact ? 12 : 15),
      { ...hint, x: hint.x + inset / 2, width: hint.width - inset },
      feedback !== null ? feedbackColor(feedback.kind) : MUTED,
      Label.HorizontalAlign.CENTER,
    );
    const confirm = addShopButton(root, {
      name: "PurchaseConfirm", box: p.footer.confirm, text: `确认采购   ${formatYuan(view.draftTotalCents)}`, disabled: view.draftQuantity === 0,
      fontSize: compact ? 17 : 21, tone: "primary",
      onClick: () => this.act(() => this.controller.submitPurchase()),
    });
    const confirmLabel = buttonLabel(confirm);
  }

  // —————————————————————————————— 库存（沿用 TASK-008C 信息，换主题 + 安全区） ——————————————————————————————
  private renderManualInventory(root:Node):void{
    const modal=this.modal;if(!modal)return;const w=modal.width,h=modal.height,inner=w-50,top=h/2-72,y=(row:number)=>top-row*Math.max(36,(h-164)/8);
    const btn=(name:string,text:string,x:number,row:number,width:number,click:()=>void,disabled=false,selected=false)=>addShopButton(root,{name,box:{x,y:y(row),width,height:36},text,fontSize:Math.min(18,Math.max(13,width/10)),tone:selected?"primary":"wood",disabled,onClick:click});
    btn("ManualInventoryPlan","搬运计划",-130,0,225,()=>{this.manualInventoryPage="plan";this.render();},false,this.manualInventoryPage==="plan");
    btn("ManualInventoryStock","库存详情",130,0,225,()=>{this.manualInventoryPage="stock";this.render();},false,this.manualInventoryPage==="stock");
    const label=(name:string,text:string,x:number,row:number,width:number,color=TEXT,font=18)=>modal.addLabel(name,text,font,x,y(row),width,30,color,Label.HorizontalAlign.CENTER);
    if(this.manualInventoryPage==="stock"){
      const v=this.controller.getInventoryView();if(!v)return;
      label("ManualStockSummary","仓库 "+v.warehouseUsed+"/"+v.warehouseCapacity+" · 全店货架 "+v.lines.reduce((n,l)=>n+l.shelfQuantity,0)+"/"+v.shelvesCapacity,0,1,inner,GOLD);
      const size=10,pages=Math.max(1,Math.ceil(v.lines.length/size));this.manualStockPage=Math.min(this.manualStockPage,pages-1);
      v.lines.slice(this.manualStockPage*size,(this.manualStockPage+1)*size).forEach((line,i)=>{
        const x=i<5?-inner/4:inner/4,row=2+i%5,cy=y(row);addShopBox(root,"ManualStock_"+line.itemId,{x,y:cy,width:inner/2-12,height:36},{fill:shopColor("inkRow"),stroke:shopColor("rowStroke"),strokeWidth:1,radius:6});
        modal.addProductIcon("ManualStockIcon_"+line.itemId,line.itemId,x-inner/4+30,cy);
        label("ManualStockName_"+line.itemId,line.name,x-inner/8+32,row,inner/4-25,TEXT,16);
        label("ManualStockCounts_"+line.itemId,"仓 "+line.warehouseQuantity+" · 架 "+line.shelfQuantity,x+inner/8-15,row,inner/4,GOLD,16);
      });
      btn("ManualStockPrev","‹",-150,7,110,()=>{this.manualStockPage=(this.manualStockPage+pages-1)%pages;this.render();},pages<2);
      label("ManualStockPage",(this.manualStockPage+1)+"/"+pages,0,7,100);
      btn("ManualStockNext","›",150,7,110,()=>{this.manualStockPage=(this.manualStockPage+1)%pages;this.render();},pages<2);return;
    }
    const plans=this.controller.getManualPlans(),actual=this.controller.getManualWorkView();const pageCount=Math.max(1,Math.ceil(plans.length/3));
    this.manualTargetPage=Math.min(this.manualTargetPage,pageCount-1);
    if(!plans.some(p=>p.shelfContainerId===this.manualShelf)){const first=plans.find(p=>p.quantity>0)??plans[0];this.manualShelf=first?.shelfContainerId??null;this.manualDraft=first?.lines.map(l=>({...l}))??[];}
    const plan=plans.find(p=>p.shelfContainerId===this.manualShelf);
    const cards=plans.slice(this.manualTargetPage*3,(this.manualTargetPage+1)*3),cw=(inner-24)/3;
    cards.forEach((p,i)=>{const x=-inner/2+cw/2+i*(cw+12);btn("ManualTarget_"+p.shelfContainerId,p.target.name+" · "+p.quantity+"件",x,1,cw,()=>{this.manualShelf=p.shelfContainerId;this.manualDraft=p.lines.map(l=>({...l}));this.manualLinePage=0;this.render();},false,p.shelfContainerId===this.manualShelf);addShopMeter(root,"ManualTargetCapacity_"+p.shelfContainerId,{x:x,y:y(1)-24,width:cw-40,height:8},p.target.used,p.target.capacity);});
    if(pageCount>1){btn("ManualTargetPrev","‹",-inner/2+36,2,72,()=>{this.manualTargetPage=(this.manualTargetPage+pageCount-1)%pageCount;this.render();});btn("ManualTargetNext","›",inner/2-36,2,72,()=>{this.manualTargetPage=(this.manualTargetPage+1)%pageCount;this.render();});}
    const lines=plan?.lines??[],linePages=Math.max(1,Math.ceil(lines.length/4));this.manualLinePage=Math.min(this.manualLinePage,linePages-1);
    const total=this.manualDraft.reduce((n,l)=>n+l.quantity,0);
    label("ManualBoxSummary","本趟装箱 "+total+"/"+MANUAL_BOX_CAPACITY,0,2,inner,GOLD,19);
    addShopMeter(root,"ManualBoxCapacity",{x:0,y:y(2)-24,width:240,height:10},total,MANUAL_BOX_CAPACITY);
    if(!lines.length)label("ManualNoPlans","没有可搬到此架的商品",0,4,inner,MUTED);
    if(plan)lines.slice(this.manualLinePage*4,(this.manualLinePage+1)*4).forEach((l,i)=>{
      const row=3+i,cy=y(row),count=this.manualDraft.find(x=>x.itemId===l.itemId)?.quantity??0;
      addShopBox(root,"ManualPlanRow_"+l.itemId,{x:0,y:cy,width:inner*.83,height:36},{fill:shopColor("inkRow"),stroke:shopColor("rowStroke"),strokeWidth:1,radius:6});
      modal.addProductIcon("ManualPlanIcon_"+l.itemId,l.itemId,-inner*.36,cy);
      label("ManualPlanName_"+l.itemId,this.controller.getItemDisplayName(l.itemId),-inner*.19,row,inner*.29,TEXT,16);
      btn("ManualMinus_"+l.itemId,"−",inner*.07,row,58,()=>{this.manualDraft=adjustManualPlanLine(plan,this.manualDraft,l.itemId,-1);this.render();},count<=0);
      label("ManualQuantity_"+l.itemId,count+"/"+l.quantity,inner*.20,row,90,GOLD,18);
      btn("ManualPlus_"+l.itemId,"+",inner*.34,row,58,()=>{this.manualDraft=adjustManualPlanLine(plan,this.manualDraft,l.itemId,1);this.render();},count>=l.quantity||total>=MANUAL_BOX_CAPACITY);
    });
    if(linePages>1){btn("ManualLinesPrev","‹",-inner*.4,7,65,()=>{this.manualLinePage=(this.manualLinePage+linePages-1)%linePages;this.render();});btn("ManualLinesNext","›",-inner*.30,7,65,()=>{this.manualLinePage=(this.manualLinePage+1)%linePages;this.render();});}
    const feedback=this.controller.getFeedback();if(feedback)label("ManualPlanFeedback",feedback.message,0,7,inner*.5,ORANGE,15);
    btn("ManualBeginRestock","装箱 "+total+"件",inner*.30,7,inner*.32,()=>{if(plan)this.act(()=>this.controller.beginManualRestock(plan.shelfContainerId,this.manualDraft));},!plan||total===0||actual?.phase!=="idle",true);
    label("ManualPlanHint",actual?.phase!=="idle"?"已有搬运工作 · 先完成或取消":"装箱 → 搬到目标货架 → E 上架",0,8,inner,MUTED,16);
  }
  private renderInventory(root: Node): void {
    const modal = this.modal;
    const view = this.controller.getInventoryView();
    if (modal === null || view === null) return;
    const layout = this.layout;
    const compact = layout.compact;
    const w = modal.width;
    const top = layout.body.top - (compact ? 14 : 16);
    const shelves = view.lines.reduce((n, l) => n + l.shelfQuantity, 0);
    const left = layout.content.left;
    for (const [x, shelf, amount, limit] of [
      [left + 20, false, view.warehouseUsed, view.warehouseCapacity],
      [left + w * 0.39, true, shelves, view.shelvesCapacity],
    ] as const) {
      stockSymbol(root, x, top, shelf);
      modal.addLabel(shelf ? "AllShelves" : "InventoryOccupancy", `${shelf ? "全店货架" : "仓库"}  ${amount}/${limit}`,
        compact ? 16 : 19, x + 110, top, 184, 32, TEXT, Label.HorizontalAlign.LEFT);
      addShopMeter(root, shelf ? "AllShelfMeter" : "Storage",
        { x: x + 180 + w * 0.067, y: top, width: w * 0.134, height: 13 }, amount, limit);
    }
    modal.addLabel("InventoryValue", `仓库成本 ${formatYuan(view.warehouseValueCents)}`, compact ? 16 : 19,
      layout.content.right - 124, top, 248, 32, GOLD, Label.HorizontalAlign.RIGHT);
    const scale = stockChartScale(view.lines.map(line => ({ ownedQuantity: line.warehouseQuantity, selectedQuantity: line.shelfQuantity })));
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
      const countsY = cy - (compact ? 10 : 15);
      addShopMeter(root, "Distribution", { x: left + 65 + colW * 0.17, y: countsY, width: colW * 0.34, height: compact ? 7 : 10 },
        line.warehouseQuantity, scale, line.shelfQuantity);
      modal.addLabel("Stored", `仓库 ${line.warehouseQuantity}`, compact ? 12 : 16, cx + 30, countsY, 84, 22, GREEN);
      modal.addLabel("Displayed", `全店货架 ${line.shelfQuantity}`, compact ? 12 : 16, cx + 122, countsY, 112, 22, GOLD);
      if (line.reservedQuantity > 0) modal.addLabel("Reserved", `预留 ${line.reservedQuantity}`, compact ? 12 : 15,
        cx + colW / 2 - 64, countsY, 90, 22, MUTED, Label.HorizontalAlign.RIGHT);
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
      modal.addLabel("InventoryHint", "仓库 → 全店货架     到货架旁按 E 或点「交互」", 12, 0, layout.footer.centerY, w - 140, 26, MUTED, Label.HorizontalAlign.CENTER);
    } else {
      modal.addLabel("InventoryHint", "仓库 → 全店货架     到货架旁按 E 或点「交互」", 17,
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
    const y = s.tabs[0].y;
    const x = s.tabs[1].x + s.tabs[1].width / 2 + 32;
    stockSymbol(root, x, y, true);
    this.modal?.addLabel("ShelfOccupancy", `本架 ${view.usedQuantity}/${view.capacity}`, compact ? 15 : 18, x + 74, y, 112, 30, TEXT);
    addShopMeter(root, "ShelfCapacity", {x: x + 196, y, width: 120, height: 12}, view.usedQuantity, view.capacity);
    // 顶部：补货 / 定价 主 Tab
    if(!this.controller.isManualWork())addShopButton(root, {
      name: "ShelfTabRestock", box: s.tabs[0], text: "补货", fontSize: compact ? 16 : 18,
      tone: isRestock ? "primary" : "ghost", onClick: () => switchTab("restock"),
    });
    addShopButton(root, {
      name: "ShelfTabPrice", box: s.tabs[1], text: "定价", fontSize: compact ? 16 : 18,
      tone: isRestock ? "ghost" : "primary", onClick: () => switchTab("price"),
    });
    // 右上：全店策略仅保留一个主按钮 + 轻量文字切换（保留原“一键补货/策略切换”两种语义）
    const pricingMode = this.controller.getAutoRestockPricingMode();
    if(!this.controller.isManualWork())addShopButton(root, {
      name: "ShelfAutoRestock", box: s.strategy.main, text: `全店一键补货 · ${pricingMode === "reference" ? "参考价" : "保持价"}`,
      fontSize: compact ? 13 : 15, tone: "primary", onClick: () => this.act(() => this.controller.executeStoreAutoRestock()),
    });
    if(!this.controller.isManualWork())addShopButton(root, {
      name: "ShelfToggleAutoRestockMode", box: s.strategy.toggle,
      text: pricingMode === "reference" ? "改：保持售价" : "改：参考售价", fontSize: compact ? 11 : 13, tone: "link",
      onClick: () => this.act(() => { this.controller.toggleAutoRestockPricingMode(); }),
    });
    if(this.controller.isManualWork())addShopLabel(root,"ManualShelfHint","在仓库装箱 · 到本架按 E 上架",compact?13:16,s.strategy.main,MUTED,Label.HorizontalAlign.CENTER);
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
          item, compact, capacity: view.capacity,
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
        manualWork:this.controller.isManualWork(),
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
    const deviceQuote=this.controller.getCheckoutDeviceQuote();
    const tabY = modal.height / 2 - (deviceQuote?96:72);
    const top = tabY - 36;
    const activeTab = this.controller.getCheckoutReportTab();
    const financeTotals = this.controller.getFinanceTotals();
    const unpaidText = financeTotals !== null && financeTotals.unpaidCents > 0 ? ` · 待付 ${formatYuan(financeTotals.unpaidCents)}` : "";
    if(deviceQuote){
      const tabs=[["CheckoutTabFront","收银与统计","checkout"],["CheckoutTabDaily","今日经营","daily"],["CheckoutTabBills","经营账单"+unpaidText,"bills"],["CheckoutTabDevices","设备采购","devices"]] as const;
      tabs.forEach(([name,text,tab],i)=>addShopButton(modal.bodyRoot,{name,box:{x:(i-1.5)*w*.23,y:tabY,width:w*.214,height:38},text,fontSize:compact?15:18,tone:activeTab===tab?"primary":"ghost",onClick:()=>this.act(()=>this.controller.setCheckoutReportTab(tab))}));
    }else{
    addShopButton(modal.bodyRoot, {
      name: "CheckoutTabFront", box: { x: -245, y: tabY, width: 230, height: 38 }, text: "收银与统计", fontSize: 18,
      tone: activeTab === "checkout" ? "primary" : "ghost",
      onClick: () => this.act(() => this.controller.setCheckoutReportTab("checkout")),
    });
    addShopButton(modal.bodyRoot, {
      name: "CheckoutTabBills", box: { x: 245, y: tabY, width: 260, height: 38 }, text: `经营账单${unpaidText}`, fontSize: 17,
      tone: activeTab === "bills" ? "primary" : "ghost",
      onClick: () => this.act(() => this.controller.setCheckoutReportTab("bills")),
    });
    addShopButton(modal.bodyRoot, {
      name: "CheckoutTabDaily", box: { x: -10, y: tabY, width: 200, height: 38 }, text: "今日经营", fontSize: 18,
      tone: activeTab === "daily" ? "primary" : "ghost",
      onClick: () => this.act(() => this.controller.setCheckoutReportTab("daily")),
    });
    }
    if(activeTab==="devices"&&deviceQuote){this.renderCheckoutDevice(top,deviceQuote,view);return;}
    if (activeTab === "daily") {
      const { summary: s, top: best, warehouse, shelves,restChairSpendingCents } = this.controller.getDailyReport();
      const rows:[string,number,string,number][] = [
        ["营业额", s.salesRevenueCents, "进货支出", s.purchaseSpendingCents],
        ["售出成本", s.costOfGoodsSoldCents, "经营费用", s.operatingExpenseCents],
        ["毛利", s.grossProfitCents, "净利润", s.netProfitCents],
        ["现金净变动", s.netCashChangeCents, "现存货值", s.remainingInventoryValueCents],
      ];
      if(deviceQuote)rows.push(["设备资本支出",s.equipmentCapitalSpendingCents??0,"当前现金",deviceQuote.walletCents]);
      const gap = Math.min(56, (top + modal.height / 2 - 105) / (rows.length+3));
      rows.forEach(([label, amount, other, value], i) => {
        const y = top - (i + 0.6) * gap;
        for (const [side, name, cents] of [[-1, label, amount], [1, other, value]] as const) {
          const x = side * w * 0.225;
          modal.addLabel("Daily" + name, name, compact ? 16 : 20, x, y, w * 0.38, 26, CREAM);
          modal.addLabel("Amount" + name, formatYuan(cents), compact ? 17 : 22, x, y, w * 0.38, 26,
            cents < 0 ? RED : GOLD, Label.HorizontalAlign.RIGHT);
        }
      });
      [`今日销量前三   ${best || "暂无成交"}`, `当前库存   仓库 ${warehouse} 件    全店货架 ${shelves} 件（含预留）`,
        this.controller.isControlledBackroomRest()?`休息椅支出 ${formatYuan(restChairSpendingCents)}（布局支出，不计经营净利）`:deviceQuote?"设备资本支出单列，不计经营净利润；现金已真实扣除。":"毛利扣经营费用得净利润。进货先减少现金，商品售出时才计成本。"].forEach((line, i) => {
        modal.addLabel("DailyNote" + i, line, compact ? 15 : 18, 0, top - (i + rows.length + .6) * gap, w - 70, 28,
          i === 0 ? GREEN : CREAM, Label.HorizontalAlign.CENTER);
      });
      return;
    }
    if (activeTab === "bills") { this.renderOperatingFinance(top); return; }
    const root = modal.bodyRoot;
    const active = view.active;
    const stats = view.statistics;
    const quote = this.controller.getUpgradeQuote();
    const bottom = -modal.height / 2 + (compact ? 100 : 130);
    const height = top - bottom;
    const width = (w - 88) / 2;
    const right = width / 2 + 10;
    const left = -right;
    const inner = width - 56;
    const center = Label.HorizontalAlign.CENTER;
    const y = (fraction: number) => top - height * fraction;
    for (const x of [left, right]) {
      addShopBox(root, "Dashboard", { x, y: y(0.5), width, height }, { fill: shopColor("inkPanel"), radius: 12 });
    }
    const titleSize = compact ? 17 : 21;
    const manual=this.controller.isManualWork(),owner=view.occupiedBy,release=this.controller.getManualCheckoutRelease(),pending=this.controller.isScheduledCheckoutPending();
    modal.addLabel("Station", manual ? (pending?"等待接班":owner==="player"?"你正在收银":owner?"员工收银中":"收银台空闲") : view.stationOccupied ? "自动收银" : "暂离", titleSize, left, y(0.1), inner, 28, GREEN);
    modal.addLabel("Waiting", `排队 ${view.waitingCount}    已结 ${view.completedCount} 笔`, titleSize, left, y(0.1), inner, 28, TEXT, Label.HorizontalAlign.RIGHT);
    if (active === null) {
      const last = this.controller.getLastOfficialCheckoutResult();
      modal.addLabel("Idle", view.waitingCount ? "顾客正在走来" : "等待顾客", compact ? 22 : 28,
        left, y(0.46), inner, 36, TEXT, center);
      modal.addLabel("LastSale", last ? `上一笔   +${formatYuan(last.revenueCents)}` : manual ? (owner ? "顾客到台后开始结账" : "先安排收银人员") : "顾客到达后自动结账",
        titleSize, left, y(0.65), inner, 30, last ? GREEN : MUTED, center);
    } else {
      const shown = compact ? 2 : 3;
      active.lines.slice(0, shown).forEach((line, index) => {
        const cy = y(0.24 + index * 0.115);
        const extra = index === shown - 1 && active.lines.length > shown ? `  等 ${active.lines.length} 种` : "";
        modal.addLabel("Item", `${this.controller.getItemDisplayName(line.itemId)} × ${line.quantity}${extra}`, titleSize, left, cy, inner, 26, TEXT);
        modal.addLabel("Amount", formatYuan(line.unitPriceCents * line.quantity), titleSize, left, cy, inner, 26, TEXT, Label.HorizontalAlign.RIGHT);
      });
      modal.addLabel("Due", `应收  ${formatYuan(active.totalCents)}`, compact ? 22 : 30, left, y(0.62), inner, 38, GREEN, center);
      modal.addLabel("Payment", `${active.paymentMethod === "cash" ? "现金" : "扫码"}   ${Math.floor(view.progressBps / 100)}%${deviceQuote?"  ·  "+active.lockedDurationMinutes+"分":""}`,
        titleSize, left, y(0.79), inner, 28, GOLD, center);
      addShopMeter(root, "PaymentProgress", { x: left, y: y(0.9), width: inner, height: 12 }, view.progressBps, 10000);
    }
    const reasons = stats.leftByReason;
    modal.addLabel("Traffic", `累计到店 ${stats.arrivals}    成交 ${stats.served}`, titleSize, right, y(0.1), inner, 28, TEXT);
    const metrics = [
      { name: "成交", count: stats.served, color: GREEN },
      { name: "缺货离店", count: reasons.out_of_stock, color: RED },
      { name: "价格过高", count: reasons.price_too_high, color: GOLD },
      { name: "等待过久", count: reasons.queue_timeout + reasons.patience_exhausted, color: ORANGE },
    ];
    metrics.forEach(({ name, count, color }, index) => {
      const cy = y(0.24 + index * 0.12);
      modal.addLabel("Metric", name, titleSize - 2, right, cy, inner, 24, MUTED);
      addShopMeter(root, "Rate", { x: right + 24, y: cy, width: inner - 160, height: 10 }, count, stats.arrivals, 0, color);
      modal.addLabel("Count", String(count), titleSize, right, cy, inner, 26, color, Label.HorizontalAlign.RIGHT);
    });
    const maxed = quote.nextLevel === null;
    modal.addLabel("ShopLevel", maxed ? quote.currentName : `${quote.currentName} → ${quote.nextName}`,
      titleSize, right, y(0.78), inner, 28, GOLD);
    if (!maxed) {
      modal.addLabel("Goal", `成交 ${quote.completedSales} / ${quote.requiredCompletedSales}`, titleSize - 2,
        right, y(0.78), inner, 26, TEXT, Label.HorizontalAlign.RIGHT);
      addShopMeter(root, "UpgradeProgress", { x: right, y: y(0.91), width: inner, height: 11 },
        quote.completedSales, Math.max(1, quote.requiredCompletedSales ?? 0));
    }
    const buttonY = bottom - (compact ? 30 : 38);
    const buttonHeight = compact ? 42 : 50;
    const reportOnly=this.controller.isCheckoutReportOnly();
    const canCancelActive = manual && !reportOnly && owner === "player" && active !== null && release !== "draining";
    const footerGap = 8, cancelWidth = canCancelActive ? Math.floor((width-footerGap)*.36) : 0;
    const leaveWidth = canCancelActive ? width-footerGap-cancelWidth : width;
    const leaveX = left-width/2+leaveWidth/2;
    const cancelX = left+width/2-cancelWidth/2;
    addShopButton(root,{
      name:"OfficialLeaveStation",box:{x:leaveX,y:buttonY,width:leaveWidth,height:buttonHeight},text:reportOnly?"返回现场":manual?(pending?"等待交接 · 返回现场":owner==="player"?(release==="draining"?"正在交接":active?"本单完成后离岗":"离开收银台"):owner?"员工收银中 · 关闭":"开始收银"):"离开收银台",fontSize:canCancelActive?(compact?14:20):titleSize,tone:"wood",
      onClick:()=>{if(manual&&!owner&&!pending&&!reportOnly){this.act(()=>this.controller.enterManualCheckout());return;}this.controller.leaveCheckoutStation();this.afterAction();},
    });
    if(canCancelActive&&active)addShopButton(root,{name:"ManualCancelCheckout",box:{x:cancelX,y:buttonY,width:cancelWidth,height:buttonHeight},text:this.confirmCheckoutCancelOrderId===active.orderId?"确认取消本单":"取消本单",fontSize:compact?13:17,tone:"ghost",onClick:()=>{const orderId=this.controller.getOfficialCheckoutView()?.active?.orderId;if(orderId!==active.orderId){this.confirmCheckoutCancelOrderId=null;this.render();return;}if(this.confirmCheckoutCancelOrderId!==orderId){this.confirmCheckoutCancelOrderId=orderId;this.render();return;}this.confirmCheckoutCancelOrderId=null;this.act(()=>this.controller.confirmCancelManualCheckout());}});
    addShopButton(root, {
      name: "OfficialUpgradeShop", box: { x: right, y: buttonY, width, height: buttonHeight },
      text: maxed ? "已达最高等级" : `${this.controller.isControlledBackroom()?"经营等级升级":deviceQuote?"扩大规模":"升级门店"}   ${formatYuan(quote.costCents ?? 0)}`, fontSize: titleSize,
      tone: quote.eligible ? "primary" : "ghost", disabled: maxed,
      onClick: () => this.act(() => this.controller.upgradeShop()),
    });
    if (this.controller.getFeedback() === null) {
      modal.addLabel("StationNote", reportOnly?"现场收银不受报表查看或关闭影响":manual?(pending?"等待员工完成当前工作 · 时间继续 · 离开待岗点会取消":owner==="player"?(release==="draining"?"正在完成本单，结束后自动离岗":"你正在收银 · 关闭只安全离岗"):owner?"员工正在收银 · 此处只读":"收银台空闲 · 可开始收银"):active ? "离开或关闭会取消当前订单" : "收银期间时间照常流动",
        15, 0, -modal.height / 2 + 26, w - 100, 24, active ? GOLD : MUTED, center);
    }
  }

  private renderCheckoutDevice(top:number,q:NonNullable<ReturnType<ShopUiController["getCheckoutDeviceQuote"]>>,view:NonNullable<ReturnType<ShopUiController["getOfficialCheckoutView"]>>):void{
    const modal=this.modal;if(!modal)return;
    const root=modal.bodyRoot,w=modal.width,compact=modal.height<640,bottom=-modal.height/2+(compact?90:112),h=top-bottom;
    const xL=-w*.245,xR=w*.245,cardW=w*.46,cy=(top+bottom)/2;
    const y=(f:number)=>top-h*f,center=Label.HorizontalAlign.CENTER;
    addShopBox(root,"DeviceQuoteCard",{x:xL,y:cy,width:cardW,height:h},{fill:shopColor("inkPanel"),radius:12});
    addShopBox(root,"DeviceEffectCard",{x:xR,y:cy,width:cardW,height:h},{fill:shopColor("inkPanel"),radius:12});
    modal.addLabel("DeviceTitle","扫码设备",compact?21:27,xL,y(.11),cardW-36,36,TEXT,center);
    modal.addLabel("DeviceState",q.installed?"已安装 · 无需再购买":"独立安装 · 不扩容",compact?16:21,xL,y(.24),cardW-36,34,q.installed?GREEN:GOLD,center);
    modal.addLabel("DevicePrice",q.installed?"设备购置价  "+formatYuan(q.priceCents):"购买价  "+formatYuan(q.priceCents),compact?24:32,xL,y(.42),cardW-30,44,GOLD,center);
    modal.addLabel("DeviceWallet","当前现金  "+formatYuan(q.walletCents),compact?19:24,xL,y(.60),cardW-36,30,TEXT,center);
    modal.addLabel("DeviceRemaining",q.installed?"设备已生效":("安装后现金  "+formatYuan(q.remainingCents)),compact?18:23,xL,y(.73),cardW-34,32,q.belowReserve&&!q.installed?ORANGE:GREEN,center);
    if(!q.installed)modal.addLabel("DeviceReserve",(q.belowReserve?"低于建议周转金 ":"建议保留周转金 ")+formatYuan(q.recommendedReserveCents),compact?14:17,xL,y(.87),cardW-35,28,q.belowReserve?ORANGE:MUTED,center);
    modal.addLabel("DeviceEffectTitle","实际付款效率",compact?20:26,xR,y(.11),cardW-36,36,TEXT,center);
    modal.addLabel("DeviceCash","现金顾客   "+q.cashServiceMinutes+"分（不变）",compact?18:22,xR,y(.29),cardW-42,32,TEXT,center);
    addShopMeter(root,"DeviceCashBar",{x:xR,y:y(.36),width:cardW*.68,height:12},q.cashServiceMinutes,Math.max(q.cashServiceMinutes,q.scanServiceMinutes));
    modal.addLabel("DeviceScan","扫码偏好   "+q.cashServiceMinutes+" → "+q.scanServiceMinutes+"分",compact?18:22,xR,y(.48),cardW-42,32,GREEN,center);
    addShopMeter(root,"DeviceScanBar",{x:xR,y:y(.55),width:cardW*.68,height:12},q.scanServiceMinutes,Math.max(q.cashServiceMinutes,q.scanServiceMinutes));
    modal.addLabel("DeviceNeedStaff","仍需玩家或员工真实收银",compact?16:20,xR,y(.69),cardW-35,30,GOLD,center);
    modal.addLabel("DeviceEffectNote",q.installed?"按实际顾客偏好生效":"装前扫码偏好仍用现金；安装后可扫码",compact?14:17,xR,y(.83),cardW-36,28,MUTED,center);
    const player=view.occupiedBy==="player",draining=this.controller.getManualCheckoutRelease()==="draining";
    const pending=this.controller.isScheduledCheckoutPending();
    const footerY=bottom-(compact?30:34),buttonH=compact?40:44;
    addShopButton(root,{name:"DeviceBuyConfirm",box:{x:xL,y:footerY,width:cardW,height:buttonH},text:q.installed?"已安装":("确认安装  "+formatYuan(q.priceCents)),fontSize:compact?17:21,tone:q.eligible?"primary":"ghost",disabled:!q.eligible||q.installed,onClick:()=>this.act(()=>this.controller.purchaseCheckoutDevice())});
    addShopButton(root,{name:"DeviceSafeRelease",box:{x:xR,y:footerY,width:cardW,height:buttonH},text:player?(draining?"正在完成本单，等待交接":"本单结束后安全离台"):pending?"等待员工安全交接":view.occupiedBy?"员工正在收银":"返回收银统计",fontSize:compact?16:20,tone:"wood",disabled:player?draining:pending||view.occupiedBy!==null,onClick:()=>this.act(()=>player?this.controller.requestCheckoutDeviceRelease():this.controller.setCheckoutReportTab("checkout"))});
    if(this.controller.getFeedback()===null){
      const reason=q.installed?"设备已实际安装；无需重复购买":q.eligible?"柜台空闲 · 确认后一次扣款":q.reasons.join("  ");
      modal.addLabel("DeviceReason",reason,compact?13:16,0,-modal.height/2+25,w-75,27,q.eligible||q.installed?GREEN:ORANGE,center);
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
    addShopMeter(modal.bodyRoot, "PaidRatio", { x: -60, y: top, width: w * 0.24, height: 12 },
      totals.totalPaidCents, totals.totalPaidCents + totals.unpaidCents, totals.unpaidCents);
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
      modal.addLabel("FinanceBillsEmpty", "暂无账单", 20, 0, (rowsTop + rowsBottom) / 2, w - 100, 40, MUTED, Label.HorizontalAlign.CENTER);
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
        `到期自动扣款，余额不足时可在此补缴。${hidden > 0 ? ` 另有 ${hidden} 笔。` : ""}`,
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

// Same silhouettes in purchase, inventory and shelf headers.
function stockSymbol(root: Node, x: number, y: number, shelf: boolean): void {
  const icon = new Node(shelf ? "Shelves" : "Crate");
  icon.layer = root.layer;
  root.addChild(icon);
  icon.setPosition(x, y, 0);
  const g = icon.addComponent(Graphics);
  g.lineWidth = 2;
  g.strokeColor = shelf ? GOLD : GREEN;
  g.rect(-12, -10, 24, 20);
  if (shelf) {
    g.moveTo(-12, 0); g.lineTo(12, 0);
    for (const dx of [-9, -3, 4]) g.rect(dx, 1, 4, dx === -3 ? 7 : 5);
    g.rect(-8, -9, 10, 6);
  } else {
    g.moveTo(-12, 4); g.lineTo(12, 4);
    g.rect(-3, 0, 6, 10);
  }
  g.stroke();
}
