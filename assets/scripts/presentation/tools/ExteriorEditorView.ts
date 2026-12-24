import { Color, EventTouch, Graphics, Label, Node, UITransform } from "cc";
import type { AudioEventName } from "../../audio/AudioManifest";
import {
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
}

export interface ExteriorEditorCallbacks {
  readonly onCommit: () => void;
  readonly onCancel: () => void;
  /** TASK-014C：面板按钮/放置反馈音（表现层只发事件，由 AudioManager 统一播放）。 */
  readonly onUiEvent?: (event: AudioEventName) => void;
}

function issueText(result: { issues?: readonly { message?: string; code?: string }[] } | null | undefined): string {
  const first = result?.issues?.[0];
  if (first === undefined) return "操作未生效";
  return first.message ?? first.code ?? "操作未生效";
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
  private selectedPaletteCatalogId: string | null = "ext_pot_plant";
  private selectedModuleId: string | null = null;
  private placementRotation = 0;
  private notice = "";
  private noticeIsError = false;
  private drag: { mode: "add" | "move"; instanceId?: string; catalogId?: string; offsetGx: number; offsetGy: number; rotation: number; gridX: number; gridY: number; moved: boolean } | null = null;

  public constructor(
    private readonly parent: Node,
    private readonly viewport: { width: number; height: number },
    private readonly getWorldRootPosition: () => { x: number; y: number } | null,
    private readonly service: LooseLayoutService,
    private readonly callbacks: ExteriorEditorCallbacks,
  ) {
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

  public getDebugState(): unknown {
    const view = this.readView();
    return {
      open: !this.closed,
      panelRect: this.panelRect,
      selectedPaletteCatalogId: this.selectedPaletteCatalogId,
      selectedModuleId: this.selectedModuleId,
      notice: this.notice,
      noticeIsError: this.noticeIsError,
      facade: Array.isArray(view?.facadeSlots) ? view.facadeSlots.map((s: any) => ({ id: s.id, selected: s.selectedCatalogId, label: s.displayName })) : [],
      frontage: Array.isArray(view?.frontage?.modules) ? view.frontage.modules.map((m: any) => ({ id: m.id, catalogId: m.catalogId, gridX: m.gridX, gridY: m.gridY, rotation: m.rotation })) : [],
      draftActive: view?.draftActive ?? null,
      dirty: view?.dirty ?? null,
    };
  }

  private readView(): any {
    try {
      return this.service.getExteriorDraftView?.() ?? null;
    } catch {
      return null;
    }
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
    // Labels are centered on their box (Cocos Label anchor 0.5); pass box centers, not left edges.
    addLabel("ExteriorTitle", "店面改造", -w / 2 + 14 + 56, top - 24, 112, 28, 20, GOLD);
    addLabel("ExteriorSubtitle", "外立面与门前前坪 · 确认保存", -w / 2 + 14 + 112 + 12 + 104, top - 25, 208, 24, 12, MUTED);
    addButton("ExteriorClose", "×", w / 2 - 24, top - 24, 28, 28, BUTTON, () => this.cancel(), 18);

    // ---- facade slots ----
    let cursorY = top - 54;
    addLabel("ExteriorFacadeSection", "外立面槽位（点击 ◀ ▶ 替换/置空）", 0, cursorY, w - 28, 20, 13, GOLD);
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
    addLabel("ExteriorFrontageSection", "门前前坪 · 摆放外部装饰", 0, cursorY, w - 28, 20, 13, GOLD);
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
        this.setNotice("已选「" + item.displayName + "」：点前坪空地放置，或拖已有装饰", false);
        this.emitUiEvent("ui.click");
        this.refresh();
      }, 13, this.selectedPaletteCatalogId === item.catalogId);
    }
    cursorY -= 60;
    addButton("ExteriorRotate", "旋转 R", -w / 2 + 64, cursorY, 86, 25, BUTTON, () => this.rotateSelected(), 13);
    addButton("ExteriorRemove", "移除 Del", -w / 2 + 160, cursorY, 86, 25, BUTTON, () => this.removeSelected(), 13);
    addButton("ExteriorUndo", "撤销", -w / 2 + 256, cursorY, 72, 25, BUTTON, () => this.undo(), 13);

    const modules: any[] = Array.isArray(view?.frontage?.modules) ? view.frontage.modules : [];
    if (this.selectedModuleId !== null && !modules.some((m) => m.id === this.selectedModuleId)) this.selectedModuleId = null;
    const selectedModule = modules.find((m) => m.id === this.selectedModuleId) ?? null;
    const selectedName = selectedModule === null ? null : frontageCatalogEntry(selectedModule.catalogId)?.displayName ?? selectedModule.catalogId;
    let statusLine = "点空地放置 · 拖动已摆装饰 · R 旋转 · Del 删除";
    if (selectedName !== null) statusLine = "已选中：" + selectedName + "（拖动移动）";
    else if (this.notice !== "") statusLine = this.notice;
    addLabel("ExteriorNotice", statusLine, -w / 2 + 14 + (w - 28) / 2, cursorY - 24, w - 28, 20, 12, this.noticeIsError && selectedName === null ? RED : (selectedName !== null ? GOLD : MUTED), Label.HorizontalAlign.CENTER);
    addLabel("ExteriorHint", "红框提示不可放：会挡住门口净空/越界/重叠", -w / 2 + 14 + (w - 28) / 2, cursorY - 44, w - 28, 18, 11, MUTED, Label.HorizontalAlign.CENTER);

    const footerY = -h / 2 + 34;
    addButton("ExteriorConfirm", "确认摆放", -72, footerY, 150, 38, new Color(39, 112, 94, 255), () => this.confirm(), 16);
    addButton("ExteriorCancel", "取消", 84, footerY, 150, 38, BUTTON, () => this.cancel(), 16);
  }

  private emitUiEvent(event: AudioEventName): void {
    try { this.callbacks.onUiEvent?.(event); } catch { /* ignore */ }
  }

  private setNotice(text: string, isError: boolean): void {
    this.notice = text;
    this.noticeIsError = isError;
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
    const modules: any[] = Array.isArray(view?.frontage?.modules) ? view.frontage.modules : [];
    if (this.selectedModuleId !== null) {
      const mod = modules.find((m) => m.id === this.selectedModuleId);
      if (mod === undefined) { this.selectedModuleId = null; this.refresh(); return; }
      const rotation = (((Number(mod.rotation) || 0) + 90) % 360) as 0 | 90 | 180 | 270;
      let result: { ok: boolean; issues?: readonly { message?: string; code?: string }[] } | undefined;
      try { result = this.service.rotateDraftModule?.(this.selectedModuleId, rotation); } catch { result = undefined; }
      if (result?.ok === true) { this.setNotice("", false); this.emitUiEvent("ui.click"); }
      else { this.setNotice(issueText(result), true); this.emitUiEvent("ui.blocked"); }
    } else {
      this.placementRotation = (this.placementRotation + 90) % 360;
      this.setNotice("放置方向：" + this.placementRotation + "°；点前坪放置", false);
      this.emitUiEvent("ui.click");
    }
    this.refresh();
  }

  private removeSelected(): void {
    if (this.selectedModuleId === null) {
      this.setNotice("先点选前坪要移除的装饰", true);
      this.emitUiEvent("ui.blocked");
      this.refresh();
      return;
    }
    let result: { ok: boolean; issues?: readonly { message?: string; code?: string }[] } | undefined;
    try { result = this.service.deleteDraftModule?.(this.selectedModuleId); } catch { result = undefined; }
    if (result?.ok === true) { this.selectedModuleId = null; this.setNotice("已移除", false); this.emitUiEvent("ui.click"); }
    else { this.setNotice(issueText(result), true); this.emitUiEvent("ui.blocked"); }
    this.refresh();
  }

  private undo(): void {
    let result: { ok: boolean; issues?: readonly { message?: string; code?: string }[] } | undefined;
    try { result = this.service.undoDraftOperation?.(); } catch { result = undefined; }
    if (result?.ok === true) { this.setNotice("已撤销上一步", false); this.emitUiEvent("ui.click"); }
    else { this.setNotice(result?.issues?.[0]?.message ?? "没有可撤销的操作", result !== undefined); this.emitUiEvent("ui.blocked"); }
    this.selectedModuleId = null;
    this.refresh();
  }

  private confirm(): void {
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
    if (this.root.isValid) this.root.destroy();
  }

  public destroy(): void {
    this.closed = true;
    this.destroyRoot();
  }

  public isPointInPanel(uiX: number, uiY: number): boolean {
    return pointInTownRect(this.panelRect, uiX, uiY);
  }

  public handleKey(keyCode: number): void {
    if (this.closed) return;
    if (keyCode === 82 || keyCode === 82 + 0) this.rotateSelected(); // R (also handles lowercase keyCode)
    else if (keyCode === 46 || keyCode === 8) this.removeSelected(); // Delete / Backspace
  }

  private worldPoint(uiX: number, uiY: number): { x: number; y: number } | null {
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

  /** Returns true if the pointer started a placement/move interaction in the world frontage. */
  public handlePointerStart(uiX: number, uiY: number): boolean {
    if (this.closed || this.isPointInPanel(uiX, uiY)) return false;
    const wp = this.worldPoint(uiX, uiY);
    if (wp === null) return false;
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
      return true;
    }
    return false;
  }

  private previewAt(worldX: number, worldY: number): { gridX: number; gridY: number } | null {
    const drag = this.drag;
    if (drag === null) return null;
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
    if (wp !== null) this.previewAt(wp.x, wp.y);
  }

  public handlePointerEnd(uiX: number, uiY: number): void {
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
