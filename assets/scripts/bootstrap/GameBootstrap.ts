import {
  Component,
  EventKeyboard,
  Game,
  Input,
  KeyCode,
  Label,
  Node,
  UITransform,
  _decorator,
  director,
  game,
  input,
  view,
} from "cc";
import {
  getInteractionPlaceholderMessage,
  getInteractionPrompt,
  type InteractionTarget,
} from "../application/world/InteractionTarget";
import {
  CompositePlayerInput,
  JoystickInputState,
  KeyboardInputState,
} from "../application/world/PlayerInput";
import type { RegionDefinition } from "../domain/world/RegionDefinition";
import { CocosConfigSource } from "../infrastructure/config/CocosConfigSource";
import { ClockDebugView } from "../presentation/debug/ClockDebugView";
import { CustomerDebugView } from "../presentation/debug/CustomerDebugView";
import { ConfigStatusView } from "../presentation/config/ConfigStatusView";
import { KeyboardInput } from "../presentation/input/KeyboardInput";
import { CameraController } from "../presentation/world/CameraController";
import { PlayerController } from "../presentation/world/PlayerController";
import { SceneTransitionController } from "../presentation/world/SceneTransitionController";
import { WorldView } from "../presentation/world/WorldView";
import { CustomerWorldView } from "../presentation/customer/CustomerWorldView";
import { EmployeeControlView } from "../presentation/employee/EmployeeControlView";
import { ConsultationControlView } from "../presentation/customer/ConsultationControlView";
import { EmployeeWorldView } from "../presentation/employee/EmployeeWorldView";
import { ShopUiController } from "../presentation/shop/ShopUiController";
import { ShopView } from "../presentation/shop/ShopView";
import { formatYuan } from "../presentation/ui/MoneyFormat";
import { SaveMenuView, type SaveMenuButton, type SaveMenuParagraph, type SaveMenuState } from "../presentation/save/SaveMenuView";
import { CocosSaveStorage } from "../infrastructure/storage/CocosSaveStorage";
import { SaveSlotStore, type SaveSlotInspection, type SaveSlotMetadata } from "../infrastructure/storage/SaveSlotStore";
import { GameRuntime } from "./GameRuntime";

const { ccclass } = _decorator;

const SEASON_LABEL: Readonly<Record<string, string>> = { spring: "春季", summer: "夏季", autumn: "秋季", winter: "冬季" };
const AUTO_SAVE_PERIOD_MINUTES = 60;
const AUTO_SAVE_COALESCE_MS = 1800;
const SAVE_ERROR_LABEL: Readonly<Record<string, string>> = {
  SAVE_JSON_INVALID: "存档不是合法 JSON",
  SAVE_VALIDATION_FAILED: "存档校验失败",
  SAVE_CONTENT_VERSION_MISMATCH: "内容版本不兼容",
  SAVE_CONFIG_FINGERPRINT_MISMATCH: "配置指纹不兼容（配置已变化）",
  UNSUPPORTED_SAVE_SCHEMA_VERSION: "存档版本不兼容",
  SAVE_CROSS_DOMAIN_INCONSISTENT: "跨领域状态不一致",
  SAVE_RESTORE_INVARIANT_FAILED: "恢复后状态校验未通过",
  SAVE_STORAGE_READ_FAILED: "本地存储读取失败",
  SAVE_WRITE_FAILED: "本地存储写入失败",
  SAVE_SLOT_EMPTY: "无存档",
  SAVE_SLOT_UNREADABLE: "没有可用存档",
};

function pad2(value: number): string { return value < 10 ? `0${value}` : String(value); }

/**
 * 场景唯一装配点/时钟驱动器。GameSession 由 GameRuntime 跨场景持有；
 * 本组件只负责当前场景的世界视图、输入、HUD、生命周期与单帧推进。
 */
@ccclass("GameBootstrap")
export class GameBootstrap extends Component {
  private static activeInstance: GameBootstrap | null = null;
  /** 场景切换/读取存档换场景时不重复弹开始菜单；成功载入新场景后由新实例消耗并复位。 */
  private static skipStartMenuOnNextScene = false;

  private runtime: GameRuntime | null = null;
  private debugView: ClockDebugView | null = null;
  private customerDebugView: CustomerDebugView | null = null;
  private customerWorldView: CustomerWorldView | null = null;
  private employeeWorldView: EmployeeWorldView | null = null;
  private employeeControlView: EmployeeControlView | null = null;
  private consultationControlView: ConsultationControlView | null = null;
  private keyboardInput: KeyboardInput | null = null;
  private playerInput: CompositePlayerInput | null = null;
  private playerController: PlayerController | null = null;
  private sceneTransitionController: SceneTransitionController | null = null;
  private statusView: ConfigStatusView | null = null;
  private shopUi: ShopUiController | null = null;
  private shopView: ShopView | null = null;
  private backgroundPauseToken: string | null = null;
  private fractionalMilliseconds = 0;
  private lastCheckoutRenderMinute = -1;
  private discardNextFrame = false;
  private loadingConfig = false;
  private destroyed = false;
  private saveSlotStore: SaveSlotStore | null = null;
  private saveMenuView: SaveMenuView | null = null;
  private saveMenuKind: "start" | "in-game" = "start";
  private saveMenuPauseToken: string | null = null;
  private saveMenuConfirmNew = false;
  private saveMenuConfirmSave = false;
  private saveMenuStatus: string | null = null;
  private startMenuError: string | null = null;
  private pendingSceneNotice: string | null = null;
  private lastAutoSaveMinute = -1;
  private autoSaveRequested = false;
  private autoSaveLastWallMs = 0;
  private lastSaveError: string | null = null;
  private sceneTransitionPending = false;

  protected onLoad(): void {
    if (GameBootstrap.activeInstance !== null) {
      // 同一场景重复挂载时不创建第二个驱动器/会话，也不注册监听。
      this.enabled = false;
      return;
    }
    GameBootstrap.activeInstance = this;
    this.destroyed = false;
    void this.loadAndInitialize();
  }

  private async loadAndInitialize(): Promise<void> {
    if (this.loadingConfig || this.runtime !== null || this.destroyed) {
      return;
    }
    this.loadingConfig = true;
    const visibleSize = view.getVisibleSize();
    const viewport =
      visibleSize.width > 0 && visibleSize.height > 0
        ? { width: visibleSize.width, height: visibleSize.height }
        : { width: 1280, height: 720 };
    this.statusView?.destroy();
    this.statusView = new ConfigStatusView(this.node, viewport, "正在加载配置…", false);
    try {
      const runtime = await GameRuntime.getOrLoad(new CocosConfigSource());
      if (this.destroyed || !this.node.isValid) {
        return;
      }
      this.statusView?.destroy();
      this.statusView = null;
      this.saveSlotStore = new SaveSlotStore(new CocosSaveStorage(), runtime.config);
      if (GameBootstrap.skipStartMenuOnNextScene) {
        GameBootstrap.skipStartMenuOnNextScene = false;
        this.initializeScene(runtime);
      } else {
        // 开始菜单：读取槽的校验/备份摘要，玩家自己选择继续还是新游戏；不把未选定状态写入运行时。
        this.saveMenuKind = "start";
        this.saveMenuConfirmNew = false;
        this.startMenuError = null;
        this.showSaveMenuState(this.buildStartMenuState());
      }
    } catch (error: unknown) {
      if (this.destroyed || !this.node.isValid) {
        return;
      }
      const detail = error instanceof Error ? error.message : String(error);
      const shown = detail.length > 900 ? `${detail.slice(0, 900)}…` : detail;
      this.statusView?.setMessage(`配置加载失败\n${shown}`, true);
      this.statusView?.showRetry(() => {
        if (!this.loadingConfig && this.runtime === null) {
          void this.loadAndInitialize();
        }
      });
      console.error("[TASK-004] Config load failed", error);
    } finally {
      this.loadingConfig = false;
    }
  }

  protected update(deltaTime: number): void {
    const runtime = this.runtime;
    if (runtime === null) {
      return;
    }
    const session = runtime.session;
    // FINAL-03：上一帧/操作队列请求的自动保存在此合并、冷却后统一落盘（暂停态也可写，不推进游戏时间）。
    this.flushAutoSave();

    if (this.discardNextFrame) {
      this.discardNextFrame = false;
      this.fractionalMilliseconds = 0;
      this.playerController?.updateMovement(0);
      this.refreshHud();
      return;
    }

    if (session.isPaused()) {
      // 暂停期间不累积帧毫秒、不移动；清掉仍按住的键/摇杆，恢复后需重新输入。
      this.fractionalMilliseconds = 0;
      this.clearInput();
      this.playerInput?.consumeInteract();
      this.playerController?.updateMovement(0);
      this.refreshHud();
      return;
    }

    if (!Number.isFinite(deltaTime) || deltaTime < 0) {
      return;
    }

    const pendingMilliseconds = this.fractionalMilliseconds + deltaTime * 1000;
    const wholeMilliseconds = Math.floor(pendingMilliseconds);
    this.fractionalMilliseconds = pendingMilliseconds - wholeMilliseconds;
    if (wholeMilliseconds > 0) {
      session.advanceRealTime(wholeMilliseconds);
      const gameTime = session.getTime();
      const absMinute = gameTime.dayIndex * 1440 + gameTime.minuteOfDay;
      runtime.customerSimulation.advanceTo(absMinute);
      runtime.consultationService.advanceTo(absMinute);
      runtime.employeeAutomation.advanceTo(absMinute);
      runtime.checkoutService.advanceTo(absMinute);
      runtime.operatingFinance.advanceTo(absMinute);
      if (this.shopUi?.isOfficialCheckout() === true && absMinute !== this.lastCheckoutRenderMinute) {
        this.lastCheckoutRenderMinute = absMinute;
        this.shopView?.render();
      }
      this.autoSaveIfSafe(false);
    }
    this.customerWorldView?.sync();
    const employeeRuntime = GameRuntime.peek();
    if (this.employeeWorldView !== null && employeeRuntime !== null) this.employeeWorldView.sync(employeeRuntime.employeeAutomation.getPresentationState());

    const moveResult = this.playerController?.updateMovement(deltaTime);
    if (moveResult !== undefined && moveResult.movedDistance > 0) {
      this.debugView?.showMessage(null);
    }
    if (this.playerController?.consumeInteract() === true) {
      this.handleInteract();
    }
    this.refreshHud();
  }

  protected onDestroy(): void {
    if (GameBootstrap.activeInstance !== this) {
      return;
    }
    game.off(Game.EVENT_HIDE, this.handleAppHide, this);
    game.off(Game.EVENT_SHOW, this.handleAppShow, this);
    input.off(Input.EventType.KEY_DOWN, this.handleKeyDown, this);
    if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
      window.removeEventListener("blur", this.handleWindowBlur);
      window.removeEventListener("beforeunload", this.handleBeforeUnload);
    }
    this.saveMenuView?.hide();
    this.saveMenuView = null;
    if (this.saveMenuPauseToken !== null && this.runtime !== null) {
      this.runtime.session.releasePause(this.saveMenuPauseToken);
      this.saveMenuPauseToken = null;
    }
    this.keyboardInput?.detach();
    this.destroyed = true;
    this.statusView?.destroy();
    this.statusView = null;
    this.shopUi?.closeModal();
    this.shopView?.destroy();
    this.shopView = null;
    this.shopUi = null;
    if (this.backgroundPauseToken !== null && this.runtime !== null) {
      this.runtime.session.releasePause(this.backgroundPauseToken);
      this.backgroundPauseToken = null;
    }
    this.clearInput();
    GameBootstrap.activeInstance = null;
    this.runtime = null;
    this.customerDebugView?.destroy();
    this.customerDebugView = null;
    this.customerWorldView?.destroy();
    this.customerWorldView = null;
    this.employeeWorldView?.destroy();
    this.employeeWorldView = null;
    this.employeeControlView?.destroy();
    this.employeeControlView = null;
    this.consultationControlView?.destroy();
    this.consultationControlView = null;
    this.debugView = null;
    this.keyboardInput = null;
    this.playerInput = null;
    this.playerController = null;
    this.sceneTransitionController = null;
  }

  private initializeScene(runtime: GameRuntime): void {
    const sceneName = director.getScene()?.name ?? "";
    const currentRegion = runtime.navigation.getCurrentRegion();
    // 编辑器预览的初始 Scene.name 可能为空；此时以运行时唯一持有的导航区域为准。
    // 正常构建/按名加载时用真实场景名核对，场景与逻辑区域不一致时拒绝启动，避免错配世界。
    const mappedRegion =
      sceneName === "" ? currentRegion : runtime.config.getRegionRegistry().findBySceneName(sceneName);
    if (mappedRegion === undefined) {
      throw new Error(`Unregistered scene: ${JSON.stringify(sceneName)}`);
    }
    if (mappedRegion.id !== currentRegion.id) {
      throw new Error(`Scene ${sceneName} does not match logical region ${currentRegion.id}.`);
    }
    const region: RegionDefinition = mappedRegion;
    this.runtime = runtime;
    const visibleSize = view.getVisibleSize();
    const viewport =
      visibleSize.width > 0 && visibleSize.height > 0
        ? { width: visibleSize.width, height: visibleSize.height }
        : { width: 1280, height: 720 };
    const canvasTransform = this.node.getComponent(UITransform);
    if (canvasTransform !== null) {
      // FIXED_WIDTH 策略下，长屏横屏手机的可见高度小于 720；Canvas 使用真实可见尺寸。
      canvasTransform.setContentSize(viewport.width, viewport.height);
    }
    this.layoutTitle(viewport.height);

    const worldView = new WorldView(
      this.node,
      region,
      runtime.navigation.getLocationSnapshot(),
    );
    worldView.root.setSiblingIndex(0);
    this.customerWorldView?.destroy();
    this.customerWorldView = null;
    this.employeeWorldView?.destroy();
    this.employeeWorldView = null;
    if (region.id === runtime.customerSimulation.getRegistry().config.route.regionId) {
      this.employeeWorldView = new EmployeeWorldView(worldView.root);
      this.employeeWorldView.sync(runtime.employeeAutomation.getPresentationState());
      this.customerWorldView = new CustomerWorldView(worldView.root, runtime.customerSimulation);
      this.customerWorldView.sync();
    }
    const cameraController = new CameraController(worldView.root, viewport);

    const hudNode = new Node("DebugHud");
    hudNode.layer = this.node.layer;
    hudNode.parent = this.node;
    hudNode.addComponent(UITransform);
    const debugView = hudNode.addComponent(ClockDebugView);
    this.debugView = debugView;
    this.customerDebugView?.destroy();
    this.customerDebugView = null;
    // 标题属于 HUD 的最上层，避免被 ClockDebugView 的底板盖暗；世界仍位于两者之下。
    const titleNode = this.node.getChildByName("TitleLabel");
    if (titleNode !== null) {
      titleNode.setSiblingIndex(this.node.children.length - 1);
    }

    const keyboardState = new KeyboardInputState();
    const joystickState = new JoystickInputState();
    const playerInput = new CompositePlayerInput(keyboardState, joystickState);
    this.playerInput = playerInput;
    const keyboardInput = new KeyboardInput(keyboardState);
    this.keyboardInput = keyboardInput;
    keyboardInput.attach();

    debugView.bind(runtime.session, () => {
      this.toggleManualPause();
    }, viewport);
    debugView.bindEconomy(runtime.economy);
    this.customerDebugView = new CustomerDebugView(this.node, viewport.width, viewport.height, false);
    debugView.bindCustomerDebug(() => { this.customerDebugView?.toggle(); this.customerDebugView?.refresh(this.runtime?.customerSimulation ?? (null as never)); });
    this.employeeControlView?.destroy();
    this.employeeControlView = new EmployeeControlView(this.node, viewport.width, viewport.height, () => {
      const automation = this.runtime?.employeeAutomation;
      if (automation === null || automation === undefined) return "idle";
      automation.assignTask(EmployeeControlView.nextTask(automation.getTask()));
      return automation.getTask();
    });
    this.consultationControlView?.destroy();
    this.consultationControlView = new ConsultationControlView(this.node, viewport.width, viewport.height, () => {
      const rt = this.runtime;
      if (rt === null) return null;
      const shopRegionId = rt.config.getCustomerRoute(rt.economy.shopId).regionId;
      if (rt.navigation.getCurrentRegion().id !== shopRegionId) return null;
      const time = rt.session.getTime();
      return rt.consultationService.answerOldest("player", time.dayIndex * 1440 + time.minuteOfDay)?.answerText ?? null;
    }, () => {
      const rt = this.runtime;
      if (rt === null) return [];
      const shopRegionId = rt.config.getCustomerRoute(rt.economy.shopId).regionId;
      return rt.navigation.getCurrentRegion().id === shopRegionId ? rt.consultationService.getPending() : [];
    });
    debugView.bindWorld(region.displayName, joystickState);
    this.shopUi = new ShopUiController(runtime.session, runtime.economy, runtime.config, runtime.checkoutService, runtime.operatingFinance);
    const restoredUiSequences = runtime.getRestoredUiSequences();
    if (restoredUiSequences !== null) this.shopUi.restoreUiSequences(restoredUiSequences);
    this.shopView = new ShopView(this.node, viewport, this.shopUi, () => {
      this.fractionalMilliseconds = 0;
      this.clearInput();
      this.debugView?.refresh();
      // FINAL-03：重大经营操作（采购/上架/改价/升级等）成功后请求自动保存；短时间请求合并。
      this.autoSaveIfSafe(true);
    });
    debugView.setContentInfo(runtime.config.getContentVersion(), runtime.config.getItemCount());
    debugView.bindSaveMenu(() => { this.openInGameSaveMenu(); });

    const playerController = new PlayerController(
      runtime.navigation,
      playerInput,
      worldView,
      cameraController,
    );
    this.playerController = playerController;
    playerController.snapToCurrentLocation();

    this.sceneTransitionController = new SceneTransitionController(
      runtime.navigation,
      () => {
        this.clearInput();
        this.sceneTransitionPending = true;
        GameBootstrap.skipStartMenuOnNextScene = true;
      },
      (error) => {
        this.sceneTransitionPending = false;
        GameBootstrap.skipStartMenuOnNextScene = false;
        this.debugView?.showMessage(`场景切换失败：${error.message}`);
      },
    );

    game.on(Game.EVENT_HIDE, this.handleAppHide, this);
    game.on(Game.EVENT_SHOW, this.handleAppShow, this);
    input.on(Input.EventType.KEY_DOWN, this.handleKeyDown, this);
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener("blur", this.handleWindowBlur);
      window.addEventListener("beforeunload", this.handleBeforeUnload);
    }
    if (this.pendingSceneNotice !== null) {
      debugView.showMessage(this.pendingSceneNotice);
      this.pendingSceneNotice = null;
    }
    this.refreshHud();
    // FINAL-03/04：初始化/场景切换完成后（或新游戏/继续完成后）保存一次，并作为 60 分钟周期起点。
    this.autoSaveIfSafe(true);
  }

  private layoutTitle(visibleHeight: number): void {
    const titleNode = this.node.getChildByName("TitleLabel");
    if (titleNode !== null) {
      // 正式紧凑 HUD 已在左上状态栏呈现经营信息；场景旧品牌标题隐藏以免与状态/暂停区重叠。
      titleNode.active = false;
    }
  }

  private refreshHud(): void {
    const runtime = this.runtime;
    const debugView = this.debugView;
    if (runtime === null || debugView === null) {
      return;
    }
    if (runtime.session.isPaused()) {
      debugView.setInteractionPrompt(null);
    } else {
      const candidate = runtime.navigation.getNearbyInteraction();
      debugView.setInteractionPrompt(
        candidate === null ? null : getInteractionPrompt(candidate.target),
      );
    }
    debugView.setGuidance(this.shopUi?.getGuidance() ?? "");
    this.customerDebugView?.refresh(runtime.customerSimulation);
    this.employeeControlView?.refresh(runtime.employeeAutomation.getPresentationState());
    const shopRegionId = runtime.config.getCustomerRoute(runtime.economy.shopId).regionId;
    const inConsultShop = runtime.navigation.getCurrentRegion().id === shopRegionId;
    this.consultationControlView?.refresh(inConsultShop ? runtime.consultationService.getPendingCount() : 0);
    debugView.refresh();
  }

  private handleInteract(): void {
    const runtime = this.runtime;
    if (runtime === null || runtime.session.isPaused()) {
      return;
    }
    const candidate = runtime.navigation.getNearbyInteraction();
    if (candidate === null) {
      this.debugView?.showMessage("附近没有可交互目标。");
      return;
    }
    const target = candidate.target;
    if (target.type === "scene_exit") {
      this.debugView?.showMessage(`正在前往${target.displayName}…`);
      this.autoSaveIfSafe(true);
      const transition = this.sceneTransitionController?.transitionToExit(target.id);
      if (transition !== undefined) {
        this.fractionalMilliseconds = 0;
        this.clearInput();
        void transition.then((ok) => {
          if (!ok) { this.sceneTransitionPending = false; GameBootstrap.skipStartMenuOnNextScene = false; }
        });
      }
    } else {
      this.openShopInteraction(target);
    }
  }

  private openShopInteraction(target: InteractionTarget): void {
    const ui = this.shopUi;
    if (ui === null) return;
    let opened = false;
    if (target.type === "supplier") opened = ui.openPurchase(target.id);
    else if (target.type === "storage") opened = ui.openInventory();
    else if (target.type === "shelf") opened = ui.openShelf(target.id);
    else if (target.type === "checkout") opened = ui.openCheckout();
    if (!opened) {
      this.debugView?.showMessage(ui.getFeedback()?.message ?? getInteractionPlaceholderMessage(target));
      return;
    }
    this.fractionalMilliseconds = 0;
    this.clearInput();
    this.shopView?.render();
    this.refreshHud();
  }

  private closeShopModal(): void {
    const ui = this.shopUi;
    if (ui === null || !ui.isOpen()) return;
    ui.closeModal();
    this.fractionalMilliseconds = 0;
    this.clearInput();
    this.shopView?.render();
    this.refreshHud();
    this.autoSaveIfSafe(true);
  }

  private handleKeyDown(event: EventKeyboard): void {
    if (this.saveMenuView?.isOpen() === true) {
      if (event.keyCode === KeyCode.ESCAPE) this.closeSaveMenu();
      return;
    }
    if (this.shopUi?.isOpen() === true) {
      if (event.keyCode === KeyCode.ESCAPE) {
        this.closeShopModal();
      }
      return;
    }
    if (event.keyCode === KeyCode.SPACE) {
      this.toggleManualPause();
    }
  }

  // ---------------------------------------------------------------------------
  // TASK-012A：开始菜单、游戏内存档菜单、安全自动保存
  // ---------------------------------------------------------------------------

  private getViewportSize(): { width: number; height: number } {
    const size = view.getVisibleSize();
    return size.width > 0 && size.height > 0 ? { width: size.width, height: size.height } : { width: 1280, height: 720 };
  }

  private showSaveMenuState(state: SaveMenuState): void {
    if (this.saveMenuView === null) this.saveMenuView = new SaveMenuView(this.node, this.getViewportSize());
    this.saveMenuView.show(state, (action) => this.handleSaveMenuAction(action), () => this.closeSaveMenu());
  }

  private hideSaveMenuModal(): void {
    this.saveMenuView?.hide();
    this.saveMenuView = null;
  }

  private describeSaveError(code: string | null): string {
    if (code === null) return "未知错误";
    const label = SAVE_ERROR_LABEL[code] ?? "存档校验失败";
    return label === code ? code : `${label}（${code}）`;
  }

  private formatSavedAt(savedAt: string): string {
    const date = new Date(savedAt);
    if (Number.isNaN(date.getTime())) return savedAt;
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }

  private formatSaveMetadata(meta: SaveSlotMetadata): string {
    const runtime = GameRuntime.peek();
    const config = runtime?.config;
    let dateText = `游戏第 ${meta.gameDayIndex + 1} 日 ${pad2(Math.floor(meta.gameMinuteOfDay / 60))}:${pad2(meta.gameMinuteOfDay % 60)}`;
    let levelText = `等级 ${meta.shopLevel}`;
    if (config !== undefined && config !== null) {
      const calendar = config.getBalance().calendar;
      const seasonIndex = Math.floor(meta.gameDayIndex / calendar.daysPerSeason) % calendar.seasonOrder.length;
      const seasonId = calendar.seasonOrder[seasonIndex] ?? "spring";
      const dayOfSeason = (meta.gameDayIndex % calendar.daysPerSeason) + 1;
      dateText = `${SEASON_LABEL[seasonId] ?? seasonId} ${dayOfSeason}日 ${pad2(Math.floor(meta.gameMinuteOfDay / 60))}:${pad2(meta.gameMinuteOfDay % 60)}`;
      levelText = config.getShopLevel(meta.shopLevel).name;
    }
    return `${dateText} · ${levelText}`;
  }

  private currentSceneRegionId(): string | null {
    const config = GameRuntime.peek()?.config;
    const sceneName = director.getScene()?.name ?? "";
    if (config === undefined || config === null || sceneName === "") return null;
    return config.getRegionRegistry().findBySceneName(sceneName)?.id ?? null;
  }

  private buildStartMenuState(): SaveMenuState {
    const store = this.saveSlotStore;
    if (store === null) {
      return {
        title: "小城有间店",
        paragraphs: [{ text: "存档服务尚未就绪，请稍后重试。", tone: "warn" }],
        buttons: [],
        showClose: false,
      };
    }
    const inspection: SaveSlotInspection = store.inspect();
    const paragraphs: SaveMenuParagraph[] = [];
    const buttons: SaveMenuButton[] = [];
    if (this.startMenuError !== null) {
      paragraphs.push({ text: this.startMenuError, size: 18, tone: "warn" });
    }
    if (inspection.main.present && !inspection.main.valid) {
      paragraphs.push({ text: `主存档损坏：${this.describeSaveError(inspection.main.errorCode)}`, size: 18, tone: "warn" });
    }
    if (inspection.backup.present && !inspection.backup.valid) {
      paragraphs.push({ text: `上一份备份也损坏：${this.describeSaveError(inspection.backup.errorCode)}`, size: 18, tone: "warn" });
    }
    const meta = inspection.activeMetadata;
    if (meta !== null) {
      paragraphs.push({ text: "可继续上次经营", size: 28, tone: "good" });
      paragraphs.push({ text: this.formatSaveMetadata(meta), size: 24 });
      paragraphs.push({ text: `现实保存时间：${this.formatSavedAt(meta.savedAt)}`, size: 18, tone: "muted" });
      if (inspection.loadableSource === "backup") {
        paragraphs.push({ text: "主存档不可用，继续将读取上一份有效备份。", size: 18, tone: "warn" });
      }
      if (this.saveMenuConfirmNew) {
        paragraphs.push({
          text: "确认开始新游戏？已有存档不会立即删除；首次保存（含自动保存）会覆盖旧主存档，并保留当前这份有效存档为上一份备份。",
          size: 19, tone: "warn",
        });
        buttons.push({ id: "confirm-new", label: "确认开始新游戏", primary: true }, { id: "cancel-new", label: "取消" });
      } else {
        buttons.push(
          { id: "continue", label: inspection.loadableSource === "backup" ? "读取备份继续" : "继续游戏", primary: true },
          { id: "new", label: "开始新游戏" },
        );
      }
    } else {
      paragraphs.push({ text: "从一家小杂货店开始，把日子慢慢经营起来。", size: 22, tone: "muted" });
      if (inspection.main.present || inspection.backup.present) {
        paragraphs.push({ text: "目前没有可继续的有效存档。开始新游戏后首次保存会写入新的主存档，不会被旧损坏数据阻塞。", size: 19, tone: "warn" });
      } else {
        paragraphs.push({
          text: "尚无存档。开始新游戏后可在游戏内“存档”处手动保存；安全时机也会自动保存。\n覆盖旧存档前会明确确认，并保留上一份有效备份。",
          size: 20, tone: "muted",
        });
      }
      buttons.push({ id: "new", label: "开始新游戏", primary: true });
    }
    return {
      title: meta !== null ? "小城有间店 · 继续经营" : "小城有间店 · V0.2 Alpha",
      paragraphs, buttons, showClose: false,
    };
  }

  private buildInGameSaveState(): SaveMenuState {
    const runtime = this.runtime;
    const store = this.saveSlotStore;
    if (runtime === null || store === null) {
      return { title: "存档与菜单", paragraphs: [{ text: "尚未进入游戏。", tone: "warn" }], buttons: [{ id: "close", label: "返回游戏" }], showClose: true };
    }
    const date = runtime.session.getDate();
    const levelName = runtime.config.getShopLevel(runtime.economy.getShopLevel()).name;
    const totalStock = runtime.economy.getWarehouseTotalQuantity() + runtime.economy.getTotalShelfQuantity();
    const paragraphs: SaveMenuParagraph[] = [
      { text: `当前：${SEASON_LABEL[date.seasonId] ?? date.seasonId} ${date.dayOfSeason}日 ${pad2(date.hour)}:${pad2(date.minute)} · ${levelName}`, size: 24 },
      { text: `资金 ${formatYuan(runtime.economy.getWalletBalanceCents())} · 货架+仓库 ${totalStock} 件`, size: 18, tone: "muted" },
    ];
    const inspection = store.inspect();
    if (inspection.activeMetadata !== null) {
      paragraphs.push({ text: `最近存档：${this.formatSaveMetadata(inspection.activeMetadata)} · 保存于 ${this.formatSavedAt(inspection.activeMetadata.savedAt)}`, size: 18 });
      if (inspection.loadableSource === "backup" || (inspection.main.present && !inspection.main.valid)) {
        paragraphs.push({ text: "主存档当前损坏；上一份有效备份仍然可用。", size: 18, tone: "warn" });
      }
      if (inspection.backup.present && !inspection.backup.valid) {
        paragraphs.push({ text: "上一份备份损坏，下一次保存将只写入新的主存档。", size: 16, tone: "warn" });
      }
    } else {
      paragraphs.push({ text: "当前还没有有效存档；点“立即保存”建立第一个存档。", size: 18, tone: "muted" });
    }
    if (this.saveMenuStatus !== null) {
      paragraphs.push({ text: this.saveMenuStatus, size: 19, tone: this.saveMenuStatus.startsWith("保存失败") ? "warn" : "good" });
    }
    const blockReason = this.manualSaveBlockReason();
    if (blockReason !== null) paragraphs.push({ text: blockReason, size: 19, tone: "warn" });
    const buttons: SaveMenuButton[] = [];
    if (blockReason === null) {
      if (this.saveMenuConfirmSave) {
        buttons.push({ id: "confirm-save", label: "确认覆盖旧存档（保留备份）", primary: true });
      } else {
        buttons.push({ id: "save", label: "立即保存", primary: true });
      }
    }
    buttons.push({ id: "close", label: "返回游戏" });
    return {
      title: this.saveMenuConfirmSave ? "确认覆盖存档" : "存档与菜单",
      paragraphs, buttons, showClose: true,
    };
  }

  private manualSaveBlockReason(): string | null {
    const runtime = this.runtime;
    if (runtime === null) return "尚未进入游戏。";
    if (this.sceneTransitionPending) return "正在切换场景，请稍候再保存。";
    if (runtime.checkoutService.getOperatorId() === "player") {
      return "你正在收银台亲自收银。请先完成当前服务并离开收银岗位，再手动保存。";
    }
    if (this.shopUi?.getPendingOrderId() !== null && this.shopUi?.getPendingOrderId() !== undefined) {
      return "还有未结束的试营业/收银订单。请先完成或取消订单并关闭弹窗，再保存。";
    }
    return null;
  }

  private openInGameSaveMenu(): void {
    const runtime = this.runtime;
    if (runtime === null || this.saveSlotStore === null || this.saveMenuView?.isOpen() === true) return;
    if (this.shopUi?.isOpen() === true) {
      this.debugView?.showMessage("请先关闭当前经营弹窗，再打开存档菜单。");
      return;
    }
    this.saveMenuKind = "in-game";
    this.saveMenuConfirmSave = false;
    this.saveMenuStatus = null;
    this.fractionalMilliseconds = 0;
    this.clearInput();
    if (this.saveMenuPauseToken === null) this.saveMenuPauseToken = runtime.session.acquirePause("save-menu");
    this.showSaveMenuState(this.buildInGameSaveState());
    this.debugView?.refresh();
  }

  private handleSaveMenuAction(action: string): void {
    if (action === "continue" && this.saveMenuKind === "start") {
      this.continueSavedGame();
    } else if (action === "new" && this.saveMenuKind === "start") {
      this.requestNewGame();
    } else if (action === "confirm-new") {
      this.startNewGame();
    } else if (action === "cancel-new") {
      this.saveMenuConfirmNew = false;
      this.startMenuError = null;
      this.showSaveMenuState(this.buildStartMenuState());
    } else if (action === "save" && this.saveMenuKind === "in-game") {
      this.requestManualSave();
    } else if (action === "confirm-save" && this.saveMenuKind === "in-game") {
      this.commitManualSave();
    } else if (action === "close") {
      this.closeSaveMenu();
    }
  }

  private requestNewGame(): void {
    const inspection = this.saveSlotStore?.inspect();
    if (inspection?.activeMetadata != null && !this.saveMenuConfirmNew) {
      this.saveMenuConfirmNew = true;
      this.startMenuError = null;
      this.showSaveMenuState(this.buildStartMenuState());
      return;
    }
    this.startNewGame();
  }

  private startNewGame(): void {
    const base = GameRuntime.peek();
    if (base === null) return;
    this.saveMenuConfirmNew = false;
    this.startMenuError = null;
    try {
      const fresh = GameRuntime.createNewFromConfig(base.config);
      this.hideSaveMenuModal();
      this.saveMenuKind = "in-game";
      this.lastAutoSaveMinute = -1;
      const targetRegion = fresh.navigation.getCurrentRegion();
      const currentRegionId = this.currentSceneRegionId();
      if (currentRegionId !== null && currentRegionId !== targetRegion.id) {
        // 构建的初始场景可能不是杂货店（例如上次打开的是市场）；先切换到目标区域的场景。
        GameBootstrap.skipStartMenuOnNextScene = true;
        const started = director.loadScene(targetRegion.sceneName, (error) => {
          if (error !== null && error !== undefined) {
            GameBootstrap.skipStartMenuOnNextScene = false;
            this.startMenuError = `开始新游戏后切换场景失败：${error.message}`;
            this.saveMenuKind = "start";
            this.showSaveMenuState(this.buildStartMenuState());
          }
        });
        if (!started) {
          GameBootstrap.skipStartMenuOnNextScene = false;
          this.startMenuError = "开始新游戏后切换场景失败，请重试。";
          this.saveMenuKind = "start";
          this.showSaveMenuState(this.buildStartMenuState());
        }
        return;
      }
      // 新游戏的第一份存档由 initializeScene 末尾的安全自动保存落盘；已有存档前已明确确认覆盖并保留备份。
      this.initializeScene(fresh);
    } catch (error: unknown) {
      this.startMenuError = `开始新游戏失败：${error instanceof Error ? error.message : String(error)}`;
      this.saveMenuKind = "start";
      this.showSaveMenuState(this.buildStartMenuState());
    }
  }

  private continueSavedGame(): void {
    const base = GameRuntime.peek();
    const store = this.saveSlotStore;
    if (base === null || store === null) return;
    const loaded = store.tryLoad();
    if (!loaded.ok) {
      this.startMenuError = `无法读取存档：${this.describeSaveError(loaded.code)}`;
      this.showSaveMenuState(this.buildStartMenuState());
      return;
    }
    try {
      const previousRegionId = this.currentSceneRegionId() ?? base.navigation.getCurrentRegion().id;
      const restored = GameRuntime.restoreFromSave(loaded.snapshot, base.config);
      this.startMenuError = null;
      this.saveMenuConfirmNew = false;
      this.hideSaveMenuModal();
      this.pendingSceneNotice = loaded.warning !== null
        ? "主存档损坏，已读取上一份有效备份并恢复。"
        : null;
      const targetRegion = restored.navigation.getCurrentRegion();
      if (targetRegion.id === previousRegionId) {
        this.initializeScene(restored);
        return;
      }
      GameBootstrap.skipStartMenuOnNextScene = true;
      const started = director.loadScene(targetRegion.sceneName, (error) => {
        if (error !== null && error !== undefined) {
          GameBootstrap.skipStartMenuOnNextScene = false;
          this.startMenuError = `读取存档后切换场景失败：${error.message}`;
          this.saveMenuKind = "start";
          this.showSaveMenuState(this.buildStartMenuState());
        }
      });
      if (!started) {
        GameBootstrap.skipStartMenuOnNextScene = false;
        this.startMenuError = "读取存档后切换场景失败，请重试。";
        this.saveMenuKind = "start";
        this.showSaveMenuState(this.buildStartMenuState());
      }
    } catch (error: unknown) {
      this.startMenuError = `无法读取存档：${error instanceof Error ? error.message : String(error)}`;
      this.saveMenuKind = "start";
      this.showSaveMenuState(this.buildStartMenuState());
    }
  }

  private requestManualSave(): void {
    if (this.runtime === null || this.saveMenuKind !== "in-game") return;
    const blockReason = this.manualSaveBlockReason();
    if (blockReason !== null) {
      this.saveMenuConfirmSave = false;
      this.saveMenuStatus = `保存失败：${blockReason}`;
      this.showSaveMenuState(this.buildInGameSaveState());
      return;
    }
    if (this.saveSlotStore?.inspect().activeMetadata != null) {
      this.saveMenuConfirmSave = true;
      this.saveMenuStatus = "即将覆盖主存档；当前有效存档会先保留为上一份备份。请再次确认。";
      this.showSaveMenuState(this.buildInGameSaveState());
      return;
    }
    this.commitManualSave();
  }

  private commitManualSave(): void {
    if (this.runtime === null || this.saveMenuKind !== "in-game") return;
    const blockReason = this.manualSaveBlockReason();
    this.saveMenuConfirmSave = false;
    if (blockReason !== null) {
      this.saveMenuStatus = `保存失败：${blockReason}`;
      this.showSaveMenuState(this.buildInGameSaveState());
      return;
    }
    if (this.saveNow()) {
      const savedAt = this.saveSlotStore?.inspect().activeMetadata?.savedAt ?? new Date().toISOString();
      this.saveMenuStatus = `已保存：${this.formatSavedAt(savedAt)}。刷新或重新打开游戏后可在开始菜单继续。`;
    } else {
      this.saveMenuStatus = `保存失败：${this.lastSaveError ?? "未知错误"}`;
    }
    this.showSaveMenuState(this.buildInGameSaveState());
  }

  private closeSaveMenu(): void {
    const runtime = this.runtime;
    if (this.saveMenuPauseToken !== null && runtime !== null) {
      runtime.session.releasePause(this.saveMenuPauseToken);
      this.saveMenuPauseToken = null;
    }
    this.hideSaveMenuModal();
    this.saveMenuConfirmSave = false;
    this.saveMenuStatus = null;
    this.startMenuError = null;
    this.saveMenuConfirmNew = false;
    this.saveMenuKind = "start";
    this.fractionalMilliseconds = 0;
    this.clearInput();
    this.debugView?.refresh();
  }

  /**
   * FINAL-03 自动保存策略（轻量）：
   * - 定期：每 60 游戏分钟（旧 5 分钟）一次；
   * - 操作：采购/上架/改价/收银完成/升级成功后请求保存（ShopView onChanged → force）；
   * - 场景切换完成后、进入后台/卸载前、离开收银岗位关弹窗后请求保存；
   * - 请求合并：设置 pending 标志，flushAutoSave 在 update 每帧检查，冷却 1.8s 后只写一次。
   * 只写统一分钟已推进且非存档菜单/非场景切换/非玩家在途收银/非试营业挂起订单的完整状态；
   * 允许员工在途收银与玩家在台空闲（升级成功）以及暂停/经营弹窗内已提交的安全状态。
   */
  private autoSaveIfSafe(force: boolean): void {
    const runtime = this.runtime;
    if (runtime === null || this.saveSlotStore === null) return;
    if (this.saveMenuView?.isOpen() === true || this.sceneTransitionPending) return;
    if (!force) {
      const time = runtime.session.getTime();
      const absMinute = time.dayIndex * 1440 + time.minuteOfDay;
      if (this.lastAutoSaveMinute >= 0 && absMinute - this.lastAutoSaveMinute < AUTO_SAVE_PERIOD_MINUTES) return;
      if (runtime.session.isPaused() || this.shopUi?.isOpen() === true) return;
      if (this.manualSaveBlockReason() !== null) return;
    }
    // 强制/操作触发可发生在经营弹窗内/暂停中（例如店铺升级成功后）；
    // 允许“员工在途收银”和玩家在台空闲（只点升级/查看账单、active=null）的状态自动保存。
    // 只拒绝玩家正在进行的服务、试营业挂起订单与场景切换；手动保存仍按原策略在台即阻止。
    if (runtime.checkoutService.getActive() !== null && runtime.checkoutService.getOperatorId() === "player") return;
    if (this.shopUi?.getPendingOrderId() != null) return;
    this.autoSaveRequested = true;
    this.flushAutoSave();
  }

  /** 合并短时间内的多个保存请求；需由 update（含暂停分支）或 request 之后调用。 */
  private flushAutoSave(): void {
    if (!this.autoSaveRequested) return;
    const runtime = this.runtime;
    if (runtime === null || this.saveSlotStore === null) return;
    if (this.saveMenuView?.isOpen() === true || this.sceneTransitionPending) return;
    if (runtime.checkoutService.getActive() !== null && runtime.checkoutService.getOperatorId() === "player") return;
    if (this.shopUi?.getPendingOrderId() != null) return;
    const now = Date.now();
    if (now - this.autoSaveLastWallMs < AUTO_SAVE_COALESCE_MS) return;
    this.autoSaveRequested = false;
    // 失败时只报一次并放弃本轮排队，避免每帧重试刷错误；下一安全触发会再次尝试。
    this.saveNow();
  }

  private saveNow(): boolean {
    const runtime = this.runtime;
    const store = this.saveSlotStore;
    if (runtime === null || store === null) {
      this.lastSaveError = "尚未进入游戏";
      return false;
    }
    try {
      this.lastSaveError = null;
      const uiSequences = this.shopUi?.getUiSequences() ?? {
        purchaseRequestSequence: 0, autoRestockSequence: 0, transferSequence: 0, trialOrderSequence: 0,
      };
      const snapshot = runtime.exportSaveSnapshot({
        savedAt: new Date().toISOString(),
        uiSequences,
      });
      store.save(snapshot);
      const time = runtime.session.getTime();
      this.lastAutoSaveMinute = time.dayIndex * 1440 + time.minuteOfDay;
      this.autoSaveLastWallMs = Date.now();
      this.autoSaveRequested = false;
      return true;
    } catch (error: unknown) {
      this.lastSaveError = error instanceof Error ? error.message : String(error);
      this.debugView?.showMessage(`保存失败：${this.lastSaveError}`);
      console.error("[TASK-012A] Save failed", error);
      return false;
    }
  }

  private toggleManualPause(): void {
    const runtime = this.runtime;
    if (runtime === null) {
      return;
    }
    runtime.toggleManualPause();
    this.fractionalMilliseconds = 0;
    this.clearInput();
    this.debugView?.refresh();
  }

  private handleWindowBlur = (): void => {
    this.clearInput();
  };

  private handleBeforeUnload = (): void => {
    this.autoSaveIfSafe(true);
  };

  private handleAppHide(): void {
    const runtime = this.runtime;
    if (runtime === null) {
      return;
    }
    this.autoSaveIfSafe(true);
    if (this.backgroundPauseToken === null) {
      this.backgroundPauseToken = runtime.session.acquirePause("app-background");
    }
    this.fractionalMilliseconds = 0;
    this.discardNextFrame = true;
    this.clearInput();
    this.debugView?.refresh();
  }

  private handleAppShow(): void {
    const runtime = this.runtime;
    if (runtime === null) {
      return;
    }
    if (this.backgroundPauseToken !== null) {
      runtime.session.releasePause(this.backgroundPauseToken);
      this.backgroundPauseToken = null;
    }
    this.fractionalMilliseconds = 0;
    this.discardNextFrame = true;
    this.clearInput();
    this.debugView?.refresh();
  }

  private clearInput(): void {
    this.playerInput?.clear();
    this.debugView?.clearTouchControls();
  }
}
