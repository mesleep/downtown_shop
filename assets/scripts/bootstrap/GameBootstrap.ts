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
import { GameRuntime } from "./GameRuntime";

const { ccclass } = _decorator;

/**
 * 场景唯一装配点/时钟驱动器。GameSession 由 GameRuntime 跨场景持有；
 * 本组件只负责当前场景的世界视图、输入、HUD、生命周期与单帧推进。
 */
@ccclass("GameBootstrap")
export class GameBootstrap extends Component {
  private static activeInstance: GameBootstrap | null = null;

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
      this.initializeScene(runtime);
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
    this.customerDebugView = new CustomerDebugView(this.node, viewport.width, viewport.height);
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
      const time = rt.session.getTime();
      return rt.consultationService.answerOldest("player", time.dayIndex * 1440 + time.minuteOfDay)?.answerText ?? null;
    }, () => this.runtime?.consultationService.getPending() ?? []);
    debugView.bindWorld(region.displayName, joystickState);
    this.shopUi = new ShopUiController(runtime.session, runtime.economy, runtime.config, runtime.checkoutService, runtime.operatingFinance);
    this.shopView = new ShopView(this.node, viewport, this.shopUi, () => {
      this.fractionalMilliseconds = 0;
      this.clearInput();
      this.debugView?.refresh();
    });
    debugView.setContentInfo(runtime.config.getContentVersion(), runtime.config.getItemCount());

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
      },
      (error) => {
        this.debugView?.showMessage(`场景切换失败：${error.message}`);
      },
    );

    game.on(Game.EVENT_HIDE, this.handleAppHide, this);
    game.on(Game.EVENT_SHOW, this.handleAppShow, this);
    input.on(Input.EventType.KEY_DOWN, this.handleKeyDown, this);
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener("blur", this.handleWindowBlur);
    }
    this.refreshHud();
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
    this.consultationControlView?.refresh(runtime.consultationService.getPending().length);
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
      void this.sceneTransitionController?.transitionToExit(target.id);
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
  }

  private handleKeyDown(event: EventKeyboard): void {
    if (this.shopUi?.isOpen() === true) {
      if (event.keyCode === KeyCode.ESCAPE) {
        this.closeShopModal();
      }
      return;
    }
    if (event.keyCode === KeyCode.KEY_C) {
      this.customerDebugView?.toggle();
      this.customerDebugView?.refresh(this.runtime?.customerSimulation ?? (null as never));
      return;
    }
    if (event.keyCode === KeyCode.SPACE) {
      this.toggleManualPause();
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

  private handleAppHide(): void {
    const runtime = this.runtime;
    if (runtime === null) {
      return;
    }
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
