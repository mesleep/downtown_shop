import { isShopIsoRoot, projectShopPoint, unprojectShopPoint, isoDepthOrder, isoRectBounds } from "../world/ShopIsoProjection";
import { isoGroundRect, shopPropHeight } from "../world/ShopIsoArt";
import { Color, EventTouch, Graphics, Label, Node, Sprite, UITransform } from "cc";
import { PixelArtLibrary } from "../art/PixelArtLibrary";
import type { AudioEventName } from "../../audio/AudioManifest";
import {
  TOWN_ART, facadeSlotArtKey, resolveTownExteriorRenderState,
  TOWN_FACADE_SLOTS,
  TOWN_FRONTAGE_CATALOG,
  TOWN_FRONTAGE_CLEAR_RECT,
  TOWN_FRONTAGE_GRID,
  TOWN_FRONTAGE_ORIGIN,
  TOWN_FRONTAGE_RECT,
  frontageCatalogEntry,
  frontageModuleRect,
  pointInTownRect,
  type TownRect,
} from "../world/TownArtLayout";

const INK = new Color(23, 48, 68, 252);
const INK_SOFT = new Color(32, 61, 75, 255);
const INK_ROW = new Color(24, 52, 68, 255);
const GOLD = new Color(241, 201, 109, 255);
const CREAM = new Color(255, 249, 236, 255);
const MUTED = new Color(185, 200, 198, 255);
const MINT = new Color(43, 146, 120, 255);
const RED = new Color(233, 140, 120, 255);
const BUTTON = new Color(112, 71, 37, 255);
const BUTTON_SELECTED = new Color(92, 75, 45, 255);
const BUTTON_STROKE = new Color(215, 168, 102, 255);
const CATEGORY_SHORT: Readonly<Record<string, string>> = {
  category_snacks: "零食",
  category_drinks: "饮料",
  category_food: "食品",
  category_stationery: "文具",
  category_prepared_food: "现制热食", category_food_ingredients: "热食原料", category_daily_goods: "日用百货",
};

interface LooseLayoutService {
  startDraft?: () => unknown;
  draftCost?: () => number;
  getExteriorDraftView?: () => any;
  setFacadeSlot?: (slotId: string, catalogId: string | null) => { ok: boolean; issues?: readonly { message?: string; code?: string }[] };
  previewAddFrontageModule?: (catalogId: string, gridX: number, gridY: number, rotation?: number) => unknown;
  previewMoveDraftModule?: (instanceId: string, gridX: number, gridY: number) => unknown;
  addFrontageModule?: (catalogId: string, gridX: number, gridY: number, rotation?: number) => { ok: boolean; issues?: readonly { message?: string; code?: string }[] };
  moveDraftModule?: (instanceId: string, gridX: number, gridY: number) => { ok: boolean; issues?: readonly { message?: string; code?: string }[] };
  rotateDraftModule?: (instanceId: string, rotation: number) => { ok: boolean; issues?: readonly { message?: string; code?: string }[] };
  deleteDraftModule?: (instanceId: string) => { ok: boolean; issues?: readonly { message?: string; code?: string }[] };
  undoDraftOperation?: () => { ok: boolean; issues?: readonly { message?: string; code?: string }[] };
  clearDraftPreview?: () => void;
  commitDraft?: () => { ok: boolean; issues?: readonly { message?: string; code?: string }[] };
  cancelDraft?: () => void;
  /** TASK-011B：室内装修视图/操作（与店外共用同一 StoreLayoutService 草稿）。 */
  getInteriorDraftView?: () => any;
  getInteriorPlacementAnchor?: (worldX:number,worldY:number) => {readonly gridX:number;readonly gridY:number};
  getInteriorEffectSummary?: () => { readonly lines: readonly string[]; readonly ok?: boolean } | null;
  getExteriorEffectSummary?: () => { readonly lines: readonly string[]; readonly text: string; readonly ok?: boolean } | null;
  addInteriorModule?: (catalogId: string, gridX: number, gridY: number, rotation?: number) => { ok: boolean; issues?: readonly { message?: string; code?: string }[]; instance?: { id?: string } };
  previewAddInteriorModule?: (catalogId: string, gridX: number, gridY: number, rotation?: number) => unknown;
  previewRotateDraftModule?: (instanceId: string, rotation: number) => { ok: boolean; issues?: readonly { message?: string; code?: string }[] } | undefined;
  /** TASK-025：货架同容器规格切换 / 室内扩建区（草稿内）。 */
  setShelfVariant?: (instanceId: string, catalogId: string) => { ok: boolean; issues?: readonly { message?: string; code?: string }[] };
  unlockExtension?: (extensionId: string) => { ok: boolean; issues?: readonly { message?: string; code?: string }[] };
}

export interface ExteriorEditorCallbacks {
  readonly onCommit: () => void;
  readonly onCancel: () => void;
  readonly indoor?: boolean;
  readonly exteriorOnly?: boolean;
  /** TASK-014C：面板按钮/放置反馈音（表现层只发事件，由 AudioManager 统一播放）。 */
  readonly onUiEvent?: (event: AudioEventName) => void;
}

/** 少文字、具体原因：常见布局/可达性码给短标签，未知码回退到校验器原文。 */
const ISSUE_SHORT: Readonly<Record<string, string>> = {
  LAYOUT_OUT_OF_BOUNDS: "超出室内边界",
  LAYOUT_OVERLAPS_FIXED_REGION: "压到固定设施",
  LAYOUT_OVERLAPS_MODULE: "与其它家具重叠",
  LAYOUT_OVERLAPS_FACADE_SLOT: "压到外立面槽位",
  LAYOUT_FRONTAGE_OUT_OF_BOUNDS: "超出前坪",
  LAYOUT_FRONTAGE_DOOR_CLEARANCE: "挡住门前净空",
  LAYOUT_AREA_LOCKED: "扩建区未解锁",
  LAYOUT_NOT_ROTATABLE: "该物件不可旋转",
  LAYOUT_FACADE_SLOT_IMMOVABLE: "槽位固定不可移动",
  LAYOUT_INVALID_GRID_COORDINATE: "超出可摆范围",
  LAYOUT_UNKNOWN_CATALOG_ID: "未知模块",
  LAYOUT_SPACE_CATALOG_MISMATCH: "空间不匹配",
  LAYOUT_SHELF_VARIANT_MISMATCH: "不能换成该规格",
  ACCESS_ENTRANCE_BLOCKED: "挡住入口",
  ACCESS_EXIT_BLOCKED: "挡住出口",
  ACCESS_SHELF_MISSING: "缺少必需货架",
  ACCESS_SHELF_INTERACTION_BLOCKED: "货架交互点被挡",
  ACCESS_SHELF_UNREACHABLE: "走不到货架交互面",
  ACCESS_QUEUE_BLOCKED: "收银队位不足",
  ACCESS_CHECKOUT_UNREACHABLE: "收银台不可达",
  ACCESS_FOOD_STATION_UNREACHABLE: "热食柜工位/点餐/取餐通道不足",
  ACCESS_DINING_SEAT_UNREACHABLE: "餐区座位不可达",
  ACCESS_STORAGE_UNREACHABLE: "库存区不可达",
  ACCESS_DOOR_CLEARANCE_BLOCKED: "挡住门口",
  ACCESS_WAITING_BLOCKED: "候位点不足",
  ACCESS_PLAYER_BLOCKED: "玩家站位会被挡住",
};

function shortIssue(issue: { message?: string; code?: string } | null | undefined): string {
  if (issue === null || issue === undefined) return "操作未生效";
  return (issue.code !== undefined ? ISSUE_SHORT[issue.code] : undefined) ?? issue.message ?? issue.code ?? "操作未生效";
}

function issueText(result: { issues?: readonly { message?: string; code?: string }[] } | null | undefined): string {
  const first = result?.issues?.[0];
  if (first === undefined) return "操作未生效";
  return shortIssue(first);
}

/**
 * TASK-012D — 店面改造（外部基础自定义）overlay panel.
 * - Facade slots: cycle through legal catalog candidates (including “不摆放”).
 * - Frontage: select catalog -> click/drag on world frontage to place/move (16px snap); R rotate; Delete remove; undo.
 * - Live preview reads layout service renderable snapshot; confirm commits atomically + saves; cancel rolls back.
 * - Panel itself is compact (fits 1280×559); world preview remains visible on the left.
 */
export class ExteriorEditorView {
  public readonly root: Node;
  private panelRoot: Node;
  private panelRect: TownRect = { x: 0, y: 0, width: 372, height: 470 };
  private prepared = false;
  private closed = false;
  private mode: "exterior" | "interior" = "exterior";
  private selectedPaletteCatalogId: string | null = "ext_pot_plant";
  private selectedModuleId: string | null = null;
  private placementRotation = 0;
  private notice = "";
  private noticeIsError = false;
  /** TASK-015C：装修镜头手形工具；开启时世界拖动只平移镜头，不选/拖家具。 */
  private folded = false;
  private fineGrid = false;
  private facadePage = false;
  private interiorPalettePage = 0;
  private shelfPalettePage = 0;
  private shelfPaletteHost: string | null = null;
  private cameraHandActive = false;
  private drag: { mode: "add" | "move"; instanceId?: string; catalogId?: string; offsetGx: number; offsetGy: number; rotation: number; gridX: number; gridY: number; moved: boolean; isoLift?: number } | null = null;
  /** TASK-025：贴在世界根节点下的网格/候选格预览；只存在于编辑期间，关闭即销毁。 */
  private gridRoot: Node | null = null;
  private lastGridInfo: { gridX: number; gridY: number; col: number; row: number; cellsX: number; cellsY: number; rotation: number; valid: boolean; reason: string } | null = null;

  public constructor(
    private readonly parent: Node,
    private readonly viewport: { width: number; height: number },
    private readonly getWorldRootPosition: () => { x: number; y: number } | null,
    private readonly service: LooseLayoutService,
    private readonly callbacks: ExteriorEditorCallbacks,
    initialMode: "exterior" | "interior" = "exterior",
    private readonly worldOverlayParent: Node | null = null,
  ) {
    this.mode = initialMode;
    this.selectedPaletteCatalogId = initialMode === "interior" ? "deco_plant" : "ext_pot_plant";
    this.root = new Node("ExteriorEditorOverlay");
    this.root.layer = parent.layer;
    this.root.parent = parent;
    this.root.addComponent(UITransform).setContentSize(viewport.width, viewport.height);
    this.panelRoot = new Node("ExteriorEditorPanel");
    this.panelRoot.layer = parent.layer;
    this.panelRoot.parent = this.root;
    this.panelRoot.addComponent(UITransform).setContentSize(this.panelRect.width, this.panelRect.height);
    this.prepare();
    this.refresh();
    this.root.setSiblingIndex(parent.children.length - 1);
  }

  public get isOpen(): boolean {
    return !this.closed;
  }

  public getMode(): "exterior" | "interior" {
    return this.mode;
  }

  public getDebugState(): unknown {
    const view = this.readView();
    const effects = this.service.getInteriorEffectSummary?.() ?? null;
    const exteriorEffects = this.service.getExteriorEffectSummary?.() ?? null;
    const base = {
      open: !this.closed,
      mode: this.mode,
      panelRect: this.panelRect,
      selectedPaletteCatalogId: this.selectedPaletteCatalogId,
      selectedModuleId: this.selectedModuleId,
      gridInfo: this.lastGridInfo,
      notice: this.notice,
      noticeIsError: this.noticeIsError,
      draftActive: view?.draftActive ?? null,
      dirty: view?.dirty ?? null,
      previewActive: view?.previewActive ?? null,
      revision: view?.revision ?? null,
      issues: Array.isArray(view?.issues) ? view.issues.map((i: any) => ({ code: i.code, message: i.message, instanceId: i.instanceId })) : [],
      exteriorEffects,
    };
    if (this.mode === "interior") {
      return {
        ...base,
        interiorModules: Array.isArray(view?.modules) ? view.modules.map((m: any) => ({ id: m.id, catalogId: m.catalogId, displayName: m.displayName, kind: m.kind, gridX: m.gridX, gridY: m.gridY, rotation: m.rotation, rect: m.rect })) : [],
        accessibility: view?.accessibility ? { ok: view.accessibility.ok, issues: view.accessibility.issues.map((i: any) => ({ code: i.code, message: i.message, instanceId: i.instanceId })) } : null,
        effects,
      };
    }
    return {
      ...base,
      facade: Array.isArray(view?.facadeSlots) ? view.facadeSlots.map((s: any) => ({ id: s.id, selected: s.selectedCatalogId, label: s.displayName })) : [],
      frontage: Array.isArray(view?.frontage?.modules) ? view.frontage.modules.map((m: any) => ({ id: m.id, catalogId: m.catalogId, gridX: m.gridX, gridY: m.gridY, rotation: m.rotation })) : [],
    };
  }

  private readView(): any {
    try {
      return this.mode === "interior"
        ? this.service.getInteriorDraftView?.() ?? null
        : this.service.getExteriorDraftView?.() ?? null;
    } catch {
      return null;
    }
  }

  /** TASK-011B：在同一编辑器内切换“店内 / 店面”；共用同一草稿与确认/取消。 */
  public setMode(nextMode: "exterior" | "interior"): void {
    if (this.closed || nextMode === this.mode || (nextMode==="interior"&&this.callbacks.exteriorOnly)) return;
    if (this.drag || this.readView()?.previewActive) return;
    this.mode = nextMode;
    this.facadePage = false;
    this.interiorPalettePage=0;this.shelfPalettePage=0;this.shelfPaletteHost=null;
    try { this.service.clearDraftPreview?.(); } catch { /* ignore */ }
    this.selectedModuleId = null;
    this.drag = null;
    this.placementRotation = 0;
    this.selectedPaletteCatalogId = nextMode === "interior" ? "deco_plant" : "ext_pot_plant";
    this.setNotice("", false);
    this.emitUiEvent("ui.click");
    this.refresh();
  }

  private prepare(): void {
    if (this.prepared) return;
    this.prepared = true;
    try { this.service.startDraft?.(); } catch { /* view will report lack of draft */ }
  }

  public refresh(): void {
    if (this.closed) return;
    const W = this.viewport.width;
    const H = this.viewport.height;
    const topUi = H - 68;
    const panelW = this.folded ? 104 : 398;
    const panelH = this.folded ? 82 : Math.min(548, topUi - 8);
    this.panelRect = { x: W - 8 - panelW, y: topUi - panelH, width: panelW, height: panelH };
    for (const child of [...this.panelRoot.children]) child.destroy();
    const view = this.readView();
    this.panelRoot.setPosition(
      this.panelRect.x + this.panelRect.width / 2 - W / 2,
      this.panelRect.y + this.panelRect.height / 2 - H / 2,
      0,
    );
    const w = this.panelRect.width;
    const h = this.panelRect.height;
    const bg = this.panelRoot.getComponent(Graphics) ?? this.panelRoot.addComponent(Graphics);
    bg.clear();
    bg.fillColor = INK;
    bg.strokeColor = GOLD;
    bg.lineWidth = 2;
    bg.roundRect(-w / 2, -h / 2, w, h, 14);
    bg.fill(); bg.stroke();

    const addLabel = (name: string, text: string, x: number, y: number, width: number, height: number, size: number, color: Color = CREAM, align = Label.HorizontalAlign.LEFT): Label => {
      const node = new Node(name);
      node.layer = this.panelRoot.layer;
      node.parent = this.panelRoot;
      node.addComponent(UITransform).setContentSize(width, height);
      node.setPosition(x, y, 0);
      const label = node.addComponent(Label);
      label.string = text;
      label.fontSize = size;
      label.lineHeight = height;
      label.useSystemFont = true;
      label.fontFamily = "Arial";
      label.color = color;
      label.horizontalAlign = align;
      label.verticalAlign = Label.VerticalAlign.CENTER;
      label.overflow = Label.Overflow.SHRINK;
      return label;
    };
    const addButton = (name: string, text: string, x: number, y: number, bw: number, bh: number, fill: Color, onClick: () => void, size = 15, selected = false): void => {
      const node = new Node(name);
      node.layer = this.panelRoot.layer;
      node.parent = this.panelRoot;
      node.addComponent(UITransform).setContentSize(bw, bh);
      node.setPosition(x, y, 0);
      const g = node.addComponent(Graphics);
      g.fillColor = selected ? BUTTON_SELECTED : fill;
      g.strokeColor = selected ? GOLD : BUTTON_STROKE;
      g.lineWidth = selected ? 2.5 : 1.6;
      g.roundRect(-bw / 2, -bh / 2, bw, bh, 7);
      g.fill(); g.stroke();
      const labelNode = new Node("Label");
      labelNode.layer = this.panelRoot.layer;
      labelNode.parent = node;
      labelNode.addComponent(UITransform).setContentSize(bw - 8, bh - 6);
      const label = labelNode.addComponent(Label);
      label.string = text;
      label.fontSize = size;
      label.lineHeight = bh - 6;
      label.useSystemFont = true;
      label.fontFamily = "Arial";
      label.color = CREAM;
      label.horizontalAlign = Label.HorizontalAlign.CENTER;
      label.verticalAlign = Label.VerticalAlign.CENTER;
      label.overflow = Label.Overflow.SHRINK;
      node.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
        if (event.propagationStopped !== undefined) event.propagationStopped = true;
        if (this.closed || this.drag !== null) return;
        if (this.readView()?.previewActive && !/Undo|Cancel|Confirm|Fold|Fine/.test(name)) {
          this.setNotice("先撤销红框，再编辑", true);
          this.refresh();
          return;
        }
        onClick();
      });
    };

    const inside = this.mode === "interior";
    const coarse = inside && !!view?.placementGrid;
    const tag = inside ? "Interior" : "Exterior";
    const fold = () => { this.folded = !this.folded; this.refresh(); };
    if (this.folded) {
      if (!inside && this.callbacks.indoor) this.renderFacadeDraft(view?.snapshot);
      addButton("Fold", "展开", 0, 0, 94, 70, BUTTON, fold, 22);
      this.updateGridPreview();
      return;
    }
    const top = h / 2;
    const step = (h - 68) / 6;
    const center = Label.HorizontalAlign.CENTER;
    const row = (r: number) => top - 6 - (r + 0.5) * step;
    const tile = (r: number, i: number, count: number, name: string, text: string, act: () => void,
      selected = false, size = 21, fill = BUTTON) => {
      const unit = (w - 14) / count;
      addButton(name, text, (i + 0.5 - count/2)*unit, row(r), unit-6, step-5, fill, act, size, selected);
    };
    if(this.callbacks.exteriorOnly){
      const unit=(w-14)/4;
      addLabel("BackroomInteriorLocked","店内固定\n扩建未开放",-1.5*unit,row(0),unit-6,step-5,16,MUTED,center);
    }else tile(0,0,4,"EditorTabInterior","店内",()=>this.setMode("interior"),inside);
    tile(0,1,4,"EditorTabExterior","店面",()=>this.setMode("exterior"),!inside);
    tile(0,2,4,"Fine",coarse?(this.fineGrid?"坐标关":"坐标开"):(this.fineGrid?"细格":"主格"),()=>{this.fineGrid=!this.fineGrid;this.refresh()},this.fineGrid);
    tile(0,3,4,"Fold","收起",fold);
    this.computeGridInfo(view);
    const modules = inside ? view?.modules : view?.frontage?.modules;
    const selected = modules?.find((m: any)=>m.id===this.selectedModuleId);
    const shelf = inside && selected?.kind === "shelf";
    const palette = (id:string,title:string,i:number) => tile(1+Math.floor(i/3),i%3,3,tag+"Palette_"+id,title,()=>{
      this.selectedPaletteCatalogId=id;
      this.selectedModuleId=null;
      this.cameraHandActive=false;
      this.placementRotation=0;
      this.setNotice(title+(id==="deco_dining_table"?" · 设计4座，需留前后通道":id==="deco_dining_bar"?" · 设计3座，需留正面通道":" · 点空格放置"),false);
      this.refresh();
    },id===this.selectedPaletteCatalogId,20);
    if (!inside && this.callbacks.indoor) this.renderFacadeDraft(view?.snapshot);
    if (shelf) {
      const options = view.catalog.filter((item:any)=>item.kind==="shelf" && item.shelfContainerId===selected.shelfContainerId);
      if(this.shelfPaletteHost!==selected.id){this.shelfPaletteHost=selected.id;this.shelfPalettePage=0;}
      const pageSize=options.length>4?3:4,pages=Math.max(1,Math.ceil(options.length/pageSize));
      this.shelfPalettePage=Math.min(this.shelfPalettePage,pages-1);
      options.slice(this.shelfPalettePage*pageSize,(this.shelfPalettePage+1)*pageSize).forEach((item:any,i:number)=>{
        const id=String(item.id);
        const kind=id.endsWith("_hot_food")?"热食柜":id.endsWith("_cold_upright")?"立式冷柜":id.endsWith("_cold_double")?"双面冷柜":id.endsWith("_island")?"岛台":item.shelfSpecCostCents?String(item.displayName).slice(-2):"原架";
        const fp=this.placementFootprint(view,item.footprint.cellsX,item.footprint.cellsY);
        const title = kind+" "+item.shelfCapacity+"件  "+fp.cellsX+"×"+fp.cellsY+"  ¥"+item.shelfSpecCostCents/100;
        tile(1+Math.floor(i/2),i%2,2,"InteriorShelfSpec_"+item.id,title,()=>this.chooseShelfVariant(item.id),item.id===selected.catalogId,18);
      });
      if(pages>1)tile(2,1,2,"InteriorShelfSpecNext","下一页 "+(this.shelfPalettePage+1)+"/"+pages,()=>{this.shelfPalettePage=(this.shelfPalettePage+1)%pages;this.refresh();},false,18);
    } else if (inside) {
      const options:any[]=view?.decorations??[];
      const pageSize=options.length>6?5:6,pages=Math.max(1,Math.ceil(options.length/pageSize));
      this.interiorPalettePage=Math.min(this.interiorPalettePage,pages-1);
      options.slice(this.interiorPalettePage*pageSize,(this.interiorPalettePage+1)*pageSize).forEach((item:any,i:number)=>palette(item.id,item.id==="deco_dining_table"?"餐桌·设计4座":item.id==="deco_dining_bar"?"吧台·设计3座":item.displayName,i));
      if(pages>1)tile(2,2,3,"InteriorPaletteNext","下一页 "+(this.interiorPalettePage+1)+"/"+pages,()=>{this.interiorPalettePage=(this.interiorPalettePage+1)%pages;this.refresh();},false,18);
    } else if (!this.facadePage) {
      TOWN_FRONTAGE_CATALOG.forEach((item,i)=>palette(item.catalogId,item.displayName,i));
    } else {
      TOWN_FACADE_SLOTS.forEach((slot,i)=>{
        const live = view?.facadeSlots?.find((v:any)=>v.id===slot.slotId);
        const choices = [...slot.options.filter(o=>o.catalogId!==null),{catalogId:null,displayName:"不摆放"}];
        const current = Math.max(0,choices.findIndex(o=>o.catalogId===live?.selectedCatalogId));
        tile(1+Math.floor(i/3),i%3,3,"ExteriorFacadeNext_"+slot.slotId,
          slot.label+" · "+choices[current]!.displayName,
          ()=>this.applyFacade(slot.slotId,choices[(current+1)%choices.length]!.catalogId),false,18);
      });
    }
    tile(3,0,3,tag+"Rotate","旋转 ↻",()=>this.rotateSelected());
    tile(3,1,3,shelf?"Deselect":tag+"Remove",shelf?"装饰库":"移除",()=>{
      if(!shelf) return this.removeSelected();
      this.selectedModuleId=null; this.setNotice("",false);this.refresh();
    });
    tile(3,2,3,tag+"Undo",view?.previewActive?"撤销红框":"撤销",()=>this.undo());
    const area=view?.extensions?.[0];
    if (inside && area) {
      const cells=Math.round(area.rect.width*area.rect.height/this.interiorGrid(view).cell**2);
      tile(4,0,2,"InteriorExpand_"+area.id,area.unlocked?"北区 +"+cells+"格":"扩建 "+cells+"格 ¥"+area.costCents/100,
        ()=>{if(!area.unlocked)this.unlockExtension(area.id)},area.unlocked,20);
    } else {
      tile(4,0,2,"FacadePage",this.facadePage?"看门前摆件":"换招牌 / 墙饰",()=>{this.facadePage=!this.facadePage;this.refresh()});
    }
    tile(4,1,2,tag+"MoveCamera",this.cameraHandActive?"结束平移":"移动视角",()=>this.toggleCameraHand(),this.cameraHandActive);
    const info=this.lastGridInfo;
    const blocked=view?.previewActive || view?.accessibility?.ok===false;
    const issue=view?.issues?.[0] ?? view?.accessibility?.issues?.[0];
    const coords=info ? "列"+info.col+" 行"+info.row+"   "+info.cellsX+"×"+info.cellsY+" 格" : "";
    const summary=inside ? this.service.getInteriorEffectSummary?.() : this.service.getExteriorEffectSummary?.();
    const hint = blocked ? (info?.reason || shortIssue(issue))+" · 撤销红框"
      : this.noticeIsError ? this.notice : shelf ? (selected.shelfEnforceCategories ? "限售品类："+selected.productCategories.map((id:string)=>CATEGORY_SHORT[id]??"指定品类").join("/") : "换型保留库存和单价")
      : this.notice || summary?.lines?.[0] || "点空格放置 · 拖动物件移动";
    addLabel(tag+"Notice",coords || (inside?(coarse?view.placementGrid.cols+"×"+view.placementGrid.rows+" 基础格 · 金框固定":"每大格 4×4 · 金框为固定区"):"门前留出通道"),0,row(4)-step/2-13,w-20,24,18,GOLD,center);
    addLabel(tag+"Accessibility",hint,0,row(4)-step/2-39,w-22,25,18,blocked||this.noticeIsError?RED:MINT,center);
    const cost=(this.service.draftCost?.()??0)/100;
    addButton(tag+"Confirm",blocked?"位置无效":cost?"确认 ¥"+cost:inside?"确认装修":"确认摆放",-77,-top+step/2+5,222,step-5,
      blocked?INK_ROW:new Color(39,112,94),()=>this.confirm(),23);
    addButton(tag+"Cancel","取消",116,-top+step/2+5,146,step-5,BUTTON,()=>this.cancel(),21);
    this.updateGridPreview();
  }

  private emitUiEvent(event: AudioEventName): void {
    try { this.callbacks.onUiEvent?.(event); } catch { /* ignore */ }
  }

  private setNotice(text: string, isError: boolean): void {
    this.notice = text;
    this.noticeIsError = isError;
  }

  // ---- TASK-025：网格/行列/候选格预览 ------------------------------------------------

  private interiorGrid(view:any):{cell:number;ox:number;oy:number;canonical:number;coarse:boolean} {
    const space=view?.placementGrid??view?.gridSpace;
    return {cell:Number(space?.cellSize)||16,ox:Number(space?.originX)||0,oy:Number(space?.originY)||0,canonical:Number(view?.gridSize)||16,coarse:!!view?.placementGrid};
  }
  private placementCoords(view:any,gx:number,gy:number):{gridX:number;gridY:number}{
    const {cell,ox,oy,canonical}=this.interiorGrid(view);
    return {gridX:(gx*canonical-ox)/cell,gridY:(gy*canonical-oy)/cell};
  }
  private canonicalPlacement(view:any,gx:number,gy:number):{readonly gridX:number;readonly gridY:number}{
    const {cell,ox,oy,canonical}=this.interiorGrid(view);
    return this.service.getInteriorPlacementAnchor?.(ox+(gx+.5)*cell,oy+(gy+.5)*cell)??{gridX:(ox+gx*cell)/canonical,gridY:(oy+gy*cell)/canonical};
  }
  private placementFootprint(view:any,cx:number,cy:number):{cellsX:number;cellsY:number}{
    const {cell,canonical}=this.interiorGrid(view);
    return {cellsX:cx*canonical/cell,cellsY:cy*canonical/cell};
  }

  private candidateGridInfo(view: any): { gridX: number; gridY: number; rotation: number; cellsX: number; cellsY: number } | null {
    if (this.mode === "interior") {
      if (this.drag !== null) {
        const drag = this.drag;
        let catalogId: string | null = drag.catalogId ?? null;
        if (drag.mode === "move" && drag.instanceId !== undefined) {
          const mod = (Array.isArray(view?.modules) ? view.modules : []).find((m: any) => m.id === drag.instanceId);
          catalogId = mod?.catalogId ?? catalogId;
        }
        const entry = (Array.isArray(view?.catalog) ? view.catalog : []).find((c: any) => c.id === catalogId);
        if (entry === undefined) return null;
        const swap = Math.abs(drag.rotation % 180) === 90;
        return {
          ...this.placementCoords(view,drag.gridX,drag.gridY), rotation: drag.rotation,
          ...this.placementFootprint(view,swap ? entry.footprint.cellsY : entry.footprint.cellsX,swap ? entry.footprint.cellsX : entry.footprint.cellsY),
        };
      }
      if (this.selectedModuleId !== null) {
        const mod = (Array.isArray(view?.modules) ? view.modules : []).find((m: any) => m.id === this.selectedModuleId);
        if (mod !== undefined) {
          const rectWidth = Number(mod.rect?.width);
          const rectHeight = Number(mod.rect?.height);
          return {
            ...this.placementCoords(view,mod.gridX,mod.gridY), rotation: Number(mod.rotation) || 0,
            ...this.placementFootprint(view,Number(mod.footprint?.cellsX ?? (Number.isFinite(rectWidth) ? rectWidth / this.interiorGrid(view).canonical : 1)),Number(mod.footprint?.cellsY ?? (Number.isFinite(rectHeight) ? rectHeight / this.interiorGrid(view).canonical : 1))),
          };
        }
      }
      return null;
    }
    const catalog: any[] = this.mode === "exterior" && Array.isArray(view?.frontage?.catalog) ? view.frontage.catalog : [];
    let catalogId: string | null = null;
    let gridX: number | null = null;
    let gridY: number | null = null;
    let rotation = 0;
    if (this.drag !== null) {
      catalogId = this.drag.catalogId ?? null;
      if (this.drag.mode === "move" && this.drag.instanceId !== undefined) {
        const mod = (Array.isArray(view?.frontage?.modules) ? view.frontage.modules : []).find((m: any) => m.id === this.drag!.instanceId);
        catalogId = mod?.catalogId ?? catalogId;
      }
      gridX = this.drag.gridX; gridY = this.drag.gridY; rotation = this.drag.rotation;
    } else if (this.selectedModuleId !== null) {
      const mod = (Array.isArray(view?.frontage?.modules) ? view.frontage.modules : []).find((m: any) => m.id === this.selectedModuleId);
      if (mod !== undefined) {
        catalogId = mod.catalogId; gridX = mod.gridX; gridY = mod.gridY; rotation = Number(mod.rotation) || 0;
      }
    }
    if (catalogId === null || gridX === null || gridY === null) return null;
    const entry = catalog.find((c: any) => c.id === catalogId);
    if (entry === undefined) return null;
    const swap = Math.abs(rotation % 180) === 90;
    return {
      gridX, gridY, rotation,
      cellsX: swap ? entry.footprint.cellsY : entry.footprint.cellsX,
      cellsY: swap ? entry.footprint.cellsX : entry.footprint.cellsY,
    };
  }

  private computeGridInfo(view: any): void {
    this.lastGridInfo = null;
    if (view === null || view === undefined) return;
    let candidate = this.candidateGridInfo(view);
    // 拖拽结束后非法落点只以 preview 存在：从预览实例恢复候选格，继续显示红格×与原因。
    if (this.drag === null && view.previewActive === true) {
      const source = this.mode === "interior" ? view.modules : view.frontage?.modules;
      const previewModule = (Array.isArray(source) ? source : []).find((item: any) => typeof item.id === "string" && item.id.includes("_preview"));
      if (previewModule !== undefined) {
        const catalog = this.mode === "interior" ? view.catalog : view.frontage?.catalog;
        const entry = (Array.isArray(catalog) ? catalog : []).find((item: any) => item.id === previewModule.catalogId);
        if (entry !== undefined) {
          const rotation = Number(previewModule.rotation) || 0;
          const swap = Math.abs(rotation % 180) === 90;
          const fp={cellsX:swap ? Number(entry.footprint.cellsY) : Number(entry.footprint.cellsX),cellsY:swap ? Number(entry.footprint.cellsX) : Number(entry.footprint.cellsY)};
          candidate = this.mode==="interior" ? {
            ...this.placementCoords(view,Number(previewModule.gridX),Number(previewModule.gridY)),rotation,
            ...this.placementFootprint(view,fp.cellsX,fp.cellsY)
          } : {gridX:Number(previewModule.gridX),gridY:Number(previewModule.gridY),rotation,...fp};
        }
      }
    }
    if (candidate === null) return;
    const issues: readonly { message?: string; code?: string }[] = Array.isArray(view.issues) ? view.issues : [];
    let valid = issues.length === 0;
    let reason = issues.length > 0 ? shortIssue(issues[0]) : "";
    if (this.mode === "interior") {
      const access = view.accessibility;
      if (access !== null && access !== undefined && access.ok === false) {
        valid = false;
        const first = Array.isArray(access.issues) ? access.issues[0] : null;
        reason = shortIssue(first);
      }
    }
    this.lastGridInfo = {
      ...candidate,
      col: candidate.gridX + 1,
      row: candidate.gridY + 1,
      valid,
      reason,
    };
  }

  private clearGridOverlay(): void {
    if (this.gridRoot !== null && this.gridRoot.isValid) this.gridRoot.destroy();
    this.gridRoot = null;
  }

  private updateGridPreview(): void {
    const view = this.readView();
    this.computeGridInfo(view);
    this.drawGridOverlay(view);
  }

  private drawGridOverlay(view: any): void {
    this.clearGridOverlay();
    const parent = this.worldOverlayParent;
    if (parent === null || !parent.isValid) return;
    if (this.callbacks.indoor === true && this.mode === "exterior") return; // 店内门面草稿在面板内自带 16px 网格
    let ox = 0; let oy = 0; let cols = 0; let rows = 0; let cell = 16;
    if (this.mode === "interior") {
      const space = view?.placementGrid??view?.gridSpace;
      if (space === undefined || space === null) return;
      ox = Number(space.originX); oy = Number(space.originY); cols = Number(space.cols); rows = Number(space.rows); cell = Number(space.cellSize) || 16;
    } else {
      const frontage = view?.frontage;
      if (frontage === undefined || frontage === null) return;
      ox = Number(frontage.origin.x); oy = Number(frontage.origin.y);
      cols = Number(frontage.gridWidth); rows = Number(frontage.gridHeight); cell = Number(view.gridSize) || 16;
    }
    const node = new Node("LayoutGridOverlay");
    node.layer = parent.layer;
    node.parent = parent;
    node.setPosition(0, 0, 0);
    const g = node.addComponent(Graphics);
    const iso = this.mode==="interior" && isShopIsoRoot(parent);
    const coarse=this.mode==="interior"&&!!view?.placementGrid;
    const point=(x:number,y:number)=>iso?projectShopPoint(x,y):{x,y};
    const move=(x:number,y:number)=>{const p=point(x,y);g.moveTo(p.x,p.y);};
    const line=(x:number,y:number)=>{const p=point(x,y);g.lineTo(p.x,p.y);};
    const region=(x:number,y:number,w:number,h:number)=>{
      if(iso)isoGroundRect(g,{x,y,width:w,height:h},g.fillColor,g.strokeColor,g.lineWidth);
      else {g.rect(x,y,w,h);g.fill();g.stroke();}
    };
    // 深色主格在木纹上仍可见，选中区域以实际碰撞单位细分。
    const shade = (rect: {x:number;y:number;width:number;height:number}, fill: Color, edge: Color) => {
      g.fillColor = fill; g.strokeColor = edge; g.lineWidth = 2;
      region(rect.x, rect.y, rect.width, rect.height);
    };
    shade({x:ox,y:oy,width:cols*cell,height:rows*cell},new Color(23,70,72,iso?14:49),GOLD);
    for (const region of view.fixedRegions ?? []) {
      if(coarse&&region.kind==="wall")continue;
      shade(region.rect, region.kind==="entrance"?new Color(255,215,100,90):new Color(61,46,37,103),GOLD);
    }
    if(view.frontage) shade(view.frontage.doorClearance,new Color(255,215,100,98),GOLD);
    for (const mod of view.modules ?? view.frontage?.modules ?? []) {
      const rect = mod.rect ?? frontageModuleRect(mod);
      if (rect) shade(rect,new Color(26,67,76,iso?20:54),new Color(104,222,204));
    }
    const focus = this.lastGridInfo;
    const lines = (vertical:boolean, length:number, extent:number) => {
      for(let n=0;n<=length;n++){
        const major=coarse||n%4===0;
        const start=focus ? (vertical?focus.gridX:focus.gridY) : 0;
        const end=start+(focus ? (vertical?focus.cellsX:focus.cellsY) : 0);
        const local=!!focus && n>=start-2 && n<=end+2;
        if(!major && !this.fineGrid && !local)continue;
        const full=major || this.fineGrid || !focus;
        const a=full ? 0:Math.max(0,(vertical?focus.gridY:focus.gridX)-2);
        const b=full ? extent:Math.min(extent,(vertical?focus.gridY+focus.cellsY:focus.gridX+focus.cellsX)+2);
        g.lineWidth=major?2:1;
        g.strokeColor=major?new Color(34,58,62,156):new Color(255,248,218,150);
        move(ox+(vertical?n:a)*cell,oy+(vertical?a:n)*cell);
        line(ox+(vertical?n:b)*cell,oy+(vertical?b:n)*cell);
        g.stroke();
      }
    };
    lines(true,cols,rows); lines(false,rows,cols);
    for (const area of view.extensions ?? []) {
      shade(area.rect,area.unlocked ? new Color(46,166,120,115) : new Color(40,43,47,100),area.unlocked?MINT:GOLD);
      if(coarse){
        if(!area.unlocked){
          for(let x=area.rect.x;x<area.rect.x+area.rect.width;x+=cell)
            shade({x,y:area.rect.y,width:cell,height:area.rect.height},new Color(40,43,47,15),GOLD);
        }
        continue;
      }
      const title = new Node("BayState"); title.layer = node.layer; title.parent = node;
      const p=point(area.rect.x+area.rect.width/2,area.rect.y+area.rect.height/2);title.setPosition(p.x,p.y,0);
      const label=title.addComponent(Label);label.fontSize=19;label.lineHeight=24;
      label.string=area.unlocked?"北区 · 已开放":"北区 · 待扩建";label.color=CREAM;
    }
    // 入口箭头（S 侧门洞朝店内）。
    if (this.mode === "interior" && Array.isArray(view?.fixedRegions)) {
      const entrance = view.fixedRegions.find((region: any) => region.kind === "entrance");
      if (entrance !== undefined) {
        const cx = entrance.rect.x + entrance.rect.width / 2;
        const topY = entrance.rect.y + entrance.rect.height + 22;
        g.strokeColor = GOLD; g.fillColor = GOLD; g.lineWidth = 2;
        move(cx, topY - 18); line(cx, topY); g.stroke();
        move(cx - 7, topY - 7); line(cx, topY + 2); line(cx + 7, topY - 7); g.stroke();
      }
    }
    const info = this.lastGridInfo;
    if (info !== null) {
      const x = ox + info.gridX * cell;
      const y = oy + info.gridY * cell;
      const width = info.cellsX * cell;
      const height = info.cellsY * cell;
      g.lineWidth = 2;
      if (info.valid) {
        g.fillColor = new Color(43, 146, 120, 70);
        g.strokeColor = MINT;
      } else {
        g.fillColor = new Color(233, 140, 120, 82);
        g.strokeColor = RED;
      }
      region(x,y,width,height);
      if (!info.valid) {
        g.lineWidth = 1;
        for (let cx = 0; cx < info.cellsX; cx += 1) {
          for (let cy = 0; cy < info.cellsY; cy += 1) {
            const px = x + cx * cell; const py = y + cy * cell;
            move(px, py); line(px + cell, py + cell);
            move(px + cell, py); line(px, py + cell);
          }
        }
        g.stroke();
      }
    }
    // 每 4 格的 1 基行列刻度（少字）。
    for (let col = 0; col < cols && !(coarse&&this.fineGrid); col += coarse?1:4) {
      const labelNode = new Node(`GridCol_${col + 1}`); labelNode.layer = parent.layer; labelNode.parent = node;
      labelNode.addComponent(UITransform).setContentSize(26, 12);
      const p=point(ox + (col + 0.5) * cell,oy-10);labelNode.setPosition(p.x,p.y,0);
      const label = labelNode.addComponent(Label);
      label.string = String(col + 1); label.fontSize = 10; label.lineHeight = 12; label.useSystemFont = true; label.color = CREAM;
    }
    for (let row = 0; row < rows && !(coarse&&this.fineGrid); row += coarse?1:4) {
      const labelNode = new Node(`GridRow_${row + 1}`); labelNode.layer = parent.layer; labelNode.parent = node;
      labelNode.addComponent(UITransform).setContentSize(26, 12);
      const p=point(ox-14,oy+(row+0.5)*cell);labelNode.setPosition(p.x,p.y,0);
      const label = labelNode.addComponent(Label);
      label.string = String(row + 1); label.fontSize = 10; label.lineHeight = 12; label.useSystemFont = true; label.color = CREAM;
    }
    this.gridRoot = node;
  }

  private chooseShelfVariant(catalogId: string): void {
    if (this.selectedModuleId === null) return;
    let result: { ok: boolean; issues?: readonly { message?: string; code?: string }[] } | undefined;
    try { result = this.service.setShelfVariant?.(this.selectedModuleId, catalogId); } catch { result = undefined; }
    if (result?.ok === true) {
      this.setNotice("已换型：库存、单价、成本保留；确认时计费（不符品类先下架）", false);
      this.emitUiEvent("ui.click");
    } else {
      this.setNotice(issueText(result), true);
      this.emitUiEvent("ui.blocked");
    }
    this.refresh();
  }

  private unlockExtension(extensionId: string): void {
    let result: { ok: boolean; issues?: readonly { message?: string; code?: string }[] } | undefined;
    try { result = this.service.unlockExtension?.(extensionId); } catch { result = undefined; }
    if (result?.ok === true) {
      this.setNotice("扩建已加入草稿：确认时一次性计费；取消/余额不足不扣费", false);
      this.emitUiEvent("ui.click");
    } else {
      this.setNotice(issueText(result), true);
      this.emitUiEvent("ui.blocked");
    }
    this.refresh();
  }

  private applyFacade(slotId: string, catalogId: string | null): void {
    let result: { ok: boolean; issues?: readonly { message?: string; code?: string }[] } | undefined;
    try { result = this.service.setFacadeSlot?.(slotId, catalogId); } catch { result = undefined; }
    if (result?.ok === true) { this.setNotice("", false); this.emitUiEvent("ui.click"); }
    else { this.setNotice(issueText(result), true); this.emitUiEvent("ui.blocked"); }
    this.refresh();
  }

  private rotateSelected(): void {
    const view = this.readView();
    const interior = this.mode === "interior";
    const modules: any[] = Array.isArray(interior ? view?.modules : view?.frontage?.modules)
      ? (interior ? view.modules : view.frontage.modules)
      : [];
    if (this.selectedModuleId !== null) {
      const mod = modules.find((m) => m.id === this.selectedModuleId);
      if (mod === undefined) { this.selectedModuleId = null; this.refresh(); return; }
      const rotation = (((Number(mod.rotation) || 0) + 90) % 360) as 0 | 90 | 180 | 270;
      let result: { ok: boolean; issues?: readonly { message?: string; code?: string }[] } | undefined;
      if (interior) {
        // 先预览旋转候选：非法旋转保留红框预览（确认会被阻止），由用户继续调整/撤销。
        let preview: { ok: boolean; issues?: readonly { message?: string; code?: string }[] } | undefined;
        try { preview = this.service.previewRotateDraftModule?.(this.selectedModuleId, rotation); } catch { preview = undefined; }
        if (preview?.ok === true) {
          try { result = this.service.rotateDraftModule?.(this.selectedModuleId, rotation); } catch { result = undefined; }
        } else {
          result = preview ?? { ok: false, issues: [{ message: "旋转操作失败" }] };
        }
      } else {
        try { result = this.service.rotateDraftModule?.(this.selectedModuleId, rotation); } catch { result = undefined; }
      }
      if (result?.ok === true) { this.setNotice("", false); this.emitUiEvent("ui.click"); }
      else { this.setNotice(issueText(result), true); this.emitUiEvent("ui.blocked"); }
    } else {
      this.placementRotation = (this.placementRotation + 90) % 360;
      this.setNotice(interior
        ? "放置方向：" + this.placementRotation + "°；点空地放置"
        : "放置方向：" + this.placementRotation + "°；点前坪放置", false);
      this.emitUiEvent("ui.click");
    }
    this.refresh();
  }

  private removeSelected(): void {
    const interior = this.mode === "interior";
    if (this.selectedModuleId === null) {
      this.setNotice(interior ? "先点选要移除的装饰（货架不可删除）" : "先点选前坪要移除的装饰", true);
      this.emitUiEvent("ui.blocked");
      this.refresh();
      return;
    }
    if (interior) {
      const mod = (this.readView()?.modules ?? []).find((m: any) => m.id === this.selectedModuleId);
      if (mod?.kind === "shelf") {
        this.setNotice("货架为必需陈列，只能移动/旋转，不能删除；可删除装饰", true);
        this.emitUiEvent("ui.blocked");
        this.refresh();
        return;
      }
    }
    let result: { ok: boolean; issues?: readonly { message?: string; code?: string }[] } | undefined;
    try { result = this.service.deleteDraftModule?.(this.selectedModuleId); } catch { result = undefined; }
    if (result?.ok === true) { this.selectedModuleId = null; this.setNotice("已移除", false); this.emitUiEvent("ui.click"); }
    else { this.setNotice(issueText(result), true); this.emitUiEvent("ui.blocked"); }
    this.refresh();
  }

  private undo(): void {
    // 红色非法预览不是草稿操作：撤销先取消预览、保留之前已放置的合法模块；再次撤销才回退草稿栈。
    // 室内/前坪共用同一 preview 语义（TASK-025 统一）。
    if (this.readView()?.previewActive === true) {
      try { this.service.clearDraftPreview?.(); } catch { /* ignore */ }
      this.setNotice("已取消红框预览；布局未改动", false);
      this.emitUiEvent("ui.click");
      this.refresh();
      return;
    }
    let result: { ok: boolean; issues?: readonly { message?: string; code?: string }[] } | undefined;
    try { result = this.service.undoDraftOperation?.(); } catch { result = undefined; }
    if (result?.ok === true) { this.setNotice("已撤销上一步 · 确认后保存", false); this.emitUiEvent("ui.click"); }
    else { this.setNotice(result?.issues?.[0]?.message ?? "没有可撤销的操作", result !== undefined); this.emitUiEvent("ui.blocked"); }
    this.selectedModuleId = null;
    this.refresh();
  }

  private confirm(): void {
    if (this.closed || this.drag !== null) return;
    {
      const view = this.readView();
      if (view?.previewActive === true) {
        // 预览不是草稿状态：必须先移回合法位置/撤销；避免用户误以为确认了红框/空地候选位置。
        this.emitUiEvent("ui.blocked");
        const issue = Array.isArray(view.issues) && view.issues.length > 0 ? shortIssue(view.issues[0]) : "请先完成或取消当前拖动预览";
        this.setNotice(`无法确认：当前预览未落入草稿（${issue}）；先点空位/撤销或取消预览`, true);
        this.refresh();
        return;
      }
    }
    let result: { ok: boolean; issues?: readonly { message?: string; code?: string }[] } | undefined;
    try { result = this.service.commitDraft?.(); } catch { result = undefined; }
    if (result?.ok === true) {
      this.emitUiEvent("ui.confirm");
      this.closed = true;
      this.destroyRoot();
      this.callbacks.onCommit();
      return;
    }
    this.emitUiEvent("ui.blocked");
    this.setNotice(issueText(result), true);
    this.refresh();
  }

  public cancel(): void {
    if (this.closed) return;
    this.emitUiEvent("ui.cancel");
    try { this.service.clearDraftPreview?.(); } catch { /* ignore */ }
    try { this.service.cancelDraft?.(); } catch { /* ignore */ }
    this.closed = true;
    this.destroyRoot();
    this.callbacks.onCancel();
  }

  private destroyRoot(): void {
    this.clearGridOverlay();
    if (this.root.isValid) this.root.destroy();
  }

  public destroy(): void {
    this.closed = true;
    this.destroyRoot();
  }

  public isPointInPanel(uiX: number, uiY: number): boolean {
    return pointInTownRect(this.panelRect, uiX, uiY);
  }

  /** TASK-015C：手形“移动视角”工具是否开启；开启时编辑器不抢世界拖动。 */
  public isCameraHandActive(): boolean {
    return !this.closed && this.cameraHandActive;
  }

  private toggleCameraHand(): void {
    this.cameraHandActive = !this.cameraHandActive;
    if (this.cameraHandActive) {
      try { this.service.clearDraftPreview?.(); } catch { /* ignore */ }
      this.setNotice("移动视角：拖动世界平移镜头；再点「视角 ✓」返回布置", false);
    } else {
      this.setNotice("已返回布置模式：点空地放置/拖动家具", false);
    }
    this.emitUiEvent("ui.click");
    this.refresh();
  }

  public handleKey(keyCode: number): void {
    if (this.closed) return;
    if (keyCode === 82 || keyCode === 82 + 0) this.rotateSelected(); // R (also handles lowercase keyCode)
    else if (keyCode === 46 || keyCode === 8) this.removeSelected(); // Delete / Backspace
  }

  // In the shop there is no street behind the editor. Use the same art, snapshot
  // and town coordinates as the street, including the editable frontage strip.
  private draftOrigin() {
    return { x: (this.panelRect.x - 384) / 2, y: (this.viewport.height - 320) / 2 };
  }

  private renderFacadeDraft(snapshot: unknown): void {
    const state = resolveTownExteriorRenderState(snapshot);
    const panel = new Node("FacadeDraft"); panel.layer = this.panelRoot.layer; panel.parent = this.panelRoot;
    const origin = this.draftOrigin();
    panel.setPosition(origin.x - this.panelRect.x - this.panelRect.width / 2,
      origin.y - this.panelRect.y - this.panelRect.height / 2);
    const g = panel.addComponent(Graphics);
    g.fillColor = INK; g.roundRect(-14, -14, 412, 348, 12); g.fill();
    g.fillColor = new Color(176, 155, 117); g.rect(0, 0, 384, 128); g.fill();
    g.strokeColor = GOLD; g.lineWidth = 1;
    for (let x=0;x<=384;x+=TOWN_FRONTAGE_GRID) { g.moveTo(x,0); g.lineTo(x,128); }
    for (let y=0;y<=128;y+=TOWN_FRONTAGE_GRID) { g.moveTo(0,y); g.lineTo(384,y); }
    g.stroke();
    const draw = (key: string | null, rect: TownRect | null) => {
      if (!key || !rect) return;
      const frame = PixelArtLibrary.getCurrent()?.getTownSprite(key);
      if (!frame) return;
      const node = new Node(key); node.layer = panel.layer; node.parent = panel;
      node.addComponent(UITransform).setContentSize(rect.width, rect.height);
      node.setPosition(rect.x - 512 + rect.width / 2, rect.y - 768 + rect.height / 2);
      const sprite = node.addComponent(Sprite); sprite.sizeMode = Sprite.SizeMode.CUSTOM; sprite.spriteFrame = frame;
    };
    draw(TOWN_ART.shopBase, { x:544,y:896,width:320,height:192 });
    draw(TOWN_ART.shopDoor, { x:680,y:896,width:48,height:80 });
    for (const slot of TOWN_FACADE_SLOTS) draw(facadeSlotArtKey(slot.slotId, state.facadeSelections[slot.slotId]), slot.rect);
    const sign = facadeSlotArtKey("signboard", state.facadeSelections.signboard);
    if (sign) {
      const plate = new Node("DraftSign"); plate.layer = panel.layer; plate.parent = panel;
      plate.setPosition(192, 272);
      const light = sign === TOWN_ART.signLightbox;
      const bg = plate.addComponent(Graphics);
      bg.fillColor = light ? CREAM : INK; bg.rect(-59, -13, 118, 26); bg.fill();
      const title = new Node("ShopName"); title.layer = panel.layer; title.parent = plate;
      const label = title.addComponent(Label); label.string = "小城杂货"; label.fontSize = 20; label.lineHeight = 24;
      label.color = light ? INK : GOLD;
    }
    for (const prop of state.frontageModules) draw(frontageCatalogEntry(prop.catalogId)?.artKey ?? null, frontageModuleRect(prop));
  }

  private worldPoint(uiX: number, uiY: number): { x: number; y: number } | null {
    if (this.callbacks.indoor && this.mode === "exterior") {
      const o = this.draftOrigin();
      return { x: uiX - o.x + 512, y: uiY - o.y + 768 };
    }
    const root = this.getWorldRootPosition();
    if (root === null) return null;
    const sx=uiX-this.viewport.width/2-root.x,sy=uiY-this.viewport.height/2-root.y;
    if(this.mode==="interior"&&isShopIsoRoot(this.worldOverlayParent))return unprojectShopPoint(sx,sy-(this.drag?.isoLift??0));
    return {x:sx,y:sy};
  }

  private gridForPlacement(catalogId: string, worldX: number, worldY: number, rotation: number): { gridX: number; gridY: number; entry: NonNullable<ReturnType<typeof frontageCatalogEntry>> } | null {
    const entry = frontageCatalogEntry(catalogId);
    if (entry === null) return null;
    const swapped = Math.abs(rotation % 180) === 90;
    const cellsX = swapped ? entry.cellsY : entry.cellsX;
    const cellsY = swapped ? entry.cellsX : entry.cellsY;
    const gridX = Math.round((worldX - TOWN_FRONTAGE_ORIGIN.x) / TOWN_FRONTAGE_GRID - cellsX / 2);
    const gridY = Math.round((worldY - TOWN_FRONTAGE_ORIGIN.y) / TOWN_FRONTAGE_GRID - cellsY / 2);

    return { gridX, gridY, entry };
  }

  private gridForInteriorPlacement(
    catalogId: string,
    worldX: number,
    worldY: number,
    rotation: number,
    view: any,
  ): { gridX: number; gridY: number; cellsX: number; cellsY: number } | null {
    const decorations: any[] = Array.isArray(view?.decorations) ? view.decorations : [];
    const entry = decorations.find((item) => item.id === catalogId);
    if (entry === undefined) return null;
    const swapped = Math.abs(rotation % 180) === 90;
    const {cellsX,cellsY}=this.placementFootprint(view,swapped?Number(entry.footprint?.cellsY??1):Number(entry.footprint?.cellsX??1),swapped?Number(entry.footprint?.cellsX??1):Number(entry.footprint?.cellsY??1));
    const {cell,ox,oy}=this.interiorGrid(view);
    const gx=Math.round((worldX-ox)/cell-cellsX/2),gy=Math.round((worldY-oy)/cell-cellsY/2);
    return {...this.canonicalPlacement(view,gx,gy),cellsX,cellsY};
  }

  private handleInteriorPointerStart(worldX: number, worldY: number, pickedId?:string, isoLift=0): boolean {
    const view = this.readView();
    const modules: any[] = Array.isArray(view?.modules) ? view.modules : [];
    const {cell,ox,oy}=this.interiorGrid(view);
    // 命中已有模块优先（最后绘制/列表末尾者优先）。
    for (let i = modules.length - 1; i >= 0; i -= 1) {
      const mod = modules[i];
      const rect = mod.rect;
      if (rect === undefined || rect === null || (pickedId!==undefined&&mod.id!==pickedId) || !pointInTownRect(rect, worldX, worldY)) continue;
      this.selectedModuleId = mod.id;
      this.selectedPaletteCatalogId = null;
      const cellsX = Math.max(1, Math.round(Number(rect.width) / cell));
      const cellsY = Math.max(1, Math.round(Number(rect.height) / cell));
      const offsetGx = Math.max(0, Math.min(cellsX - 1, Math.floor((worldX - Number(rect.x)) / cell)));
      const offsetGy = Math.max(0, Math.min(cellsY - 1, Math.floor((worldY - Number(rect.y)) / cell)));
      this.drag = { mode: "move", instanceId: mod.id, catalogId: mod.catalogId, offsetGx, offsetGy, rotation: Number(mod.rotation) || 0, gridX: Number(mod.gridX), gridY: Number(mod.gridY), moved: false, isoLift };
      try { this.service.clearDraftPreview?.(); } catch { /* ignore */ }
      this.setNotice("", false);
      this.refresh();
      return true;
    }
    if (this.selectedPaletteCatalogId !== null) {
      const target = this.gridForInteriorPlacement(this.selectedPaletteCatalogId, worldX, worldY, this.placementRotation, view);
      if (target === null) return false;
      this.drag = {
        mode: "add", catalogId: this.selectedPaletteCatalogId, offsetGx: 0, offsetGy: 0,
        rotation: this.placementRotation, gridX: target.gridX, gridY: target.gridY, moved: false,
      };
      const anchor=this.placementCoords(view,target.gridX,target.gridY);
      this.drag.offsetGx = Math.max(0, Math.min(target.cellsX - 1, Math.floor((worldX - ox) / cell)-anchor.gridX));
      this.drag.offsetGy = Math.max(0, Math.min(target.cellsY - 1, Math.floor((worldY - oy) / cell)-anchor.gridY));
      this.previewAt(worldX, worldY);
      this.updateGridPreview();
      return true;
    }
    return false;
  }

  private handleInteriorPointerEnd(uiX: number, uiY: number): void {
    if (this.closed) return;
    const drag = this.drag;
    if (drag === null) return;
    if (this.isPointInPanel(uiX, uiY)) {
      this.drag = null;
      try { this.service.clearDraftPreview?.(); } catch { /* ignore */ }
      this.refresh();
      return;
    }
    const wp = this.worldPoint(uiX, uiY);
    if (wp !== null) this.previewAt(wp.x, wp.y);
    this.drag = null;
    if (!wp) { this.refresh(); return; }
    let result: { ok: boolean; issues?: readonly { message?: string; code?: string }[]; instance?: { id?: string } } | undefined;
    try {
      if (drag.mode === "move" && drag.instanceId !== undefined) {
        result = this.service.moveDraftModule?.(drag.instanceId, drag.gridX, drag.gridY);
      } else if (drag.mode === "add" && drag.catalogId !== undefined) {
        result = this.service.addInteriorModule?.(drag.catalogId, drag.gridX, drag.gridY, drag.rotation);
      }
    } catch {
      result = undefined;
    }
    if (result?.ok === true) {
      try { this.service.clearDraftPreview?.(); } catch { /* ignore */ }
      if (drag.mode === "add") this.selectedModuleId = result.instance?.id ?? this.selectedModuleId;
      this.setNotice(drag.mode === "add" ? "已放置；可继续点空地添加，或拖动它移动" : "已移动", false);
      this.emitUiEvent("ui.click");
    } else {
      // 非法落点：保留预览红框（preview 含非法候选），直到下一次合法操作/撤销/取消；确认会被阻止。
      if (this.readView()?.previewActive !== true) {
        try {
          if (drag.mode === "move" && drag.instanceId !== undefined) this.service.previewMoveDraftModule?.(drag.instanceId, drag.gridX, drag.gridY);
          else if (drag.mode === "add" && drag.catalogId !== undefined) this.service.previewAddInteriorModule?.(drag.catalogId, drag.gridX, drag.gridY, drag.rotation);
        } catch { /* ignore */ }
      }
      this.setNotice(issueText(result), true);
      this.emitUiEvent("ui.blocked");
    }
    this.refresh();
  }

  /** Returns true if the pointer started a placement/move interaction in the world frontage. */
  public handlePointerStart(uiX: number, uiY: number): boolean {
    if (this.closed || this.isPointInPanel(uiX, uiY)) return false;
    if (this.cameraHandActive) return false;
    const wp = this.worldPoint(uiX, uiY);
    if (wp === null) return false;
    if (this.mode === "interior") {
      if(isShopIsoRoot(this.worldOverlayParent)){
        const projected=projectShopPoint(wp.x,wp.y);
        const view=this.readView();
        const modules=(Array.isArray(view?.modules)?view.modules:[]).filter((m:any)=>m.rect&&m.id) as Array<{id:string;rect:TownRect;kind:string;artKey:string}>;
        // Pick the frontmost visible prism at its actual ground footprint; keep height offset while dragging.
        const ordered=isoDepthOrder(modules,m=>isoRectBounds(m.rect),m=>m.id).order.reverse();
        for(const m of ordered){
          const height=shopPropHeight(m.kind,m.artKey);
          for(let z=height;z>=0;z--){
            const ground=unprojectShopPoint(projected.x,projected.y-z);
            if(pointInTownRect(m.rect,ground.x,ground.y))return this.handleInteriorPointerStart(ground.x,ground.y,m.id,z);
          }
        }
      }
      return this.handleInteriorPointerStart(wp.x, wp.y);
    }
    const view = this.readView();
    const modules: any[] = Array.isArray(view?.frontage?.modules) ? view.frontage.modules : [];
    // Hit existing frontage module first (topmost/last created wins).
    for (let i = modules.length - 1; i >= 0; i -= 1) {
      const mod = modules[i];
      const rect = frontageModuleRect({ catalogId: mod.catalogId, gridX: Number(mod.gridX), gridY: Number(mod.gridY), rotation: Number(mod.rotation) || 0 });
      if (rect !== null && pointInTownRect(rect, wp.x, wp.y)) {
        this.selectedModuleId = mod.id;
        this.selectedPaletteCatalogId = null;
        const offsetGx = Math.max(0, Math.min(7, Math.floor((wp.x - rect.x) / TOWN_FRONTAGE_GRID)));
        const offsetGy = Math.max(0, Math.min(7, Math.floor((wp.y - rect.y) / TOWN_FRONTAGE_GRID)));
        this.drag = { mode: "move", instanceId: mod.id, catalogId: mod.catalogId, offsetGx, offsetGy, rotation: Number(mod.rotation) || 0, gridX: Number(mod.gridX), gridY: Number(mod.gridY), moved: false };
        this.setNotice("", false);
        this.refresh();
        return true;
      }
    }
    if (this.selectedPaletteCatalogId !== null) {
      const target = this.gridForPlacement(this.selectedPaletteCatalogId, wp.x, wp.y, this.placementRotation);
      if (target === null) return false;
      this.drag = { mode: "add", catalogId: this.selectedPaletteCatalogId, offsetGx: 0, offsetGy: 0, rotation: this.placementRotation, gridX: target.gridX, gridY: target.gridY, moved: false };
      this.drag.offsetGx = Math.max(0, Math.min(7, Math.floor((wp.x - (TOWN_FRONTAGE_ORIGIN.x + target.gridX * TOWN_FRONTAGE_GRID)) / TOWN_FRONTAGE_GRID)));
      this.drag.offsetGy = Math.max(0, Math.min(7, Math.floor((wp.y - (TOWN_FRONTAGE_ORIGIN.y + target.gridY * TOWN_FRONTAGE_GRID)) / TOWN_FRONTAGE_GRID)));
      this.previewAt(wp.x, wp.y);
      this.updateGridPreview();
      return true;
    }
    return false;
  }

  private previewAt(worldX: number, worldY: number): { gridX: number; gridY: number } | null {
    const drag = this.drag;
    if (drag === null) return null;
    if (this.mode === "interior") {
      const view=this.readView(),{cell,ox,oy}=this.interiorGrid(view);
      const {gridX,gridY}=this.canonicalPlacement(view,Math.floor((worldX-ox) / cell) - drag.offsetGx,Math.floor((worldY-oy) / cell) - drag.offsetGy);
      drag.gridX = gridX;
      drag.gridY = gridY;
      try {
        if (drag.mode === "move" && drag.instanceId !== undefined) {
          this.service.previewMoveDraftModule?.(drag.instanceId, gridX, gridY);
        } else if (drag.mode === "add" && drag.catalogId !== undefined) {
          this.service.previewAddInteriorModule?.(drag.catalogId, gridX, gridY, drag.rotation);
        }
      } catch { /* ignore */ }
      drag.moved = true;
      return { gridX, gridY };
    }
    let target: { gridX: number; gridY: number };
    if (drag.mode === "move") {
      const mod = this.readView()?.frontage?.modules?.find?.((m: any) => m.id === drag.instanceId);
      if (mod === undefined) return null;
      const gxRaw = Math.floor((worldX - TOWN_FRONTAGE_ORIGIN.x) / TOWN_FRONTAGE_GRID) - drag.offsetGx;
      const gyRaw = Math.floor((worldY - TOWN_FRONTAGE_ORIGIN.y) / TOWN_FRONTAGE_GRID) - drag.offsetGy;
      target = { gridX: gxRaw, gridY: gyRaw };
      drag.gridX = target.gridX; drag.gridY = target.gridY;
      try { this.service.previewMoveDraftModule?.(drag.instanceId!, target.gridX, target.gridY); } catch { /* ignore */ }
    } else {
      const placed = this.gridForPlacement(drag.catalogId!, worldX, worldY, drag.rotation);
      if (placed === null) return null;
      target = { gridX: placed.gridX, gridY: placed.gridY };
      drag.gridX = target.gridX; drag.gridY = target.gridY;
      try { this.service.previewAddFrontageModule?.(drag.catalogId!, target.gridX, target.gridY, drag.rotation); } catch { /* ignore */ }
    }
    drag.moved = true;
    return target;
  }

  public handlePointerMove(uiX: number, uiY: number): void {
    if (this.closed || this.drag === null) return;
    if (this.isPointInPanel(uiX, uiY)) {
      try { this.service.clearDraftPreview?.(); } catch { /* ignore */ }
      return;
    }
    const wp = this.worldPoint(uiX, uiY);
    if (wp !== null) {
      this.previewAt(wp.x, wp.y);
      this.updateGridPreview();
    }
  }

  public handlePointerEnd(uiX: number, uiY: number): void {
    if (this.closed) return;
    if (this.mode === "interior") {
      this.handleInteriorPointerEnd(uiX, uiY);
      return;
    }
    const drag = this.drag;
    if (drag === null) return;
    if (this.isPointInPanel(uiX, uiY)) {
      this.drag = null;
      try { this.service.clearDraftPreview?.(); } catch { /* ignore */ }
      this.refresh();
      return;
    }
    const wp = this.worldPoint(uiX, uiY);
    if (wp !== null) this.previewAt(wp.x, wp.y);
    this.drag = null;
    if (!wp) { this.refresh(); return; }
    // Re-read target from drag (previewAt updated gridX/gridY).
    let result: { ok: boolean; issues?: readonly { message?: string; code?: string }[] } | undefined;
    try {
      if (drag.mode === "move" && drag.instanceId !== undefined) {
        result = this.service.moveDraftModule?.(drag.instanceId, drag.gridX, drag.gridY);
      } else if (drag.mode === "add" && drag.catalogId !== undefined) {
        result = this.service.addFrontageModule?.(drag.catalogId, drag.gridX, drag.gridY, drag.rotation);
        if (result?.ok === true) this.selectedModuleId = (result as unknown as { instance?: { id?: string } }).instance?.id ?? this.selectedModuleId;
      }
    } catch {
      result = undefined;
    }
    if (result?.ok === true) {
      this.service.clearDraftPreview?.();
      this.setNotice(drag.mode === "add" ? "已放置；可继续点空地添加，或拖它移动" : "已移动", false);
      this.emitUiEvent("ui.click");
    } else {
      this.setNotice(issueText(result), true);
      this.emitUiEvent("ui.blocked");
    }
    this.refresh();
  }
}
