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
};

interface LooseLayoutService {
  startDraft?: () => unknown;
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
  LAYOUT_INVALID_GRID_COORDINATE: "格坐标非法",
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
  private cameraHandActive = false;
  private drag: { mode: "add" | "move"; instanceId?: string; catalogId?: string; offsetGx: number; offsetGy: number; rotation: number; gridX: number; gridY: number; moved: boolean } | null = null;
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
    if (this.closed || nextMode === this.mode) return;
    this.mode = nextMode;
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
    const topUi = H - 74;
    this.panelRect = { x: W - 10 - 372, y: Math.max(8, topUi - 470), width: 372, height: Math.min(470, Math.max(360, topUi - 8)) };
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
        if (!this.closed) onClick();
      });
    };

    const top = h / 2;
    // 统一编辑器标题行：模式标签页（店内 / 店面）+ 关闭；两个模式共用同一草稿/确认/取消。
    // Labels are centered on their box (Cocos Label anchor 0.5); pass box centers, not left edges.
    addLabel("EditorTitle", this.mode === "interior" ? "店内装修" : "店面改造", -w / 2 + 14 + 56, top - 24, 112, 28, 20, GOLD);
    addButton("EditorTabInterior", "店内", w / 2 - 150, top - 24, 68, 26, BUTTON, () => this.setMode("interior"), 13, this.mode === "interior");
    addButton("EditorTabExterior", "店面", w / 2 - 78, top - 24, 68, 26, BUTTON, () => this.setMode("exterior"), 13, this.mode === "exterior");
    addButton("ExteriorClose", "×", w / 2 - 24, top - 24, 28, 28, BUTTON, () => this.cancel(), 18);
    if (this.mode === "interior") {
      this.renderInteriorPanel(view, w, h, top, addLabel, addButton);
      this.updateGridPreview();
      return;
    }

    if (this.callbacks.indoor) this.renderFacadeDraft(view?.snapshot);
    // ---- facade slots ----
    let cursorY = top - 54;
    addLabel("ExteriorFacadeSection", "门面草稿 · ◀ ▶ 切换，确认后老街可见", 0, cursorY, w - 28, 20, 15, GOLD);
    cursorY -= 22;
    const facadeSlots: any[] = Array.isArray(view?.facadeSlots) ? view.facadeSlots : [];
    for (let index = 0; index < TOWN_FACADE_SLOTS.length; index += 1) {
      const localDef = TOWN_FACADE_SLOTS[index]!;
      const live = facadeSlots.find((item) => item.id === localDef.slotId) ?? facadeSlots[index] ?? null;
      const slotId = live?.id ?? localDef.slotId;
      const slotLabel = live?.displayName ?? localDef.label;
      const candidates: readonly { catalogId: string | null; displayName: string }[] = [
        ...((Array.isArray(live?.candidates) ? live.candidates : localDef.options.map((o) => ({ catalogId: o.catalogId, displayName: o.displayName }))) as { catalogId: string | null; displayName: string }[])
          .filter((c) => c.catalogId === null || localDef.options.some((o) => o.catalogId === c.catalogId)),
        { catalogId: null, displayName: "不摆放" },
      ];
      const selectedCatalog = live !== null && live.selectedCatalogId !== undefined ? live.selectedCatalogId : localDef.defaultCatalogId;
      const currentIndex = Math.max(0, candidates.findIndex((c) => c.catalogId === selectedCatalog));
      const currentName = candidates[currentIndex]?.displayName ?? "不摆放";
      const rowY = cursorY - 12;
      addLabel(`ExteriorFacadeLabel_${slotId}`, slotLabel, -w / 2 + 46, rowY, 64, 22, 14, CREAM);
      const rowG = new Node(`ExteriorFacadeRow_${slotId}`); rowG.layer = this.panelRoot.layer; rowG.parent = this.panelRoot;
      rowG.addComponent(UITransform).setContentSize(174, 22); rowG.setPosition(6, rowY, 0);
      const rgg = rowG.addComponent(Graphics); rgg.fillColor = INK_ROW; rgg.roundRect(-87, -11, 174, 22, 6); rgg.fill();
      addLabel(`ExteriorFacadeValue_${slotId}`, currentName, 6, rowY, 166, 22, 14, selectedCatalog === null ? MUTED : CREAM, Label.HorizontalAlign.CENTER);
      addButton(`ExteriorFacadePrev_${slotId}`, "◀", w / 2 - 66, rowY, 28, 24, BUTTON, () => {
        const next = candidates[(currentIndex - 1 + candidates.length) % candidates.length]!;
        this.applyFacade(slotId, next.catalogId);
      }, 13);
      addButton(`ExteriorFacadeNext_${slotId}`, "▶", w / 2 - 34, rowY, 28, 24, BUTTON, () => {
        const next = candidates[(currentIndex + 1) % candidates.length]!;
        this.applyFacade(slotId, next.catalogId);
      }, 13);
      cursorY -= 28;
    }

    // ---- frontage palette/tools ----
    cursorY -= 6;
    addLabel("ExteriorFrontageSection", "门前前坪 · 摆放外部装饰", 0, cursorY, w - 28, 20, 15, GOLD);
    cursorY -= 23;
    for (let index = 0; index < TOWN_FRONTAGE_CATALOG.length; index += 1) {
      const item = TOWN_FRONTAGE_CATALOG[index]!;
      const col = index % 3;
      const row = Math.floor(index / 3);
      const x = -w / 2 + 14 + 54 + col * 116;
      const y = cursorY - row * 28;
      addButton(`ExteriorPalette_${item.catalogId}`, item.displayName, x, y, 108, 25, BUTTON, () => {
        this.selectedPaletteCatalogId = item.catalogId;
        this.selectedModuleId = null;
        this.placementRotation = 0;
        this.cameraHandActive = false;
        this.setNotice("已选「" + item.displayName + "」：点前坪空地放置，或拖已有装饰", false);
        this.emitUiEvent("ui.click");
        this.refresh();
      }, 15, this.selectedPaletteCatalogId === item.catalogId);
    }
    cursorY -= 60;
    addButton("ExteriorRotate", "旋转 R", -w / 2 + 52, cursorY, 76, 25, BUTTON, () => this.rotateSelected(), 12);
    addButton("ExteriorRemove", "移除 Del", -w / 2 + 132, cursorY, 72, 25, BUTTON, () => this.removeSelected(), 12);
    addButton("ExteriorUndo", "撤销", -w / 2 + 202, cursorY, 56, 25, BUTTON, () => this.undo(), 12);
    addButton("ExteriorMoveCamera", this.cameraHandActive ? "视角 ✓" : "移动视角", -w / 2 + 274, cursorY, 76, 25,
      this.cameraHandActive ? GOLD : BUTTON, () => this.toggleCameraHand(), 12, this.cameraHandActive);

    const modules: any[] = Array.isArray(view?.frontage?.modules) ? view.frontage.modules : [];
    if (this.selectedModuleId !== null && !modules.some((m) => m.id === this.selectedModuleId)) this.selectedModuleId = null;
    const selectedModule = modules.find((m) => m.id === this.selectedModuleId) ?? null;
    const selectedName = selectedModule === null ? null : frontageCatalogEntry(selectedModule.catalogId)?.displayName ?? selectedModule.catalogId;
    let statusLine = "点空地放置 · 拖动已摆装饰 · R 旋转 · Del 删除";
    if (selectedName !== null) statusLine = "已选中：" + selectedName + "（拖动移动）";
    else if (this.notice !== "") statusLine = this.notice;
    addLabel("ExteriorNotice", statusLine, -w / 2 + 14 + (w - 28) / 2, cursorY - 24, w - 28, 20, 12, this.noticeIsError && selectedName === null ? RED : (selectedName !== null ? GOLD : MUTED), Label.HorizontalAlign.CENTER);
    const exteriorSummary = this.service.getExteriorEffectSummary?.() ?? null;
    const bonuses = exteriorSummary?.lines.map(line => line.split(" ← ")[0]).join("  ·  ");
    const exteriorEffectText = bonuses ? "当前门面   " + bonuses : "";
    addLabel("ExteriorHint", exteriorEffectText !== "" ? exteriorEffectText : "红框提示不可放：会挡住门口净空/越界/重叠",
      -w / 2 + 14 + (w - 28) / 2, cursorY - 44, w - 28, 22, 16, exteriorEffectText !== "" ? CREAM : MUTED, Label.HorizontalAlign.CENTER);

    const footerY = -h / 2 + 34;
    addButton("ExteriorConfirm", "确认摆放", -72, footerY, 150, 38, new Color(39, 112, 94, 255), () => this.confirm(), 16);
    addButton("ExteriorCancel", "取消", 84, footerY, 150, 38, BUTTON, () => this.cancel(), 16);
    this.updateGridPreview();
  }

  /** TASK-011B：店内装修面板（与 extern 面板共享标题行/关闭/确认取消位置；footer 使用 InteriorConfirm/InteriorCancel）。 */
  private renderInteriorPanel(
    view: any,
    w: number,
    h: number,
    top: number,
    addLabel: (
      name: string, text: string, x: number, y: number, width: number, height: number, size: number,
      color?: Color, align?: number,
    ) => Label,
    addButton: (
      name: string, text: string, x: number, y: number, bw: number, bh: number, fill: Color,
      onClick: () => void, size?: number, selected?: boolean,
    ) => void,
  ): void {
    const center = Label.HorizontalAlign.CENTER;
    let cursor = top - 52;
    addLabel("InteriorEffectsTitle", "当前店内增益（按货架/商品标签生效）", 0, cursor, w - 28, 20, 15, GOLD, center);
    cursor -= 22;
    const summary = this.service.getInteriorEffectSummary?.() ?? null;
    const lines: readonly string[] = Array.isArray(summary?.lines) ? summary!.lines : [];
    if (lines.length === 0) {
      addLabel("InteriorEffectsLine1", "暂无生效增益：把装饰放到货架附近（半径内）", 0, cursor, w - 28, 20, 14, MUTED, center);
      cursor -= 20;
    } else {
      for (let index = 0; index < Math.min(1, lines.length); index += 1) {
        addLabel(`InteriorEffectsLine${index + 1}`, lines[index] ?? "", 0, cursor, w - 28, 20, 14, CREAM, center);
        cursor -= 20;
      }
    }
    cursor -= 8;

    addLabel("InteriorPaletteTitle", "装饰库（点击选择后点空地放置）", 0, cursor, w - 28, 20, 15, GOLD, center);
    cursor -= 22;
    const decorations: any[] = Array.isArray(view?.decorations) ? view.decorations : [];
    for (let index = 0; index < decorations.length; index += 1) {
      const item = decorations[index]!;
      const col = index % 3;
      const row = Math.floor(index / 3);
      const x = -w / 2 + 14 + 54 + col * 116;
      const y = cursor - row * 28;
      addButton(`InteriorPalette_${item.id}`, String(item.displayName ?? item.id), x, y, 108, 25, BUTTON, () => {
        this.selectedPaletteCatalogId = item.id;
        this.selectedModuleId = null;
        this.placementRotation = 0;
        this.cameraHandActive = false;
        try { this.service.clearDraftPreview?.(); } catch { /* ignore */ }
        this.setNotice("已选「" + String(item.displayName ?? item.id) + "」：点空地放置，或拖已有模块移动", false);
        this.emitUiEvent("ui.click");
        this.refresh();
      }, 15, this.selectedPaletteCatalogId === item.id);
    }
    cursor -= 60;
    addButton("InteriorRotate", "旋转 R", -w / 2 + 48, cursor, 64, 26, BUTTON, () => this.rotateSelected(), 11);
    addButton("InteriorRemove", "移除 Del", -w / 2 + 116, cursor, 64, 26, BUTTON, () => this.removeSelected(), 11);
    addButton("InteriorUndo", "撤销", -w / 2 + 178, cursor, 52, 26, BUTTON, () => this.undo(), 11);
    const extension = Array.isArray(view?.extensions) && view.extensions.length > 0 ? view.extensions[0] : null;
    if (extension !== null) {
      const unlocked = extension.unlocked === true;
      const locks = Array.isArray(view?.extensions) ? view.extensions.filter((item: any) => item.unlocked !== true) : [];
      const target = unlocked && locks.length > 0 ? locks[0] : extension;
      const expandText = target.unlocked === true ? "已扩 ✓" : `扩建 ¥${Math.round(Number(target.costCents) / 100)}`;
      addButton(`InteriorExpand_${target.id}`, expandText, -w / 2 + 242, cursor, 84, 26,
        target.unlocked === true ? MINT : BUTTON, () => this.unlockExtension(target.id), 11);
    }
    addButton("InteriorMoveCamera", this.cameraHandActive ? "视角 ✓" : "视角", -w / 2 + 314, cursor, 56, 26,
      this.cameraHandActive ? GOLD : BUTTON, () => this.toggleCameraHand(), 11, this.cameraHandActive);
    cursor -= 30;

    const modules: any[] = Array.isArray(view?.modules) ? view.modules : [];
    if (this.selectedModuleId !== null && !modules.some((m) => m.id === this.selectedModuleId)) this.selectedModuleId = null;
    const selectedModule = modules.find((m) => m.id === this.selectedModuleId) ?? null;
    if (selectedModule !== null && selectedModule.kind === "shelf") {
      const variants: any[] = (Array.isArray(view?.catalog) ? view.catalog : [])
        .filter((item: any) => item.kind === "shelf" && item.shelfContainerId === selectedModule.shelfContainerId);
      addLabel("InteriorShelfSpecTitle", "货架换型 · 保留容器/库存/单价", 0, cursor, w - 28, 18, 13, GOLD, center);
      cursor -= 20;
      const count = Math.max(1, variants.length);
      const gap = 4;
      const bw = Math.floor((w - 28 - gap * (count - 1)) / count);
      for (let index = 0; index < variants.length; index += 1) {
        const variant = variants[index]!;
        const x = -w / 2 + 14 + bw / 2 + index * (bw + gap);
        const selected = variant.id === selectedModule.catalogId;
        const text = `${String(variant.displayName).replace(/^.*?(小架|大架|专架)$/, "$1")} ${Number(variant.shelfCapacity ?? 0)}`;
        addButton(`InteriorShelfSpec_${variant.id}`, text, x, cursor, bw, 26, BUTTON, () => this.chooseShelfVariant(variant.id), 11, selected);
      }
      cursor -= 28;
      const fee = Number(selectedModule.shelfSpecCostCents ?? 0);
      const feeText = fee > 0 ? `¥${Math.round(fee / 100)}` : "原规格";
      const cats = Array.isArray(selectedModule.productCategories) ? selectedModule.productCategories : [];
      const catText = selectedModule.shelfEnforceCategories === true
        ? "仅" + cats.map((id: string) => CATEGORY_SHORT[id] ?? id).join("/")
        : "原陈列权限";
      const dims = `${selectedModule.footprint?.cellsX ?? 0}×${selectedModule.footprint?.cellsY ?? 0}`;
      addLabel("InteriorShelfSpecInfo", `${dims}格 · ${selectedModule.shelfCapacity ?? 0}件 · ${feeText} · ${catText}`, 0, cursor, w - 28, 18, 12, CREAM, center);
      cursor -= 18;
    }
    let statusLine = "点击/拖动模块移动 · 点空地放置 · R 旋转 · Del 删除";
    if (selectedModule !== null) {
      statusLine = `已选 ${selectedModule.displayName} · 列${selectedModule.gridX + 1} 行${selectedModule.gridY + 1} · ${selectedModule.footprint?.cellsX ?? 0}×${selectedModule.footprint?.cellsY ?? 0}`;
    } else if (this.notice !== "") {
      statusLine = this.notice;
    }
    addLabel("InteriorNotice", statusLine, 0, cursor, w - 28, 18, 12,
      this.noticeIsError && selectedModule === null ? RED : (selectedModule !== null ? GOLD : MUTED), center);
    cursor -= 22;

    const accessibility = view?.accessibility;
    let accessText = "可达性预检：通过（入口/货架/收银台/库存区/出口）";
    let accessColor = MINT;
    if (view?.previewActive === true && Array.isArray(view?.issues) && view.issues.length > 0) {
      const first = view.issues[0];
      accessText = `当前红框位置不可保存：${shortIssue(first)}`;
      accessColor = RED;
    } else if (accessibility !== null && accessibility !== undefined && accessibility.ok === false) {
      const first = Array.isArray(accessibility.issues) ? accessibility.issues[0] : null;
      accessText = "可达性预检未通过：" + shortIssue(first);
      accessColor = RED;
    }
    addLabel("InteriorAccessibility", accessText, 0, cursor, w - 28, 20, 14, accessColor, center);
    cursor -= 20;
    const gridInfo = this.lastGridInfo;
    const hintText = gridInfo === null
      ? "绿格 ✔可放 · 红格 ✖不可放 · 点选/拖动/旋转后确认"
      : `${gridInfo.valid ? "✔ 可放" : "✖ " + (gridInfo.reason || "不可放")} · 列${gridInfo.col} 行${gridInfo.row} · ${gridInfo.cellsX}×${gridInfo.cellsY}`;
    addLabel("InteriorHint", hintText, 0, cursor, w - 28, 20, 13, gridInfo !== null && !gridInfo.valid ? RED : MUTED, center);

    const footerY = -h / 2 + 34;
    addButton("InteriorConfirm", "确认装修", -72, footerY, 150, 38, new Color(39, 112, 94, 255), () => this.confirm(), 16);
    addButton("InteriorCancel", "取消", 84, footerY, 150, 38, BUTTON, () => this.cancel(), 16);
  }

  private emitUiEvent(event: AudioEventName): void {
    try { this.callbacks.onUiEvent?.(event); } catch { /* ignore */ }
  }

  private setNotice(text: string, isError: boolean): void {
    this.notice = text;
    this.noticeIsError = isError;
  }

  // ---- TASK-025：网格/行列/候选格预览 ------------------------------------------------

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
          gridX: drag.gridX, gridY: drag.gridY, rotation: drag.rotation,
          cellsX: swap ? entry.footprint.cellsY : entry.footprint.cellsX,
          cellsY: swap ? entry.footprint.cellsX : entry.footprint.cellsY,
        };
      }
      if (this.selectedModuleId !== null) {
        const mod = (Array.isArray(view?.modules) ? view.modules : []).find((m: any) => m.id === this.selectedModuleId);
        if (mod !== undefined) {
          const rectWidth = Number(mod.rect?.width);
          const rectHeight = Number(mod.rect?.height);
          return {
            gridX: mod.gridX, gridY: mod.gridY, rotation: Number(mod.rotation) || 0,
            cellsX: Math.max(1, Math.round(Number(mod.footprint?.cellsX ?? (Number.isFinite(rectWidth) ? rectWidth / 16 : 1)))),
            cellsY: Math.max(1, Math.round(Number(mod.footprint?.cellsY ?? (Number.isFinite(rectHeight) ? rectHeight / 16 : 1)))),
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
    if (candidate === null && view.previewActive === true) {
      const source = this.mode === "interior" ? view.modules : view.frontage?.modules;
      const previewModule = (Array.isArray(source) ? source : []).find((item: any) => typeof item.id === "string" && item.id.includes("_preview"));
      if (previewModule !== undefined) {
        const catalog = this.mode === "interior" ? view.catalog : view.frontage?.catalog;
        const entry = (Array.isArray(catalog) ? catalog : []).find((item: any) => item.id === previewModule.catalogId);
        if (entry !== undefined) {
          const rotation = Number(previewModule.rotation) || 0;
          const swap = Math.abs(rotation % 180) === 90;
          candidate = {
            gridX: Number(previewModule.gridX), gridY: Number(previewModule.gridY), rotation,
            cellsX: swap ? Number(entry.footprint.cellsY) : Number(entry.footprint.cellsX),
            cellsY: swap ? Number(entry.footprint.cellsX) : Number(entry.footprint.cellsY),
          };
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
      const space = view?.gridSpace;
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
    g.lineWidth = 1;
    g.strokeColor = new Color(255, 249, 236, 58);
    for (let index = 0; index <= cols; index += 1) {
      g.moveTo(ox + index * cell, oy); g.lineTo(ox + index * cell, oy + rows * cell);
    }
    for (let index = 0; index <= rows; index += 1) {
      g.moveTo(ox, oy + index * cell); g.lineTo(ox + cols * cell, oy + index * cell);
    }
    g.stroke();
    // 未解锁扩建区用琥珀色淡填充，提示“可解锁但暂不可摆”。
    if (this.mode === "interior" && Array.isArray(view?.extensions)) {
      for (const extension of view.extensions) {
        if (extension.unlocked === true) continue;
        g.fillColor = new Color(241, 201, 109, 54);
        g.rect(extension.rect.x, extension.rect.y, extension.rect.width, extension.rect.height);
        g.fill();
      }
    }
    // 入口箭头（S 侧门洞朝店内）。
    if (this.mode === "interior" && Array.isArray(view?.fixedRegions)) {
      const entrance = view.fixedRegions.find((region: any) => region.kind === "entrance");
      if (entrance !== undefined) {
        const cx = entrance.rect.x + entrance.rect.width / 2;
        const topY = entrance.rect.y + entrance.rect.height + 22;
        g.strokeColor = GOLD; g.fillColor = GOLD; g.lineWidth = 2;
        g.moveTo(cx, topY - 18); g.lineTo(cx, topY); g.stroke();
        g.moveTo(cx - 7, topY - 7); g.lineTo(cx, topY + 2); g.lineTo(cx + 7, topY - 7); g.stroke();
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
      g.rect(x, y, width, height); g.fill(); g.stroke();
      if (!info.valid) {
        g.lineWidth = 1;
        for (let cx = 0; cx < info.cellsX; cx += 1) {
          for (let cy = 0; cy < info.cellsY; cy += 1) {
            const px = x + cx * cell; const py = y + cy * cell;
            g.moveTo(px, py); g.lineTo(px + cell, py + cell);
            g.moveTo(px + cell, py); g.lineTo(px, py + cell);
          }
        }
        g.stroke();
      }
    }
    // 每 4 格的 1 基行列刻度（少字）。
    for (let col = 0; col < cols; col += 4) {
      const labelNode = new Node(`GridCol_${col + 1}`); labelNode.layer = parent.layer; labelNode.parent = node;
      labelNode.addComponent(UITransform).setContentSize(26, 12);
      labelNode.setPosition(ox + (col + 0.5) * cell, oy - 10, 0);
      const label = labelNode.addComponent(Label);
      label.string = String(col + 1); label.fontSize = 10; label.lineHeight = 12; label.useSystemFont = true; label.color = CREAM;
    }
    for (let row = 0; row < rows; row += 4) {
      const labelNode = new Node(`GridRow_${row + 1}`); labelNode.layer = parent.layer; labelNode.parent = node;
      labelNode.addComponent(UITransform).setContentSize(26, 12);
      labelNode.setPosition(ox - 14, oy + (row + 0.5) * cell, 0);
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
    return {
      x: uiX - this.viewport.width / 2 - root.x,
      y: uiY - this.viewport.height / 2 - root.y,
    };
  }

  private gridForPlacement(catalogId: string, worldX: number, worldY: number, rotation: number): { gridX: number; gridY: number; entry: NonNullable<ReturnType<typeof frontageCatalogEntry>> } | null {
    const entry = frontageCatalogEntry(catalogId);
    if (entry === null) return null;
    const swapped = Math.abs(rotation % 180) === 90;
    const cellsX = swapped ? entry.cellsY : entry.cellsX;
    const cellsY = swapped ? entry.cellsX : entry.cellsY;
    let gridX = Math.round((worldX - TOWN_FRONTAGE_ORIGIN.x) / TOWN_FRONTAGE_GRID - cellsX / 2);
    let gridY = Math.round((worldY - TOWN_FRONTAGE_ORIGIN.y) / TOWN_FRONTAGE_GRID - cellsY / 2);
    gridX = Math.max(0, Math.min(24 - cellsX, gridX));
    gridY = Math.max(0, Math.min(8 - cellsY, gridY));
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
    const cellsX = swapped ? Number(entry.footprint?.cellsY ?? 1) : Number(entry.footprint?.cellsX ?? 1);
    const cellsY = swapped ? Number(entry.footprint?.cellsX ?? 1) : Number(entry.footprint?.cellsY ?? 1);
    const gridX = Math.round(worldX / 16 - cellsX / 2);
    const gridY = Math.round(worldY / 16 - cellsY / 2);
    return { gridX, gridY, cellsX, cellsY };
  }

  private handleInteriorPointerStart(worldX: number, worldY: number): boolean {
    const view = this.readView();
    const modules: any[] = Array.isArray(view?.modules) ? view.modules : [];
    // 命中已有模块优先（最后绘制/列表末尾者优先）。
    for (let i = modules.length - 1; i >= 0; i -= 1) {
      const mod = modules[i];
      const rect = mod.rect;
      if (rect === undefined || rect === null || !pointInTownRect(rect, worldX, worldY)) continue;
      this.selectedModuleId = mod.id;
      this.selectedPaletteCatalogId = null;
      const cellsX = Math.max(1, Math.round(Number(rect.width) / 16));
      const cellsY = Math.max(1, Math.round(Number(rect.height) / 16));
      const offsetGx = Math.max(0, Math.min(cellsX - 1, Math.floor((worldX - Number(rect.x)) / 16)));
      const offsetGy = Math.max(0, Math.min(cellsY - 1, Math.floor((worldY - Number(rect.y)) / 16)));
      this.drag = { mode: "move", instanceId: mod.id, catalogId: mod.catalogId, offsetGx, offsetGy, rotation: Number(mod.rotation) || 0, gridX: Number(mod.gridX), gridY: Number(mod.gridY), moved: false };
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
      this.drag.offsetGx = Math.max(0, Math.min(target.cellsX - 1, Math.floor((worldX - target.gridX * 16) / 16)));
      this.drag.offsetGy = Math.max(0, Math.min(target.cellsY - 1, Math.floor((worldY - target.gridY * 16) / 16)));
      this.previewAt(worldX, worldY);
      this.updateGridPreview();
      return true;
    }
    return false;
  }

  private handleInteriorPointerEnd(uiX: number, uiY: number): void {
    if (this.closed) return;
    const drag = this.drag;
    this.drag = null;
    if (drag === null) return;
    if (this.isPointInPanel(uiX, uiY)) {
      try { this.service.clearDraftPreview?.(); } catch { /* ignore */ }
      this.refresh();
      return;
    }
    const wp = this.worldPoint(uiX, uiY);
    if (wp !== null) this.previewAt(wp.x, wp.y);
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
    if (this.mode === "interior") return this.handleInteriorPointerStart(wp.x, wp.y);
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
      const gridX = Math.floor(worldX / 16) - drag.offsetGx;
      const gridY = Math.floor(worldY / 16) - drag.offsetGy;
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
      target = { gridX: Math.max(-4, gxRaw), gridY: Math.max(-4, gyRaw) };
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
    this.drag = null;
    if (drag === null) return;
    if (this.isPointInPanel(uiX, uiY)) {
      try { this.service.clearDraftPreview?.(); } catch { /* ignore */ }
      this.refresh();
      return;
    }
    const wp = this.worldPoint(uiX, uiY);
    if (wp !== null) this.previewAt(wp.x, wp.y);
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
    try { this.service.clearDraftPreview?.(); } catch { /* ignore */ }
    if (result?.ok === true) {
      this.setNotice(drag.mode === "add" ? "已放置；可继续点空地添加，或拖它移动" : "已移动", false);
      this.emitUiEvent("ui.click");
    } else {
      this.setNotice(issueText(result), true);
      this.emitUiEvent("ui.blocked");
    }
    this.refresh();
  }
}
