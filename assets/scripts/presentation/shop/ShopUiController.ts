import type {CheckoutDeviceService} from "../../application/equipment/CheckoutDeviceService";
import type {ManualWorkRuntime} from "../../application/work/ManualWorkRuntime";
import type {PlayerRestockLine} from "../../application/work/PlayerWorkService";
import {buildManualPlans,manualBlockedText} from "../manual-work/ManualWorkDisplayModel";
import { BeginServingOrder } from "../../application/economy/BeginServingOrder";
import { CancelSaleOrder } from "../../application/economy/CancelSaleOrder";
import { CheckoutOrder } from "../../application/economy/CheckoutOrder";
import { PurchaseStock } from "../../application/economy/PurchaseStock";
import { planAutomaticRestock } from "../../application/shop/AutomaticRestockPlanner";
import { ExecuteAutomaticRestock } from "../../application/shop/ExecuteAutomaticRestock";
import { CheckoutService, type CheckoutServiceView } from "../../application/shop/CheckoutService";
import type { OperatingFinance, OperatingFinanceTotals } from "../../application/finance/OperatingFinance";
import { UpgradeShop } from "../../application/shop/UpgradeShop";
import type { UpgradeQuote } from "../../domain/shop/ShopEconomy";
import { ReserveSaleOrder } from "../../application/economy/ReserveSaleOrder";
import { SetRetailPrice } from "../../application/economy/SetRetailPrice";
import { TransferStock } from "../../application/economy/TransferStock";
import type { GameSession } from "../../application/session/GameSession";
import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { ShopDefinition } from "../../domain/config/ConfigTypes";
import { multiplyCents, subtractCents, sumCents, type MoneyCents } from "../../domain/economy/Money";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { PurchaseStockResult, ReserveSaleOrderCommand } from "../../domain/shop/ShopState";
import type { AudioEventName } from "../../audio/AudioManifest";
import { describeEconomyError } from "../ui/EconomyFeedback";
import { formatYuan } from "../ui/MoneyFormat";
import { buildOperatingSummaryRows, type OperatingSummaryRow } from "./OperatingSummaryView";
import {
  classifyAvailability,
  classifyStockStatus,
  priceSliderBounds,
  sliderFractionToQuantity,
  type StockAvailability,
  type StockStatus,
} from "./StockStatus";

export type ShopModalKind = "purchase" | "inventory" | "shelf" | "checkout";

/** 视图只显示简短单位（如“瓶”），不把容量备注拼进数量统计。 */
function shortUnit(unit: string): string {
  const match = /^([^（(]+)/.exec(unit);
  return match?.[1]?.trim() || unit;
}

export interface UiFeedback {
  readonly kind: "info" | "success" | "error";
  readonly message: string;
}

export interface NumericEditorView {
  readonly kind: "purchase_quantity" | "restock_quantity" | "price";
  readonly title: string;
  readonly hint: string;
  readonly text: string;
  readonly error: string | null;
}

export interface PurchaseLineView {
  readonly itemId: string;
  readonly name: string;
  readonly unit: string;
  readonly purchasePriceCents: MoneyCents;
  readonly referenceRetailPriceCents: MoneyCents;
  readonly ownedQuantity: number;
  readonly selectedQuantity: number;
  readonly lineTotalCents: MoneyCents;
  readonly maxPurchasableQuantity: number;
  readonly categoryId: string;
  readonly primaryCategoryId: string;
  readonly categoryName: string;
  readonly stockStatus: StockAvailability;
}

export interface PurchaseCategoryView {
  readonly id: string;
  readonly displayName: string;
  readonly children: readonly { readonly id: string; readonly displayName: string }[];
}

export interface PurchaseViewModel {
  readonly supplierId: string;
  readonly supplierName: string;
  readonly walletBalanceCents: MoneyCents;
  readonly warehouseRemainingCapacity: number;
  readonly draftQuantity: number;
  readonly draftTotalCents: MoneyCents;
  readonly projectedBalanceCents: MoneyCents;
  readonly lines: readonly PurchaseLineView[];
  readonly warehouseCapacity: number;
  readonly warehouseUsed: number;
  /** TASK-017：库存进度条统一刻度 = 仓库容量 + 各货架容量（当前 200+40×3=320 件）。 */
  readonly stockReferenceQuantity: number;
  readonly categories: readonly PurchaseCategoryView[];
  readonly selectedCategoryId: string | null;
  readonly visibleLines: readonly PurchaseLineView[];
  readonly cartLines: readonly PurchaseLineView[];
  readonly selectedItemId: string | null;
}

export interface InventoryLineView {
  readonly itemId: string;
  readonly name: string;
  readonly unit: string;
  readonly warehouseQuantity: number;
  readonly shelfQuantity: number;
  readonly reservedQuantity: number;
  readonly totalCostCents: MoneyCents;
}

export interface InventoryViewModel {
  readonly warehouseUsed: number;
  readonly warehouseCapacity: number;
  readonly shelvesCapacity: number;
  readonly warehouseValueCents: MoneyCents;
  readonly lines: readonly InventoryLineView[];
}

export interface ShelfItemView {
  readonly itemId: string;
  readonly name: string;
  readonly unit: string;
  readonly warehouseQuantity: number;
  readonly shelfQuantity: number;
  readonly reservedQuantity: number;
  readonly availableQuantity: number;
  readonly stockStatus: StockStatus;
  readonly availableStatus: StockStatus;
  readonly primaryCategoryId: string;
  readonly categoryId: string;
  readonly selected: boolean;
}

export type ShelfFilter = "restockable" | "listed" | "low" | "all";
export type ShelfTab = "restock" | "price";

export interface ShelfDetailView {
  readonly itemId: string;
  readonly name: string;
  readonly unit: string;
  readonly warehouseQuantity: number;
  readonly shelfQuantity: number;
  readonly reservedQuantity: number;
  readonly availableQuantity: number;
  readonly stockStatus: StockStatus;
  readonly basePurchasePriceCents: MoneyCents;
  readonly referenceRetailPriceCents: MoneyCents;
  readonly actualPriceCents: MoneyCents;
  readonly actualUnitGrossProfitCents: MoneyCents;
  readonly referenceUnitGrossProfitCents: MoneyCents;
  readonly restockDraftQuantity: number;
  readonly maxRestockQuantity: number;
  readonly warehouseAfterRestock: number;
  readonly proposedPriceCents: MoneyCents;
  readonly proposedUnitGrossProfitCents: MoneyCents;
  readonly proposedGrossMarginPercentTenths: number;
  readonly priceSliderMinCents: MoneyCents;
  readonly priceSliderMaxCents: MoneyCents;
  readonly priceDirty: boolean;
  readonly priceBelowCost: boolean;
  /** TASK-011D：当前货架附近装饰对本品类的售价加成（bps；0=无）；有效售价 = actualPriceCents × (10000+bonus)/10000 裁剪。 */
  readonly layoutPriceBonusBps?: number;
  /** TASK-011D：装饰后有效售价（分）；无奖励时等于 actualPriceCents。 */
  readonly layoutEffectivePriceCents?: number;
  /** TASK-011D：奖励来源名称列表（UI 展示“增益来源和数值”）。 */
  readonly layoutPriceSources?: readonly string[];
}

export interface ShelfViewModel {
  readonly shelfId: string;
  readonly shelfName: string;
  readonly tab: ShelfTab;
  readonly capacity: number;
  readonly usedQuantity: number;
  readonly remainingCapacity: number;
  readonly isFull: boolean;
  readonly items: readonly ShelfItemView[];
  readonly visibleItems: readonly ShelfItemView[];
  readonly filter: ShelfFilter;
  readonly categoryFilter: string | null;
  readonly detail: ShelfDetailView | null;
}

export interface TrialOrderLineView {
  readonly itemId: string;
  readonly name: string;
  readonly unit: string;
  readonly quantity: number;
  readonly unitPriceCents: MoneyCents;
  readonly lineTotalCents: MoneyCents;
}

export interface TrialOrderView {
  readonly orderId: string;
  readonly customerId: string;
  readonly status: "reserved" | "serving";
  readonly lines: readonly TrialOrderLineView[];
  readonly totalCents: MoneyCents;
}

export interface CheckoutReceiptView {
  readonly orderId: string;
  readonly lines: readonly TrialOrderLineView[];
  readonly revenueCents: MoneyCents;
  readonly costOfGoodsSoldCents: MoneyCents;
  readonly grossProfitCents: MoneyCents;
}

export interface CheckoutViewModel {
  readonly order: TrialOrderView | null;
  readonly receipt: CheckoutReceiptView | null;
  readonly summaryRows: readonly OperatingSummaryRow[];
  readonly firstSaleCelebration: boolean;
  readonly walletBalanceCents: MoneyCents;
  readonly remainingInventoryQuantity: number;
}

export type CheckoutReportTab = "checkout" | "bills" | "daily" | "devices";
export type FinanceBillViewStatus = "paid" | "upcoming" | "pending" | "overdue";

export interface FinanceBillView {
  readonly billId: string;
  readonly kind: "wage" | "rent";
  readonly kindLabel: string;
  readonly amountCents: MoneyCents;
  readonly dueAtMinute: number;
  readonly dueLabel: string;
  readonly status: FinanceBillViewStatus;
  readonly statusLabel: string;
  readonly graceUntilMinute: number;
  readonly graceUntilLabel: string;
  readonly paidAtMinute: number | null;
  readonly paidAtLabel: string | null;
  readonly canPay: boolean;
}

export interface FinanceScheduleView {
  readonly kind: "wage" | "rent";
  readonly kindLabel: string;
  readonly amountCents: MoneyCents;
  readonly dueAtMinute: number;
  readonly dueLabel: string;
  readonly status: Exclude<FinanceBillViewStatus, "paid">;
  readonly statusLabel: string;
}

export interface OperatingFinancePanelView {
  readonly currentAbsMinute: number;
  readonly walletBalanceCents: MoneyCents;
  readonly nextWage: FinanceScheduleView;
  readonly nextRent: FinanceScheduleView;
  readonly bills: readonly FinanceBillView[];
  readonly totals: OperatingFinanceTotals;
}

function padClock(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** 账单日期使用 1440 分钟/日的统一游戏时钟；界面日序号从 1 开始。 */
function formatFinanceMoment(absMinute: number): string {
  const day = Math.floor(absMinute / 1440) + 1;
  const minuteOfDay = absMinute % 1440;
  return `第 ${day} 日 ${padClock(Math.floor(minuteOfDay / 60))}:${padClock(minuteOfDay % 60)}`;
}

const FINANCE_KIND_LABEL: Readonly<Record<"wage" | "rent", string>> = { wage: "员工工资", rent: "商铺租金" };
const FINANCE_STATUS_LABEL: Readonly<Record<FinanceBillViewStatus, string>> = {
  paid: "已支付", upcoming: "即将到期", pending: "待支付", overdue: "已逾期",
};

/**
 * TASK-006 经营界面的纯逻辑控制器：不依赖 Cocos，所有写入只调用 TASK-005 应用用例。
 * 统一持有弹窗暂停令牌、草稿、试营业订单编号与反馈；Cocos ShopView 只渲染并转发操作。
 */
export class ShopUiController {
  /** TASK-014C：纯表现层音频事件出口（由 GameBootstrap 注入 AudioManager）；不改经营/UI 逻辑。 */
  public audioSink: ((event: AudioEventName) => void) | null = null;
  /**
   * TASK-011D/012E：可选有效售价解析（基础零售价 → 店内区域装饰 → 上下限裁剪），由 GameBootstrap 注入；
   * 试营业订单锁定与顾客看到的价格使用同一有效价。缺省 null → 沿用经济实际零售价（旧测试不变）。
   */
  public effectiveUnitPriceCents: ((containerId: string, itemId: string, basePriceCents: number) => number) | null = null;
  /** TASK-011D：货架详情展示用的装饰价格增益来源（由 GameBootstrap 注入；缺省无）。 */
  public shelfLayoutPriceInfo: ((containerId: string, itemId: string, basePriceCents: number) => {
    readonly priceBonusBps: number;
    readonly effectivePriceCents: number;
    readonly sourceNames: readonly string[];
  }) | null = null;
  private emitAudio(event: AudioEventName): void {
    try { this.audioSink?.(event); } catch { /* 音频表现失败不影响经营 UI */ }
  }
  private modal: ShopModalKind | null = null;
  private pauseToken: string | null = null;
  private feedback: UiFeedback | null = null;
  private purchaseSupplierId: string | null = null;
  private readonly purchaseDraft = new Map<string, number>();
  private purchaseCategoryFilter: string | null = null;
  private purchaseSelectedItemId: string | null = null;
  private purchaseRequestSequence = 0;
  private purchaseRequestId: string | null = null;
  private purchaseLastCompleted = false;
  private lastPurchaseResult: PurchaseStockResult | null = null;
  private shelfId: string | null = null;
  private shelfTab: ShelfTab = "restock";
  private selectedShelfItemId: string | null = null;
  private shelfFilter: ShelfFilter = "restockable";
  private shelfCategoryFilter: string | null = null;
  private autoRestockPricingMode: "reference" | "keep" = "reference";
  private autoRestockSequence = 0;
  private restockDraftQuantity = 0;
  private priceDraftCents: MoneyCents | null = null;
  private numericEditor: { kind: NumericEditorView["kind"]; itemId: string; text: string; error: string | null } | null = null;
  private transferSequence = 0;
  private trialOrderSequence = 0;
  private pendingOrderId: string | null = null;
  private lastReceipt: CheckoutReceiptView | null = null;
  private lastSaleWasFirst = false;
  private checkoutReportTab: CheckoutReportTab = "checkout";
  private checkoutReportOnly=false;

  public constructor(
    private readonly session: GameSession,
    private readonly economy: ShopEconomy,
    private readonly config: GameConfigRegistry,
    private readonly checkoutService: CheckoutService | null = null,
    private readonly operatingFinance: OperatingFinance | null = null,
    /** TASK-009C：活动事件 supplier_availability=0 时暂停采购；null/缺省不限制（旧测试/未来其它场景）。 */
    private readonly isSupplierAvailable: ((supplierId: string) => boolean) | null = null,
    private readonly getExperience: (()=>{samples:number;average:number|null})|null=null,
    private readonly manualWork:ManualWorkRuntime|null=null,
    private readonly checkoutDevices:CheckoutDeviceService|null=null,
  ) {}

  public isControlledBackroomRest():boolean{return this.config.getStoreLayout().backroomRestMode==="backroom-rest-v1";}
  public isControlledBackroom():boolean{return this.config.getStoreLayout().backroomLayoutMode==="backroom-layout-v1";}
  public isManualWork():boolean{return this.manualWork!==null;}
  public getManualPlans(){return buildManualPlans(this.manualWork?.playerWork.getAvailablePlans()??[],id=>({id,name:this.shelfDisplayName(id),used:this.economy.getContainerRecords(id).reduce((n,r)=>n+r.quantity,0),capacity:this.economy.getContainerCapacity(id)}));}
  public getManualWorkView(){return this.manualWork?.playerWork.getView()??null;}
  public beginManualRestock(target:string,lines?:readonly PlayerRestockLine[]):boolean{
    if(!this.manualWork||this.modal!=="inventory")return false;
    const token=this.pauseToken;this.pauseToken=null;if(token!==null)this.session.releasePause(token);
    const result=this.manualWork.beginRestock(target,lines);
    if(!result.ok){this.pauseToken=this.session.acquirePause("shop-ui-modal");this.feedback={kind:"error",message:result.reason==="checkout_busy"?"请先离开收银台":manualBlockedText(result.reason)};return false;}
    this.closeModal();return true;
  }
  public isScheduledCheckoutPending():boolean{return !!this.manualWork?.scheduler?.exportSnapshot().pendingPlayerRequest;}
  public getManualCheckoutRelease(){return this.checkoutService?.getReleaseState()??"unoccupied";}
  public enterManualCheckout():boolean{
    if(!this.manualWork||!this.isOfficialCheckout())return false;
    const ok=this.manualWork.enterCheckout();if(!ok&&!this.isScheduledCheckoutPending())this.feedback={kind:"info",message:"收银台已有员工或当前不能收银"};else this.feedback=null;return ok;
  }
  public confirmCancelManualCheckout():boolean{if(!this.manualWork||this.checkoutService?.getOperatorId()!=="player")return false;const ok=this.manualWork.cancelCheckout();if(ok)this.closeModal();return ok;}
  public getActiveModal(): ShopModalKind | null {
    return this.modal;
  }

  public isOpen(): boolean {
    return this.modal !== null;
  }

  public getFeedback(): UiFeedback | null {
    return this.feedback;
  }

  public getLastPurchaseResult(): PurchaseStockResult | null {
    return this.lastPurchaseResult;
  }

  public getPurchaseRequestId(): string | null {
    return this.purchaseRequestId;
  }

  public getPendingOrderId(): string | null {
    return this.pendingOrderId;
  }

  public getNumericEditor(): NumericEditorView | null {
    const editor = this.numericEditor;
    if (editor === null) return null;
    const item = this.config.getItem(editor.itemId);
    if (editor.kind === "price") return { kind: editor.kind, title: `输入${item.name}零售价（元）`, hint: "最多两位小数，换算为整数分；确认只改草稿，不改变已锁价订单。", text: editor.text, error: editor.error };
    return {
      kind: editor.kind,
      title: editor.kind === "purchase_quantity" ? `输入${item.name}采购数量` : `输入${item.name}补货数量`,
      hint: editor.kind === "purchase_quantity" ? `进价 ${formatYuan(item.basePurchasePriceCents)} · 持有 ${this.itemQuantityInAllContainers(item.id)} 件 · 确认仅改草稿` : "非负整数；确认只改草稿，补货上架才转移库存。",
      text: editor.text, error: editor.error,
    };
  }

  public openPurchaseQuantityEditor(itemId: string): boolean {
    if (this.modal !== "purchase") return false;
    const line = this.getPurchaseView()?.lines.find((candidate) => candidate.itemId === itemId);
    if (line === undefined) return false;
    this.purchaseSelectedItemId = itemId;
    this.numericEditor = { kind: "purchase_quantity", itemId, text: String(line.selectedQuantity), error: null };
    return true;
  }

  public openRestockQuantityEditor(): boolean {
    const detail = this.getShelfView()?.detail;
    if (this.modal !== "shelf" || detail === null || detail === undefined) return false;
    // D07/FINAL：满货架（maxRestockQuantity=0）时“输入数量”等控件由 ShopView 禁用，控制器也拒绝开启数字键盘。
    if (detail.maxRestockQuantity <= 0) return false;
    this.numericEditor = { kind: "restock_quantity", itemId: detail.itemId, text: String(detail.restockDraftQuantity), error: null };
    return true;
  }

  public openPriceEditor(): boolean {
    const detail = this.getShelfView()?.detail;
    if (this.modal !== "shelf" || detail === null || detail === undefined) return false;
    this.numericEditor = { kind: "price", itemId: detail.itemId, text: (detail.proposedPriceCents / 100).toFixed(2), error: null };
    return true;
  }

  public inputNumericKey(key: string): boolean {
    const editor = this.numericEditor;
    if (editor === null) return false;
    if (key === "backspace") { editor.text = editor.text.slice(0, -1); editor.error = null; return true; }
    if (key === "clear") { editor.text = ""; editor.error = null; return true; }
    if (key.length !== 1 || !"0123456789.".includes(key) || (key === "." && editor.kind !== "price")) {
      editor.error = "只允许数字输入。"; return false;
    }
    if (editor.kind === "price") {
      if (key === "." && editor.text.includes(".")) { editor.error = "小数点只能有一个。"; return false; }
      const dot = editor.text.indexOf(".");
      if (dot >= 0 && editor.text.length - dot > 2) { editor.error = "最多输入两位小数（分）。"; return false; }
      if (editor.text.replace(".", "").length >= 9) return false;
    } else if (editor.text.length >= 6) { editor.error = "数量最多六位整数。"; return false; }
    if (editor.text === "0" && key !== ".") editor.text = "";
    editor.text += key;
    editor.error = null;
    return true;
  }

  public cancelNumericEditor(): void { this.numericEditor = null; }

  public confirmNumericEditor(): boolean {
    const editor = this.numericEditor;
    if (editor === null) return false;
    const reject = (message: string): false => { editor.error = message; return false; };
    if (editor.kind === "price") {
      const match = /^(\d+)(?:\.(\d{0,2}))?$/.exec(editor.text);
      if (match === null) return reject("请输入合法金额，最多两位小数。");
      const priceCents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
      if (!Number.isSafeInteger(priceCents) || priceCents <= 0) return reject("零售价必须大于0分。");
      if (!this.previewShelfPrice(priceCents)) return reject(this.feedback?.message ?? "价格超出合法范围。");
      this.numericEditor = null; return true;
    }
    if (!/^\d+$/.test(editor.text)) return reject("只允许非负整数。");
    const value = Number(editor.text);
    if (!Number.isSafeInteger(value)) return reject("数值超出安全范围。");
    if (editor.kind === "purchase_quantity") {
      const line = this.getPurchaseView()?.lines.find((candidate) => candidate.itemId === editor.itemId);
      if (line === undefined) return reject("采购商品不存在。");
      if (value > line.maxPurchasableQuantity) return reject(`超出当前最大可采购量 ${line.maxPurchasableQuantity}。`);
      if (!this.setPurchaseQuantity(editor.itemId, value)) return reject("采购数量无效。");
    } else {
      const detail = this.getShelfView()?.detail;
      if (detail === null || detail === undefined) return reject("货架商品不存在。");
      if (value > detail.maxRestockQuantity) return reject(`超出当前最多可补货量 ${detail.maxRestockQuantity}。`);
      if (!this.setShelfQuantity(value)) return reject("补货数量无效。");
    }
    this.numericEditor = null; return true;
  }
  private get shop(): ShopDefinition {
    return this.config.getShop(this.economy.shopId);
  }

  private beginModal(kind: ShopModalKind, freezeWorld = true): void {
    if (this.modal !== null) {
      this.closeModal();
    }
    this.modal = kind;
    this.checkoutReportOnly=false;
    this.pauseToken = freezeWorld ? this.session.acquirePause("shop-ui-modal") : null;
    this.feedback = null;
    this.numericEditor = null;
  }

  public openPurchase(supplierId: string): boolean {
    try {
      this.config.getSupplier(supplierId);
    } catch (error: unknown) {
      this.feedback = { kind: "error", message: describeEconomyError(error) };
      this.emitAudio("ui.blocked");
      return false;
    }
    if (this.isSupplierAvailable !== null && !this.isSupplierAvailable(supplierId)) {
      this.feedback = { kind: "error", message: "当前世界事件影响：该供应商暂停供货，暂时无法采购；事件结束后恢复。" };
      this.emitAudio("ui.blocked");
      return false;
    }
    this.beginModal("purchase");
    this.purchaseSupplierId = supplierId;
    this.purchaseDraft.clear();
    this.purchaseCategoryFilter = null;
    this.purchaseSelectedItemId = null;
    this.purchaseRequestId = null;
    this.purchaseLastCompleted = false;
    this.lastPurchaseResult = null;
    this.emitAudio("ui.click");
    return true;
  }

  public openInventory(): boolean {
    this.beginModal("inventory");
    this.emitAudio("ui.click");
    return true;
  }

  public openShelf(shelfId: string): boolean {
    if (!this.shop.shelfContainerIds.includes(shelfId)) {
      this.feedback = { kind: "error", message: "该交互点不是本门店的货架。" };
      this.emitAudio("ui.blocked");
      return false;
    }
    this.beginModal("shelf");
    this.shelfId = shelfId;
    this.shelfTab = this.manualWork?"price":"restock";
    this.restockDraftQuantity = 0;
    this.priceDraftCents = null;
    this.numericEditor = null;
    this.shelfFilter = this.manualWork?"listed":"restockable";
    this.shelfCategoryFilter = null;
    this.autoRestockPricingMode = "reference";
    this.selectedShelfItemId = this.findDefaultShelfItem();
    this.emitAudio("ui.click");
    return true;
  }

  public openCheckout(): boolean {
    if (this.checkoutService === null) {
      this.beginModal("checkout");
      this.emitAudio("ui.click");
      return true;
    }
    this.beginModal("checkout", false);
    this.checkoutReportTab = "checkout";
    const t = this.session.getTime();
    if(this.manualWork)this.enterManualCheckout();else this.checkoutService.enterStation(t.dayIndex * 1440 + t.minuteOfDay);
    this.emitAudio("ui.click");
    return true;
  }

  public getCheckoutDeviceQuote(){return this.checkoutDevices?.quote()??null;}
  public isCheckoutReportOnly():boolean{return this.checkoutReportOnly;}
  public openCheckoutReports(tab:CheckoutReportTab="checkout"):boolean{
    if(!this.checkoutDevices||!this.checkoutService)return false;
    // Read-only reports must not automatically occupy or release the actual cashier.
    this.beginModal("checkout",false);this.checkoutReportOnly=true;this.checkoutReportTab=tab;this.emitAudio("ui.click");return true;
  }
  public openCheckoutDevices():boolean{return this.openCheckoutReports("devices");}
  public requestCheckoutDeviceRelease():boolean{
    if(!this.checkoutDevices||!this.manualWork||!this.isOfficialCheckout()||this.checkoutReportTab!=="devices"||this.checkoutService?.getOperatorId()!=="player")return false;
    const ok=this.manualWork.requestCheckoutRelease();this.feedback=ok?null:{kind:"error",message:"当前无法安全离台，请继续等待。"};return ok;
  }
  public purchaseCheckoutDevice():boolean{
    if(!this.checkoutDevices||!this.isOfficialCheckout()||this.checkoutReportTab!=="devices")return false;
    const q=this.checkoutDevices.quote();
    if(!q.eligible){this.feedback={kind:"error",message:q.reasons.join(" ")};return false;}
    try{
      // D0 has one fixed attachment per shop; identity is permanent and retry-safe.
      this.checkoutDevices.purchase("terminal:"+this.economy.shopId+":"+q.slotId,q.slotId,q.equipmentId);
      this.feedback={kind:"success",message:"扫码设备已安装 · 支出 "+formatYuan(q.priceCents)};this.emitAudio("ui.click");return true;
    }catch(error){this.feedback={kind:"error",message:describeEconomyError(error)};this.emitAudio("ui.blocked");return false;}
  }
  public isOfficialCheckout(): boolean { return this.modal === "checkout" && this.checkoutService !== null; }
  public getOfficialCheckoutView(): CheckoutServiceView | null {
    return this.isOfficialCheckout() && this.checkoutService !== null ? this.checkoutService.getView() : null;
  }
  public getLastOfficialCheckoutResult(): ReturnType<CheckoutService["getLastResult"]> {
    return this.checkoutService?.getLastResult() ?? null;
  }
  public getFinanceTotals(): OperatingFinanceTotals | null { return this.operatingFinance?.getTotals() ?? null; }
  public getDailyReport() {
    const day = this.session.getTime().dayIndex;
    const sold = new Map<string, number>();
    for (const entry of this.economy.getLedgerEntries()) {
      if (entry.type !== "sale" || entry.gameTime.dayIndex !== day) continue;
      const order = this.economy.getOrder(entry.transactionId.slice("sale:".length));
      for (const line of order?.lines ?? []) sold.set(line.itemId, (sold.get(line.itemId) ?? 0) + line.quantity);
    }
    const top = Array.from(sold.entries()).sort((a,b) => b[1] - a[1]).slice(0, 3)
      .map(([id, count]) => this.getItemDisplayName(id) + " ×" + count).join("   ");
    const receipt=this.config.getStoreLayout().backroomRestMode?this.economy.getRestChairReceipt():null;
    const restChairSpendingCents=receipt?this.economy.getLedgerEntries().filter(e=>e.transactionId===receipt&&e.gameTime.dayIndex===day).reduce((n,e)=>n-e.cashDeltaCents,0):0;
    return { summary: this.economy.getDailySummary(day), top,restChairSpendingCents,
      warehouse: this.economy.getWarehouseTotalQuantity(), shelves: this.economy.getTotalShelfQuantity() };
  }

  public getCheckoutReportTab(): CheckoutReportTab { return this.checkoutReportTab; }
  public setCheckoutReportTab(tab: CheckoutReportTab): boolean {
    if (!this.isOfficialCheckout()||(tab==="devices"&&!this.checkoutDevices)) return false;
    this.checkoutReportTab = tab;
    this.feedback = null;
    return true;
  }
  /** FIX-02：经营报告第二页的只读账单模型，下一次到期从规则推导，不伪造已生成账单。 */
  public getOperatingFinanceView(): OperatingFinancePanelView | null {
    const finance = this.operatingFinance;
    if (finance === null || !this.isOfficialCheckout() || this.checkoutReportTab !== "bills") return null;
    const time = this.session.getTime();
    const currentAbsMinute = time.dayIndex * 1440 + time.minuteOfDay;
    const billView = (bill: ReturnType<OperatingFinance["getBills"]>[number]): FinanceBillView => {
      const status: FinanceBillViewStatus = bill.status === "paid" ? "paid"
        : bill.status === "overdue" || currentAbsMinute > bill.graceUntilMinute ? "overdue"
          : currentAbsMinute < bill.dueAtMinute ? "upcoming" : "pending";
      return {
        billId: bill.billId, kind: bill.kind, kindLabel: FINANCE_KIND_LABEL[bill.kind], amountCents: bill.amountCents,
        dueAtMinute: bill.dueAtMinute, dueLabel: formatFinanceMoment(bill.dueAtMinute),
        status, statusLabel: FINANCE_STATUS_LABEL[status], graceUntilMinute: bill.graceUntilMinute,
        graceUntilLabel: formatFinanceMoment(bill.graceUntilMinute),
        paidAtMinute: bill.paidAtMinute, paidAtLabel: bill.paidAtMinute === null ? null : formatFinanceMoment(bill.paidAtMinute),
        canPay: status !== "paid",
      };
    };
    const rawBills = finance.getBills();
    const unpaid = rawBills.filter((bill) => bill.status !== "paid").map(billView)
      .sort((left, right) => left.dueAtMinute - right.dueAtMinute);
    const paid = rawBills.filter((bill) => bill.status === "paid").map(billView)
      .sort((left, right) => right.dueAtMinute - left.dueAtMinute);
    const schedule = (kind: "wage" | "rent"): FinanceScheduleView => {
      const pending = rawBills.filter((bill) => bill.kind === kind && bill.status !== "paid")
        .sort((left, right) => left.dueAtMinute - right.dueAtMinute)[0];
      if (pending !== undefined) {
        const view = billView(pending);
        return {
          kind, kindLabel: FINANCE_KIND_LABEL[kind], amountCents: view.amountCents, dueAtMinute: view.dueAtMinute,
          dueLabel: view.dueLabel, status: view.status === "paid" ? "upcoming" : view.status, statusLabel: view.statusLabel,
        };
      }
      const rules = this.config.getFinanceRules();
      let dueAtMinute = Math.max(rules.firstBillDayIndex, Math.floor(currentAbsMinute / 1440)) * 1440
        + (kind === "wage" ? rules.wageDueMinuteOfDay : rules.rentDueMinuteOfDay);
      if (dueAtMinute <= currentAbsMinute) dueAtMinute += 1440;
      // 已经手工提前付清当天/后续账单时，跳到下一个没有已生成账单的日期。
      while (rawBills.some((bill) => bill.kind === kind && bill.dueAtMinute === dueAtMinute)) dueAtMinute += 1440;
      return {
        kind, kindLabel: FINANCE_KIND_LABEL[kind],
        amountCents: kind === "wage" ? rules.employeeDailyWageCents : rules.dailyRentCents,
        dueAtMinute, dueLabel: formatFinanceMoment(dueAtMinute), status: "upcoming", statusLabel: FINANCE_STATUS_LABEL.upcoming,
      };
    };
    return {
      currentAbsMinute, walletBalanceCents: this.economy.getWalletBalanceCents(),
      nextWage: schedule("wage"), nextRent: schedule("rent"),
      bills: [...unpaid, ...paid], totals: finance.getTotals(),
    };
  }
  /** FIX-02：手动补缴复用 OperatingFinance.payBill → PayOperatingExpense；失败不改余额，重复支付不扣第二次。 */
  public payOperatingBill(billId: string): boolean {
    const finance = this.operatingFinance;
    if (finance === null) return false;
    const bill = finance.getBills().find((candidate) => candidate.billId === billId);
    if (bill === undefined) {
      this.feedback = { kind: "error", message: "补缴失败：未找到对应经营账单。" };
      return false;
    }
    if (bill.status === "paid") {
      this.feedback = { kind: "info", message: `${FINANCE_KIND_LABEL[bill.kind]}已支付，无需重复补缴。` };
      return true;
    }
    const time = this.session.getTime();
    const absMinute = time.dayIndex * 1440 + time.minuteOfDay;
    if (finance.payBill(billId, absMinute)) {
      this.feedback = { kind: "success", message: `补缴成功：${FINANCE_KIND_LABEL[bill.kind]} ${formatYuan(bill.amountCents)}，当前资金 ${formatYuan(this.economy.getWalletBalanceCents())}。` };
      return true;
    }
    this.feedback = { kind: "error", message: `补缴失败：${finance.getLastError() ?? "账单当前不可支付。"}` };
    return false;
  }
  public getUpgradeQuote(): UpgradeQuote { return this.economy.getUpgradeQuote(); }
  public upgradeShop(): boolean {
    const quote = this.economy.getUpgradeQuote();
    if (quote.nextLevel === null || quote.costCents === null) {
      this.feedback = { kind: "info", message: "已达当前版本最高门店等级，无需升级。" };
      return false;
    }
    try {
      const t = this.session.getTime();
      const result = new UpgradeShop(this.economy).execute({ upgradeId: `shop_upgrade_level_${quote.nextLevel}`, shopId: this.economy.shopId }, t);
      this.feedback = { kind: "success", message: `升级完成：${quote.nextName}，资金已扣 ${formatYuan(result.costCents)}；已解锁设备与扩容。` };
      this.emitAudio("ui.confirm");
      return true;
    } catch (error: unknown) {
      this.feedback = { kind: "error", message: `升级未完成：${describeEconomyError(error)}` };
      return false;
    }
  }
  public getItemDisplayName(itemId: string): string {
    try { return this.config.getItem(itemId).name; } catch { return itemId; }
  }
  public leaveCheckoutStation(): void { if (this.isOfficialCheckout()) this.closeModal(); }

  /** 只释放本控制器取得的令牌；取消未完成试营业订单并释放其预留库存。 */
  public closeModal(): void {
    if (this.modal === null) {
      return;
    }
    if (this.modal === "checkout" && this.checkoutService !== null) {
      if(this.manualWork){if(!this.checkoutReportOnly&&this.checkoutService.getOperatorId()==="player")this.manualWork.requestCheckoutRelease();}else this.checkoutService.leaveStation();
    } else if (this.modal === "checkout" && this.pendingOrderId !== null) {
      try {
        new CancelSaleOrder(this.economy).execute({ orderId: this.pendingOrderId });
        this.pendingOrderId = null;
      } catch (error: unknown) {
        this.feedback = { kind: "error", message: `取消未完成订单失败：${describeEconomyError(error)}` };
      }
    }
    this.modal = null;
    this.checkoutReportOnly=false;
    this.feedback = null;
    this.purchaseSupplierId = null;
    this.purchaseCategoryFilter = null;
    this.purchaseSelectedItemId = null;
    this.shelfId = null;
    this.shelfTab = "restock";
    this.selectedShelfItemId = null;
    this.restockDraftQuantity = 0;
    this.shelfFilter = "restockable";
    this.shelfCategoryFilter = null;
    this.numericEditor = null;
    this.checkoutReportTab = "checkout";
    const token = this.pauseToken;
    this.pauseToken = null;
    if (token !== null) {
      this.session.releasePause(token);
    }
    this.emitAudio("ui.cancel");
  }

  /** D05：只保留当前阶段的一句引导；首次真实成交后消失，不再常驻地图底部。 */
  public getGuidance(regionId?: string): string {
    if (this.economy.getCompletedSales() > 0) return "";
    if (this.economy.getTotalShelfQuantity() > 0) return this.manualWork ? "3 / 3   到收银台亲自收银，或安排员工收银" : "3 / 3   到收银台或等店员收款";
    if (this.economy.getWarehouseTotalQuantity() > 0) {
      if (regionId === "scene_market") return "2 / 3   从左侧出口回老街，回店上架";
      if (regionId === "scene_old_street") return "2 / 3   从批发部向左上走，回小城杂货补货";
      return this.manualWork ? (this.manualWork.playerWork.getView().phase === "carrying" ? "2 / 3   带货箱到目标货架，交互上架" : (this.isControlledBackroom()?"2 / 3   穿过后仓门装箱，再回前场货架":"2 / 3   先到仓库装箱，再到目标货架上架")) : "2 / 3   到货架旁一键补货";
    }
    if (regionId === "scene_old_street") return "1 / 3   从杂货店往右下走，到小镇批发部门口交互";
    if (regionId === "scene_market") return "1 / 3   摊位仅展示，到市场中央批发柜台统一采购";
    return "1 / 3   沿出口标记出门，沿老街往右下走到小镇批发部进货";
  }

  private get warehouseCapacity(): number {
    return this.economy.getContainerCapacity(this.shop.warehouseContainerId);
  }

  private itemQuantityInAllContainers(itemId: string): number {
    let total = this.economy.getInventoryRecord(this.shop.warehouseContainerId, itemId)?.quantity ?? 0;
    for (const shelfId of this.shop.shelfContainerIds) {
      total += this.economy.getInventoryRecord(shelfId, itemId)?.quantity ?? 0;
    }
    return total;
  }

  public getPurchaseView(): PurchaseViewModel | null {
    if (this.modal !== "purchase" || this.purchaseSupplierId === null) return null;
    let supplierName: string;
    try {
      supplierName = this.config.getSupplier(this.purchaseSupplierId).name;
    } catch {
      return null;
    }
    const categories: PurchaseCategoryView[] = this.config.getPrimaryCategories().map((primary) => ({
      id: primary.id,
      displayName: primary.displayName,
      children: this.config.getChildCategories(primary.id).map((child) => ({ id: child.id, displayName: child.displayName })),
    }));
    const procurementReference = this.warehouseCapacity + this.shop.shelfContainerIds.reduce((sum, id) => sum + this.economy.getContainerCapacity(id), 0);
    const lines: PurchaseLineView[] = this.config.getItems().map((item) => {
      const selectedQuantity = this.purchaseDraft.get(item.id) ?? 0;
      const category = this.config.getCategory(item.categoryId);
      const ownedQuantity = this.itemQuantityInAllContainers(item.id);
      return {
        itemId: item.id,
        name: item.name,
        unit: shortUnit(item.unit),
        purchasePriceCents: item.basePurchasePriceCents,
        referenceRetailPriceCents: item.referenceRetailPriceCents,
        ownedQuantity,
        selectedQuantity,
        lineTotalCents: multiplyCents(item.basePurchasePriceCents, selectedQuantity),
        maxPurchasableQuantity: 0,
        categoryId: category.id,
        primaryCategoryId: category.parentId ?? category.id,
        categoryName: category.displayName,
        stockStatus: classifyAvailability("procurement_total", ownedQuantity, procurementReference),
      };
    });
    const draftTotalCents = sumCents(lines.map((line) => line.lineTotalCents));
    const wallet = this.economy.getWalletBalanceCents();
    const capacityRemaining = Math.max(0, this.warehouseCapacity - this.economy.getWarehouseTotalQuantity());
    const draftQuantity = lines.reduce((sum, line) => sum + line.selectedQuantity, 0);
    const boundedLines: PurchaseLineView[] = lines.map((line) => {
      const otherCost = draftTotalCents - line.lineTotalCents;
      const otherQuantity = draftQuantity - line.selectedQuantity;
      const fundsLeft = wallet - otherCost;
      const maxByFunds = fundsLeft < 0 || line.purchasePriceCents <= 0
        ? 0 : Math.floor(fundsLeft / line.purchasePriceCents);
      const maxByCapacity = capacityRemaining - otherQuantity;
      return {
        ...line,
        maxPurchasableQuantity: Math.max(0, Math.min(999, maxByFunds, maxByCapacity)),
      };
    });
    const selectedCategoryId = this.purchaseCategoryFilter;
    const visibleLines = selectedCategoryId === null ? boundedLines : boundedLines.filter((line) => {
      const category = this.config.getCategory(selectedCategoryId);
      return category.parentId === null ? line.primaryCategoryId === selectedCategoryId : line.categoryId === selectedCategoryId;
    });
    return {
      supplierId: this.purchaseSupplierId,
      supplierName,
      walletBalanceCents: wallet,
      warehouseRemainingCapacity: this.warehouseCapacity - this.economy.getWarehouseTotalQuantity(),
      draftQuantity,
      draftTotalCents,
      projectedBalanceCents: subtractCents(this.economy.getWalletBalanceCents(), draftTotalCents),
      lines: boundedLines,
      warehouseCapacity: this.warehouseCapacity,
      warehouseUsed: this.economy.getWarehouseTotalQuantity(),
      stockReferenceQuantity: procurementReference,
      categories,
      selectedCategoryId,
      visibleLines,
      cartLines: boundedLines.filter((line) => line.selectedQuantity > 0),
      selectedItemId: this.purchaseSelectedItemId,
    };
  }

  /** 仅切换左侧菜单浏览过滤；同一采购草稿保留，因此右侧购物清单始终可见全部跨分类已选。 */
  public setPurchaseCategoryFilter(categoryId: string | null): boolean {
    if (this.modal !== "purchase") return false;
    if (categoryId !== null) {
      try { this.config.getCategory(categoryId); } catch { return false; }
      if (this.config.getCategory(categoryId).parentId !== null) {
        // 允许二级，但过滤条仍保留并高亮其一级归属。
      }
    }
    this.purchaseCategoryFilter = categoryId;
    return true;
  }

  public selectPurchaseItem(itemId: string | null): boolean {
    if (this.modal !== "purchase") return false;
    if (itemId !== null) {
      try { this.config.getItem(itemId); } catch { return false; }
    }
    this.purchaseSelectedItemId = itemId;
    return true;
  }

  public removePurchaseLine(itemId: string): boolean {
    return this.setPurchaseQuantity(itemId, 0);
  }

  public adjustPurchaseQuantity(itemId: string, delta: number): boolean {
    if (this.modal !== "purchase") return false;
    if (!Number.isSafeInteger(delta)) return false;
    try {
      this.config.getItem(itemId);
    } catch (error: unknown) {
      this.feedback = { kind: "error", message: describeEconomyError(error) };
      return false;
    }
    const current = this.purchaseDraft.get(itemId) ?? 0;
    const next = Math.max(0, Math.min(999, current + delta));
    if (next === 0) this.purchaseDraft.delete(itemId);
    else this.purchaseDraft.set(itemId, next);
    if (next === 0 && this.purchaseSelectedItemId === itemId) this.purchaseSelectedItemId = null;
    this.purchaseRequestId = null;
    this.purchaseLastCompleted = false;
    this.lastPurchaseResult = null;
    this.feedback = null;
    return true;
  }

  public setPurchaseQuantity(itemId: string, quantity: number): boolean {
    if (this.modal !== "purchase") return false;
    if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > 999) return false;
    try {
      this.config.getItem(itemId);
    } catch (error: unknown) {
      this.feedback = { kind: "error", message: describeEconomyError(error) };
      return false;
    }
    const current = this.purchaseDraft.get(itemId) ?? 0;
    return this.adjustPurchaseQuantity(itemId, quantity - current);
  }

  /** TASK-006A：滑条拖动仅编辑草稿，范围由余额/容量动态约束；不调用经济用例。 */
  public setPurchaseQuantityFromSlider(itemId: string, fraction: number): boolean {
    if (this.modal !== "purchase") return false;
    const line = this.getPurchaseView()?.lines.find((candidate) => candidate.itemId === itemId);
    if (line === undefined) return false;
    return this.setPurchaseQuantity(itemId, sliderFractionToQuantity(fraction, line.maxPurchasableQuantity));
  }

  /** 单步调整在动态可用上限内操作；原始 setter 仍保留给经济校验失败测试。 */
  public stepPurchaseQuantity(itemId: string, delta: number): boolean {
    if (this.modal !== "purchase" || !Number.isSafeInteger(delta)) return false;
    const line = this.getPurchaseView()?.lines.find((candidate) => candidate.itemId === itemId);
    if (line === undefined) return false;
    const target = Math.max(0, Math.min(line.maxPurchasableQuantity, line.selectedQuantity + delta));
    return this.setPurchaseQuantity(itemId, target);
  }

  /** 每轮对筛选结果各加一件，余额不足仍继续查找买得起的商品。仅编辑草稿。 */
  public addPurchaseBatch(rounds: 1 | 5 = 1): number {
    const view = this.getPurchaseView();
    if (view === null || this.numericEditor !== null || (rounds !== 1 && rounds !== 5)) return 0;
    if (this.isSupplierAvailable && !this.isSupplierAvailable(view.supplierId)) {
      this.feedback = { kind: "error", message: "暂停供货" };
      return 0;
    }
    let room = view.warehouseRemainingCapacity - view.draftQuantity;
    let budget = view.projectedBalanceCents;
    let quantity = 0;
    let kinds = 0;
    for (let round = 0; round < rounds && room > 0; round++) {
      for (const line of view.visibleLines) {
        if (room === 0) break;
        if (line.purchasePriceCents > budget || line.selectedQuantity + round >= line.maxPurchasableQuantity) continue;
        if (!this.adjustPurchaseQuantity(line.itemId, 1)) continue;
        if (round === 0) kinds++;
        quantity++;
        budget -= line.purchasePriceCents;
        room--;
      }
    }
    const limited = quantity < rounds * view.visibleLines.length;
    const reason = room <= 0 ? "仓位已满" : "余额或数量受限";
    this.feedback = limited ? { kind: "info", message: `${reason} · 已加 ${kinds} 种 ${quantity} 件` } : null;
    return quantity;
  }

  public clearPurchaseDraft(): void {
    this.purchaseDraft.clear();
    this.purchaseRequestId = null;
    this.purchaseLastCompleted = false;
    this.lastPurchaseResult = null;
    this.feedback = null;
  }

  /** 一次明确提交生成稳定采购请求 ID；成功后清空草稿，第二次点击不会再次扣款。 */
  public submitPurchase(): boolean {
    if (this.modal !== "purchase" || this.purchaseSupplierId === null) return false;
    // 事件可能在采购弹窗停留期间改变供货状态：提交前再读一次同一效果来源。
    if (this.isSupplierAvailable !== null && !this.isSupplierAvailable(this.purchaseSupplierId)) {
      this.feedback = { kind: "error", message: "当前世界事件影响：该供应商暂停供货，无法提交采购；请关闭弹窗等候事件结束。" };
      this.emitAudio("ui.blocked");
      return false;
    }
    const lines = this.config.getItems()
      .map((item) => ({ itemId: item.id, quantity: this.purchaseDraft.get(item.id) ?? 0 }))
      .filter((line) => line.quantity > 0);
    if (lines.length === 0) {
      if (this.purchaseLastCompleted) return true;
      this.feedback = { kind: "error", message: "请先选择要采购的商品数量。" };
      this.emitAudio("ui.blocked");
      return false;
    }
    if (this.purchaseRequestId === null) {
      this.purchaseRequestSequence += 1;
      this.purchaseRequestId = `ui_purchase_${this.purchaseRequestSequence}`;
    }
    try {
      const result = new PurchaseStock(this.economy).execute({
        purchaseId: this.purchaseRequestId,
        shopId: this.economy.shopId,
        supplierId: this.purchaseSupplierId,
        lines,
      }, this.session.getTime());
      this.lastPurchaseResult = result;
      this.purchaseDraft.clear();
      this.purchaseSelectedItemId = null;
      this.purchaseRequestId = null;
      this.purchaseLastCompleted = true;
      this.feedback = { kind: "success", message: `采购成功：支出 ${formatYuan(result.totalCostCents)}，商品已入仓库。` };
      this.emitAudio("purchase.complete");
      return true;
    } catch (error: unknown) {
      this.feedback = { kind: "error", message: `采购失败：${describeEconomyError(error)}` };
      this.emitAudio("ui.blocked");
      return false;
    }
  }

  public getInventoryView(): InventoryViewModel | null {
    if (this.modal !== "inventory") return null;
    const warehouseId = this.shop.warehouseContainerId;
    const warehouseValueCents = sumCents(
      this.economy.getContainerRecords(warehouseId).map((record) => record.totalCostCents),
    );
    const lines: InventoryLineView[] = this.config.getItems().map((item) => {
      const warehouse = this.economy.getInventoryRecord(warehouseId, item.id);
      let shelfQuantity = 0;
      let reservedQuantity = 0;
      const costParts: MoneyCents[] = [warehouse?.totalCostCents ?? 0];
      for (const shelfId of this.shop.shelfContainerIds) {
        const record = this.economy.getInventoryRecord(shelfId, item.id);
        shelfQuantity += record?.quantity ?? 0;
        reservedQuantity += record?.reservedQuantity ?? 0;
        costParts.push(record?.totalCostCents ?? 0);
      }
      return {
        itemId: item.id,
        name: item.name,
        unit: shortUnit(item.unit),
        warehouseQuantity: warehouse?.quantity ?? 0,
        shelfQuantity,
        reservedQuantity,
        totalCostCents: sumCents(costParts),
      };
    });
    return {
      warehouseUsed: this.economy.getWarehouseTotalQuantity(),
      warehouseCapacity: this.warehouseCapacity,
      shelvesCapacity: this.shop.shelfContainerIds.reduce((sum, id) => sum + this.economy.getContainerCapacity(id), 0),
      warehouseValueCents,
      lines,
    };
  }

  private findDefaultShelfItem(): string | null {
    if (this.shelfId === null) return null;
    for (const item of this.config.getItems()) {
      const warehouse = this.economy.getInventoryRecord(this.shop.warehouseContainerId, item.id)?.quantity ?? 0;
      if (warehouse > 0) return item.id;
    }
    return this.config.getItems()[0]?.id ?? null;
  }

  private shelfDisplayName(shelfId: string): string {
    const region = this.config.getRegion(this.shop.regionId);
    return region.interactions.find((interaction) => interaction.id === shelfId)?.displayName ?? shelfId;
  }

  public selectShelfItem(itemId: string): boolean {
    if (this.modal !== "shelf" || this.shelfId === null) return false;
    try {
      this.config.getItem(itemId);
    } catch (error: unknown) {
      this.feedback = { kind: "error", message: describeEconomyError(error) };
      return false;
    }
    this.selectedShelfItemId = itemId;
    this.restockDraftQuantity = 0;
    this.priceDraftCents = null;
    this.feedback = null;
    return true;
  }

  public adjustShelfQuantity(delta: number): boolean {
    if (this.modal !== "shelf" || !Number.isSafeInteger(delta)) return false;
    this.restockDraftQuantity = Math.max(0, Math.min(999, this.restockDraftQuantity + delta));
    this.feedback = null;
    return true;
  }

  public setShelfQuantity(quantity: number): boolean {
    if (this.modal !== "shelf" || !Number.isSafeInteger(quantity) || quantity < 0 || quantity > 999) return false;
    this.restockDraftQuantity = quantity;
    this.feedback = null;
    return true;
  }

  public setShelfQuantityFromSlider(fraction: number): boolean {
    const max = this.getShelfView()?.detail?.maxRestockQuantity;
    if (max === undefined) return false;
    return this.setShelfQuantity(sliderFractionToQuantity(fraction, max));
  }

  /** 一键填满：一次 TransferStock，受仓库可用量与货架剩余容量共同限制。 */
  public fillShelfToCapacity(): boolean {
    if (this.modal !== "shelf") return false;
    const max = this.getShelfView()?.detail?.maxRestockQuantity ?? 0;
    if (max <= 0) {
      this.feedback = { kind: "error", message: "仓库无可补货库存，或货架已满。" };
      return false;
    }
    this.restockDraftQuantity = max;
    return this.restockSelected();
  }

  public getShelfView(): ShelfViewModel | null {
    if (this.modal !== "shelf" || this.shelfId === null) return null;
    const shelfId = this.shelfId;
    const shelfCapacity = this.economy.getContainerCapacity(shelfId);
    const warehouseId = this.shop.warehouseContainerId;
    const items: ShelfItemView[] = this.config.getItems().map((item) => {
      const category = this.config.getCategory(item.categoryId);
      const warehouseQuantity = this.economy.getInventoryRecord(warehouseId, item.id)?.quantity ?? 0;
      const shelf = this.economy.getInventoryRecord(shelfId, item.id);
      const shelfQuantity = shelf?.quantity ?? 0;
      const reservedQuantity = shelf?.reservedQuantity ?? 0;
      return {
        itemId: item.id,
        name: item.name,
        unit: shortUnit(item.unit),
        warehouseQuantity,
        shelfQuantity,
        reservedQuantity,
        availableQuantity: shelfQuantity - reservedQuantity,
        stockStatus: classifyAvailability("shelf_sellable", Math.max(0, shelfQuantity - reservedQuantity), shelfCapacity),
        availableStatus: classifyStockStatus(Math.max(0, shelfQuantity - reservedQuantity), shelfCapacity),
        primaryCategoryId: category.parentId ?? category.id,
        categoryId: category.id,
        selected: item.id === this.selectedShelfItemId,
      };
    });
    const usedQuantity = items.reduce((sum, item) => sum + item.shelfQuantity, 0);
    const remainingCapacity = shelfCapacity - usedQuantity;
    let detail: ShelfDetailView | null = null;
    if (this.selectedShelfItemId !== null) {
      try {
        const item = this.config.getItem(this.selectedShelfItemId);
        const view = items.find((candidate) => candidate.itemId === item.id);
        if (view !== undefined) {
        const actualPriceCents = this.economy.getRetailPrice(item.id);
        const layoutPrice = this.shelfLayoutPriceInfo === null
          ? null
          : this.shelfLayoutPriceInfo(shelfId, item.id, actualPriceCents);
        const warehouseCapacity = Math.max(0, view.warehouseQuantity);
        const maxRestockQuantity = Math.max(0, Math.min(warehouseCapacity, shelfCapacity - usedQuantity));
        const proposedPriceCents = this.priceDraftCents ?? actualPriceCents;
        const bounds = priceSliderBounds(item.referenceRetailPriceCents);
        const proposedUnitGross = subtractCents(proposedPriceCents, item.basePurchasePriceCents);
          detail = {
            itemId: item.id,
            name: item.name,
            unit: shortUnit(item.unit),
            warehouseQuantity: view.warehouseQuantity,
            shelfQuantity: view.shelfQuantity,
            reservedQuantity: view.reservedQuantity,
            availableQuantity: view.availableQuantity,
            stockStatus: view.stockStatus,
            basePurchasePriceCents: item.basePurchasePriceCents,
            referenceRetailPriceCents: item.referenceRetailPriceCents,
            actualPriceCents,
            actualUnitGrossProfitCents: subtractCents(actualPriceCents, item.basePurchasePriceCents),
            referenceUnitGrossProfitCents: subtractCents(item.referenceRetailPriceCents, item.basePurchasePriceCents),
            restockDraftQuantity: this.restockDraftQuantity,
            maxRestockQuantity,
            warehouseAfterRestock: view.warehouseQuantity - this.restockDraftQuantity,
            proposedPriceCents,
            proposedUnitGrossProfitCents: proposedUnitGross,
            proposedGrossMarginPercentTenths: proposedPriceCents > 0
              ? Math.round((proposedUnitGross * 1000) / proposedPriceCents) : 0,
            priceSliderMinCents: bounds.minCents,
            priceSliderMaxCents: bounds.maxCents,
            priceDirty: proposedPriceCents !== actualPriceCents,
            priceBelowCost: proposedPriceCents < item.basePurchasePriceCents,
            layoutPriceBonusBps: layoutPrice?.priceBonusBps ?? 0,
            layoutEffectivePriceCents: layoutPrice?.effectivePriceCents ?? actualPriceCents,
            layoutPriceSources: layoutPrice?.sourceNames ?? [],
          };
        }
      } catch {
        detail = null;
      }
    }
    const visibleItems = items.filter((item) => {
      if (this.shelfCategoryFilter !== null) {
        const category = this.config.getCategory(this.shelfCategoryFilter);
        const belongs = category.parentId === null ? item.primaryCategoryId === category.id : item.categoryId === category.id;
        if (!belongs) return false;
      }
      if (this.shelfFilter === "restockable") return item.warehouseQuantity > 0 && remainingCapacity > 0;
      if (this.shelfFilter === "listed") return item.shelfQuantity > 0;
      if (this.shelfFilter === "low") return item.stockStatus === "low";
      return true;
    });
    return {
      shelfId,
      shelfName: this.shelfDisplayName(shelfId),
      tab: this.shelfTab,
      capacity: shelfCapacity,
      usedQuantity,
      remainingCapacity,
      isFull: usedQuantity >= shelfCapacity,
      items,
      visibleItems,
      filter: this.shelfFilter,
      categoryFilter: this.shelfCategoryFilter,
      detail,
    };
  }

  public getShelfTab(): ShelfTab { return this.shelfTab; }

  /** TASK-012A：UI 发出的交易/补货/转移/试营业订单 ID 序号随统一存档保存。 */
  public getUiSequences(): { readonly purchaseRequestSequence: number; readonly autoRestockSequence: number; readonly transferSequence: number; readonly trialOrderSequence: number } {
    return { purchaseRequestSequence: this.purchaseRequestSequence, autoRestockSequence: this.autoRestockSequence, transferSequence: this.transferSequence, trialOrderSequence: this.trialOrderSequence };
  }

  public restoreUiSequences(raw: { readonly purchaseRequestSequence: number; readonly autoRestockSequence: number; readonly transferSequence: number; readonly trialOrderSequence: number }): void {
    this.purchaseRequestSequence = raw.purchaseRequestSequence;
    this.autoRestockSequence = raw.autoRestockSequence;
    this.transferSequence = raw.transferSequence;
    this.trialOrderSequence = raw.trialOrderSequence;
  }

  /** D06：补货/定价分页；切页即丢弃未确认的数量/价格草稿，不改真实经营状态。 */
  public setShelfTab(tab: ShelfTab): boolean {
    if(this.manualWork&&tab==="restock")return false;
    if (this.modal !== "shelf" || (tab !== "restock" && tab !== "price")) return false;
    this.shelfTab = tab;
    this.shelfFilter = tab === "restock" ? "restockable" : "all";
    this.shelfCategoryFilter = null;
    this.restockDraftQuantity = 0;
    this.priceDraftCents = null;
    this.numericEditor = null;
    this.feedback = null;
    if (tab === "price" && this.selectedShelfItemId === null) {
      this.selectedShelfItemId = this.config.getItems()[0]?.id ?? null;
    }
    return true;
  }

  /** 补货页面默认“可补货”（仅仓库有可转移库存且货架仍有可用容量），标签与二级分类可组合，不自动退回全部。 */
  public setShelfFilter(filter: ShelfFilter): boolean {
    if (this.modal !== "shelf" || !(["restockable", "listed", "low", "all"] as string[]).includes(filter)) return false;
    this.shelfFilter = filter;
    const visibleView = this.getShelfView();
    const visible = visibleView?.visibleItems ?? [];
    if (visible.length > 0) {
      if (!visible.some((item) => item.itemId === this.selectedShelfItemId)) this.selectedShelfItemId = visible[0]?.itemId ?? null;
    } else if (visibleView?.isFull !== true) {
      this.selectedShelfItemId = null;
    }
    this.restockDraftQuantity = 0;
    this.priceDraftCents = null;
    this.feedback = null;
    return true;
  }

  public setShelfCategoryFilter(categoryId: string | null): boolean {
    if (this.modal !== "shelf") return false;
    if (categoryId !== null) { try { this.config.getCategory(categoryId); } catch { return false; } }
    this.shelfCategoryFilter = categoryId;
    const visibleView = this.getShelfView();
    const visible = visibleView?.visibleItems ?? [];
    if (visible.length > 0) {
      if (!visible.some((item) => item.itemId === this.selectedShelfItemId)) this.selectedShelfItemId = visible[0]?.itemId ?? null;
    } else if (visibleView?.isFull !== true) {
      this.selectedShelfItemId = null;
    }
    this.restockDraftQuantity = 0;
    this.priceDraftCents = null;
    return true;
  }

  public getAutoRestockPricingMode(): "reference" | "keep" { return this.autoRestockPricingMode; }
  public toggleAutoRestockPricingMode(): "reference" | "keep" {
    this.autoRestockPricingMode = this.autoRestockPricingMode === "reference" ? "keep" : "reference";
    return this.autoRestockPricingMode;
  }

  /** 门店范围（不是单货架）一键补货；默认实际参考售价，结果逐项披露，不重复确认。 */
  public executeStoreAutoRestock(): ReturnType<ExecuteAutomaticRestock["execute"]> | null {
    if(this.manualWork){this.feedback={kind:"info",message:"到仓库装箱，再到目标架上架"};return null;}
    if (this.modal !== "shelf" || this.shelfId === null) return null;
    const plan = planAutomaticRestock(this.economy, this.config, this.economy.shopId, this.autoRestockPricingMode);
    if (plan.totalQuantity <= 0) {
      this.feedback = { kind: "info", message: "当前没有可从仓库补到合法货架的商品。" };
      return null;
    }
    this.autoRestockSequence += 1;
    const result = new ExecuteAutomaticRestock(this.economy, this.config).execute(plan, `ui_auto_restock_${this.autoRestockSequence}`);
    this.restockDraftQuantity = 0;
    this.priceDraftCents = null;
    this.selectedShelfItemId = this.findDefaultShelfItem();
    if (result.restockedQuantity > 0) {
      this.shelfFilter = "listed";
      this.shelfCategoryFilter = null;
    }
    if (result.fullySuccessful) {
      const mode = this.autoRestockPricingMode === "reference" ? "已用参考售价" : "已保留当前售价";
      this.feedback = { kind: "success", message: `补货完成：${result.restockedItemCount}种 ${result.restockedQuantity}件，${mode}，剩余仓库 ${result.remainingWarehouseQuantity} 件。` };
    } else {
      this.feedback = { kind: "error", message: `部分补货：成功 ${result.restockedQuantity} 件，${result.failures.length} 项失败，请在结果中核查。` };
    }
    return result;
  }
  public restockSelected(): boolean {
    if(this.manualWork){this.feedback={kind:"info",message:"请到仓库选择搬运计划"};return false;}
    if (this.modal !== "shelf" || this.shelfId === null || this.selectedShelfItemId === null) return false;
    if (this.restockDraftQuantity <= 0) {
      this.feedback = { kind: "error", message: "请先选择补货数量。" };
      this.emitAudio("ui.blocked");
      return false;
    }
    const itemId = this.selectedShelfItemId;
    const quantity = this.restockDraftQuantity;
    this.transferSequence += 1;
    try {
      new TransferStock(this.economy).execute({
        transferId: `ui_transfer_${this.transferSequence}`,
        shopId: this.economy.shopId,
        itemId,
        fromContainerId: this.shop.warehouseContainerId,
        toContainerId: this.shelfId,
        quantity,
      });
      this.restockDraftQuantity = 0;
      const unit = this.config.getItem(itemId).unit;
      this.feedback = { kind: "success", message: `已补货 ${quantity} ${unit} 到${this.shelfDisplayName(this.shelfId)}。` };
      this.emitAudio("restock.complete");
      return true;
    } catch (error: unknown) {
      this.feedback = { kind: "error", message: `补货失败：${describeEconomyError(error)}` };
      this.emitAudio("ui.blocked");
      return false;
    }
  }

  public removeAllAvailableSelected(): boolean {
    if(this.manualWork){this.feedback={kind:"info",message:"手工下架尚未开放"};return false;}
    if (this.modal !== "shelf" || this.shelfId === null || this.selectedShelfItemId === null) return false;
    const itemId = this.selectedShelfItemId;
    const record = this.economy.getInventoryRecord(this.shelfId, itemId);
    const available = record === null ? 0 : record.quantity - record.reservedQuantity;
    if (available <= 0) {
      this.feedback = { kind: "error", message: "没有可下架的未预留库存；已被订单预留的商品不可移动。" };
      return false;
    }
    this.transferSequence += 1;
    try {
      new TransferStock(this.economy).execute({
        transferId: `ui_transfer_${this.transferSequence}`,
        shopId: this.economy.shopId,
        itemId,
        fromContainerId: this.shelfId,
        toContainerId: this.shop.warehouseContainerId,
        quantity: available,
      });
      this.restockDraftQuantity = 0;
      this.feedback = { kind: "success", message: `已下架 ${available} 件未预留商品回仓库。` };
      return true;
    } catch (error: unknown) {
      this.feedback = { kind: "error", message: `下架失败：${describeEconomyError(error)}` };
      return false;
    }
  }

  public adjustShelfPrice(deltaCents: number): boolean {
    if (this.modal !== "shelf" || this.shelfId === null || this.selectedShelfItemId === null) return false;
    if (!Number.isSafeInteger(deltaCents)) return false;
    let current: number;
    try {
      current = this.economy.getRetailPrice(this.selectedShelfItemId);
    } catch (error: unknown) {
      this.feedback = { kind: "error", message: describeEconomyError(error) };
      return false;
    }
    const next = current + deltaCents;
    if (!Number.isSafeInteger(next)) {
      this.feedback = { kind: "error", message: "价格调整超出安全范围。" };
      return false;
    }
    return this.setShelfPrice(next);
  }

  public setShelfPrice(priceCents: number): boolean {
    if (this.modal !== "shelf" || this.shelfId === null || this.selectedShelfItemId === null) return false;
    try {
      const result = new SetRetailPrice(this.economy).execute({
        shopId: this.economy.shopId,
        itemId: this.selectedShelfItemId,
        priceCents,
      });
      this.priceDraftCents = null;
      this.feedback = { kind: "success", message: `实际零售价已更新为 ${formatYuan(result.priceCents)}。` };
      return true;
    } catch (error: unknown) {
      this.feedback = { kind: "error", message: `改价失败：${describeEconomyError(error)}` };
      return false;
    }
  }

  public restoreReferencePrice(): boolean {
    if (this.modal !== "shelf" || this.selectedShelfItemId === null) return false;
    try {
      return this.setShelfPrice(this.config.getItem(this.selectedShelfItemId).referenceRetailPriceCents);
    } catch (error: unknown) {
      this.feedback = { kind: "error", message: `恢复参考售价失败：${describeEconomyError(error)}` };
      return false;
    }
  }

  /** 拖动/快捷价只改定价草稿并实时预估毛利；确认才调用 SetRetailPrice。 */
  public previewShelfPrice(priceCents: number): boolean {
    if (this.modal !== "shelf" || this.shelfId === null || this.selectedShelfItemId === null) return false;
    if (!Number.isSafeInteger(priceCents) || priceCents <= 0) {
      this.feedback = { kind: "error", message: "零售价必须是大于 0 的整数分。" };
      return false;
    }
    const item = this.config.getItem(this.selectedShelfItemId);
    this.priceDraftCents = priceCents;
    if (priceCents < item.basePurchasePriceCents) {
      this.feedback = { kind: "info", message: `促销提醒：低于进货价 ${formatYuan(item.basePurchasePriceCents)}，确认后才会生效。` };
    } else {
      this.feedback = { kind: "info", message: `价格草稿 ${formatYuan(priceCents)}，点击“确认定价”后生效。` };
    }
    return true;
  }

  public setShelfPriceFromSlider(fraction: number): boolean {
    const detail = this.getShelfView()?.detail;
    if (detail === undefined || detail === null) return false;
    const bounds = priceSliderBounds(detail.referenceRetailPriceCents);
    if (!Number.isFinite(fraction)) return false;
    const clamped = Math.max(0, Math.min(1, fraction));
    return this.previewShelfPrice(Math.round(bounds.minCents + clamped * (bounds.maxCents - bounds.minCents)));
  }

  public nudgeShelfPrice(deltaCents: number): boolean {
    if (!Number.isSafeInteger(deltaCents)) return false;
    const detail = this.getShelfView()?.detail;
    if (detail === undefined || detail === null) return false;
    const next = detail.proposedPriceCents + deltaCents;
    if (!Number.isSafeInteger(next) || next <= 0) {
      this.feedback = { kind: "error", message: "价格调整超出合法范围。" };
      return false;
    }
    return this.previewShelfPrice(next);
  }

  public confirmShelfPrice(): boolean {
    const detail = this.getShelfView()?.detail;
    if (detail === undefined || detail === null) return false;
    if (!detail.priceDirty) {
      this.feedback = { kind: "info", message: `当前实际零售价已是 ${formatYuan(detail.actualPriceCents)}，无需重复确认。` };
      return false;
    }
    return this.setShelfPrice(detail.proposedPriceCents);
  }

  /** 独立试营业场景规则：按配置顺序选第一个有可用货架库存的商品，最多4件且绝不超过可用量。 */
  public createTrialCustomerOrder(): boolean {
    if (this.modal !== "checkout") return false;
    if (this.pendingOrderId !== null) {
      this.feedback = { kind: "error", message: "当前已有未完成试营业订单，请先完成收银或取消。" };
      return false;
    }
    let lines: ReserveSaleOrderCommand["lines"] = [];
    for (const item of this.config.getItems()) {
      for (const shelfId of this.shop.shelfContainerIds) {
        const record = this.economy.getInventoryRecord(shelfId, item.id);
        const available = record === null ? 0 : record.quantity - record.reservedQuantity;
        if (available > 0) {
          const basePrice = this.economy.getRetailPrice(item.id);
          const unitPriceCents = this.effectiveUnitPriceCents === null
            ? basePrice
            : this.effectiveUnitPriceCents(shelfId, item.id, basePrice);
          lines = [{ itemId: item.id, containerId: shelfId, quantity: Math.min(4, available), unitPriceCents }];
          break;
        }
      }
      if (lines.length > 0) break;
    }
    if (lines.length === 0) {
      this.feedback = { kind: "error", message: "试营业顾客：当前货架没有可售商品，请先补货并定价。" };
      return false;
    }
    this.trialOrderSequence += 1;
    const orderId = `trial_order_${this.trialOrderSequence}`;
    const customerId = `trial_customer_${this.trialOrderSequence}`;
    try {
      const result = new ReserveSaleOrder(this.economy).execute({
        orderId, shopId: this.economy.shopId, customerId, lines,
      });
      this.pendingOrderId = orderId;
      this.lastReceipt = null;
      this.lastSaleWasFirst = false;
      this.feedback = { kind: "success", message: `试营业顾客已预留商品，应收 ${formatYuan(result.totalCents)}；请开始收银。` };
      return true;
    } catch (error: unknown) {
      this.feedback = { kind: "error", message: `创建试营业订单失败：${describeEconomyError(error)}` };
      return false;
    }
  }

  public beginServingPendingOrder(): boolean {
    if (this.modal !== "checkout" || this.pendingOrderId === null) return false;
    try {
      new BeginServingOrder(this.economy).execute({ orderId: this.pendingOrderId });
      this.feedback = { kind: "info", message: "订单已进入收银中；确认收款后才会完成销售。" };
      return true;
    } catch (error: unknown) {
      this.feedback = { kind: "error", message: `开始收银失败：${describeEconomyError(error)}` };
      return false;
    }
  }

  public completePendingCheckout(): boolean {
    if (this.modal !== "checkout") return false;
    if (this.pendingOrderId === null) {
      return this.lastReceipt !== null;
    }
    const orderId = this.pendingOrderId;
    const order = this.economy.getOrder(orderId);
    if (order === null) {
      this.feedback = { kind: "error", message: "试营业订单不存在或已结束。" };
      return false;
    }
    const lines: TrialOrderLineView[] = order.lines.map((line) => ({
      itemId: line.itemId,
      name: this.config.getItem(line.itemId).name,
      unit: shortUnit(this.config.getItem(line.itemId).unit),
      quantity: line.quantity,
      unitPriceCents: line.unitPriceCents,
      lineTotalCents: multiplyCents(line.unitPriceCents, line.quantity),
    }));
    try {
      const hadSaleBefore = this.economy.getCompletedSales() > 0;
      const result = new CheckoutOrder(this.economy).execute({ orderId }, this.session.getTime());
      this.lastSaleWasFirst = !hadSaleBefore && !result.idempotent;
      this.lastReceipt = {
        orderId,
        lines,
        revenueCents: result.revenueCents,
        costOfGoodsSoldCents: result.costOfGoodsSoldCents,
        grossProfitCents: subtractCents(result.revenueCents, result.costOfGoodsSoldCents),
      };
      this.pendingOrderId = null;
      this.feedback = {
        kind: "success",
        message: this.lastSaleWasFirst
          ? `小店的第一笔生意！收入 ${formatYuan(result.revenueCents)}，本笔毛利润 ${formatYuan(subtractCents(result.revenueCents, result.costOfGoodsSoldCents))}。`
          : `交易完成：收入 ${formatYuan(result.revenueCents)}，已按锁定售价收款并写入经营账本。`,
      };
      return true;
    } catch (error: unknown) {
      this.feedback = { kind: "error", message: `收款失败：${describeEconomyError(error)}` };
      return false;
    }
  }

  public getCheckoutView(): CheckoutViewModel | null {
    if (this.modal !== "checkout") return null;
    let order: TrialOrderView | null = null;
    if (this.pendingOrderId !== null) {
      const current = this.economy.getOrder(this.pendingOrderId);
      if (current !== null && (current.status === "reserved" || current.status === "serving")) {
        const lines: TrialOrderLineView[] = current.lines.map((line) => ({
          itemId: line.itemId,
          name: this.config.getItem(line.itemId).name,
          unit: shortUnit(this.config.getItem(line.itemId).unit),
          quantity: line.quantity,
          unitPriceCents: line.unitPriceCents,
          lineTotalCents: multiplyCents(line.unitPriceCents, line.quantity),
        }));
        order = {
          orderId: current.orderId,
          customerId: current.customerId,
          status: current.status,
          lines,
          totalCents: sumCents(lines.map((line) => line.lineTotalCents)),
        };
      }
    }
    return {
      order,
      receipt: this.lastReceipt,
      summaryRows: [...buildOperatingSummaryRows(this.economy, this.session.getTime().dayIndex),...(this.getExperience?(()=>{const e=this.getExperience!();return [{label:"近期顾客满意度",value:e.average===null?"暂无评价":e.average.toFixed(1)+" / 100 · "+e.samples+"人"}];})():[])],
      firstSaleCelebration: this.lastSaleWasFirst,
      walletBalanceCents: this.economy.getWalletBalanceCents(),
      remainingInventoryQuantity: this.economy.getTotalInventoryQuantity(),
    };
  }
}
