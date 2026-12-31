import {quickJobs} from "../presentation/employee/QuickJobsView";
import { FIRST_SALE, withFirstSaleConfig } from "../domain/config/FlexibleBackroomConfig";
import {FLEXIBLE_BACKROOM_MODE,FLEXIBLE_BACKROOM_MAIN_KEY,FLEXIBLE_BACKROOM_BACKUP_KEY,isFlexibleBackroom,rackPrice,facilityPrice,type FlexibleBackroomPlan} from "../domain/layout/FlexibleBackroomProfile";
import {BACKROOM_REST_CATALOG,type BackroomRestKind} from "../domain/layout/BackroomRestFacilityPrototype";
import {createStorePlacementGridSpace,gridCellsCoveredByRect} from "../domain/layout/GridSpace";
import {findStoreModuleCatalogEntry,getStoreModuleRect} from "../domain/layout/StoreLayoutRules";
import type {BackroomRackKind} from "../domain/layout/BackroomGeometryPrototype";
import { PROCUREMENT_MAIN_KEY, PROCUREMENT_BACKUP_KEY, type ProcurementPhase } from "../application/procurement/EmployeeProcurementService";
import { EmployeeProcurementView } from "../presentation/employee/EmployeeProcurementView";
import { DAILY_OPERATIONS_MAIN_KEY, DAILY_OPERATIONS_BACKUP_KEY, type DailyOperationsMode } from "../domain/shop/ShopOperation";
import { BACKROOM_REST_MAIN_KEY, BACKROOM_REST_BACKUP_KEY, isControlledBackroomRest } from "../domain/layout/BackroomRestControlledProfile";
import { BACKROOM_MAIN_KEY, BACKROOM_BACKUP_KEY, isControlledBackroom } from "../domain/layout/BackroomControlledProfile";
import {EQUIPMENT_GROWTH_MAIN_KEY,EQUIPMENT_GROWTH_BACKUP_KEY} from "../domain/shop/CheckoutDeviceCatalog";
import {ENDURANCE_MAIN_KEY,ENDURANCE_BACKUP_KEY,type EnduranceMode} from "../application/employee/EmploymentService";
import {MANUAL_WORK_MAIN_KEY,MANUAL_WORK_BACKUP_KEY,SOLO_START_MAIN_KEY,SOLO_START_BACKUP_KEY,SCHEDULED_WORK_MAIN_KEY,SCHEDULED_WORK_BACKUP_KEY,type ManualWorkMode} from "../application/work/ManualWorkRuntime";
import {PlayerManualWorkWorldView} from "../presentation/manual-work/PlayerManualWorkWorldView";
import {manualBlockedText} from "../presentation/manual-work/ManualWorkDisplayModel";
import { validateStories, type Stories } from "../application/events/CharacterStory";
import {
  JsonAsset, resources,
  Component,
  EventKeyboard,
  EventTouch,
  Graphics,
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
import { loadCocosWorldEventPack } from "../infrastructure/events/CocosWorldEventPackSource";
import { loadCocosWeatherBusinessRules, loadCocosWeatherRules } from "../infrastructure/weather/CocosWeatherRulesSource";
import { PixelArtLibrary } from "../presentation/art/PixelArtLibrary";
import { resolvePixelArtStyle } from "../presentation/art/PixelStyleRegistry";
import { WorldEventBannerView } from "../presentation/events/WorldEventBannerView";
import { EnvironmentVisualView } from "../presentation/environment/EnvironmentVisualView";
import { resolveWorldEnvironment } from "../presentation/environment/WorldEnvironment";
import { ClockDebugView } from "../presentation/debug/ClockDebugView";
import { getSharedAudioManager, type AudioManager } from "../audio/AudioManager";
import type { AudioEventName } from "../audio/AudioManifest";
import { CustomerDebugView } from "../presentation/debug/CustomerDebugView";
import { ConfigStatusView } from "../presentation/config/ConfigStatusView";
import { KeyboardInput } from "../presentation/input/KeyboardInput";
import { CameraController } from "../presentation/world/CameraController";
import { PlayerController } from "../presentation/world/PlayerController";
import { SceneTransitionController } from "../presentation/world/SceneTransitionController";
import { WorldView } from "../presentation/world/WorldView";
import { TownPresentationView } from "../presentation/world/TownPresentationView";
import { ExteriorEditorView } from "../presentation/tools/ExteriorEditorView";
import { isShopIsoRoot, unprojectShopPoint } from "../presentation/world/ShopIsoProjection";
import { doorClickRect, pointInTownRect, worldToUi } from "../presentation/world/TownArtLayout";
import { CustomerWorldView } from "../presentation/customer/CustomerWorldView";
import { buildCustomerIntentModel, pointInsideIntentRect, resolveCustomerIntentPlacement, type CustomerIntentModel } from "../presentation/customer/CustomerIntentCard";
import { CustomerIntentView } from "../presentation/customer/CustomerIntentView";
import { hitTestCustomerIntents, type CustomerIntentHitZone } from "../presentation/customer/CustomerHitTarget";
import { CheckoutProgressView } from "../presentation/checkout/CheckoutProgressView";
import { CheckoutCashFeedbackView } from "../presentation/checkout/CheckoutCashFeedbackView";
import { CheckoutPresentationTracker } from "../presentation/checkout/CheckoutPresentationTracker";
import { resolveContinuousCheckoutProgress } from "../presentation/checkout/PresentationClock";
import { EmployeeControlView } from "../presentation/employee/EmployeeControlView";
import { EmployeeWorldView } from "../presentation/employee/EmployeeWorldView";
import { employeeWorldStateForRegion } from "../presentation/animation/EmployeePresentationTrace";
import { PreparedFoodManagementView } from "../presentation/prepared-food/PreparedFoodManagementView";
import { EmployeeManagementView } from "../presentation/employee/EmployeeManagementView";
import { StoreEnvironmentPanel } from "../presentation/environment/StoreEnvironmentPanel";
import { StoreEnvironmentWorldView } from "../presentation/environment/StoreEnvironmentWorldView";
import { syncStoreEnvironmentAudio } from "../presentation/environment/StoreEnvironmentAudio";
import { ShopUiController } from "../presentation/shop/ShopUiController";
import { addShopBox, addShopButton, addShopLabel, shopColor } from "../presentation/shop/ShopUiPrimitives";
import { ShopView } from "../presentation/shop/ShopView";
import { formatYuan } from "../presentation/ui/MoneyFormat";
import { SaveMenuView, type SaveMenuButton, type SaveMenuParagraph, type SaveMenuState } from "../presentation/save/SaveMenuView";
import { ModalController } from "../presentation/ui/ModalController";
import { CocosSaveStorage } from "../infrastructure/storage/CocosSaveStorage";
import { SaveSlotStore, type SaveSlotInspection, type SaveSlotMetadata } from "../infrastructure/storage/SaveSlotStore";
import {
  blockedSaveAttempt,
  failedSaveAttempt,
  formatSaveBlocked,
  formatSaveFailure,
  saveDiagnosticFromError,
  savedSaveAttempt,
  type SaveAttemptRecord,
  type SaveDiagnostic,
} from "../application/save/SaveDiagnostics";
import {
  evaluateSaveSafety,
  safetyDiagnostic,
  type SaveSafetyContext,
  type SaveSafetyDecision,
} from "../application/save/SaveSafetyPolicy";
import { GameRuntime } from "./GameRuntime";
import { detectEventStudioEnvironment, openEventStudioInBrowser, resolveEventStudioEntry } from "../presentation/tools/EventStudioEntry";
import { EventStudioFallbackView } from "../presentation/tools/EventStudioFallbackView";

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
  /** TASK-009K：顾客意图卡/首次轻提示（Canvas 叠层，不暂停/不存档）。 */
  private customerIntentView: CustomerIntentView | null = null;
  private selectedIntentCustomerId: string | null = null;
  /** TASK-009M：仅在弹窗被浏览器拦截时显示的 URL 复制面板。 */
  private eventStudioFallbackView: EventStudioFallbackView | null = null;
  private employeeWorldView: EmployeeWorldView | null = null;
  private readonly additionalEmployeeWorldViews = new Map<string,EmployeeWorldView>();
  private employeeManagementView: EmployeeManagementView | null = null;
  private storeEnvironmentPanel: StoreEnvironmentPanel | null = null;
  private preparedFoodPanel:PreparedFoodManagementView|null=null;
  private storeEnvironmentWorldView: StoreEnvironmentWorldView | null = null;
  private managementPauseToken: string | null = null;
  /** Closing click must not become a world pointer event in the same frame. */
  private managementInputGuard = false;
  /** TASK-009H：收银台上面的世界-space 进度条（只读 CheckoutServiceView）。 */
  private checkoutProgressView: CheckoutProgressView | null = null;
  /** TASK-009H：每笔新成交只处理一次；以场景进入时的 completedCount 为 baseline。 */
  private checkoutPresentationTracker: CheckoutPresentationTracker | null = null;
  /** TASK-012C/D：街区/店面/真实门/外部装饰表现（挂在 WorldView.root；按 y 与角色排序）。 */
  private townView: TownPresentationView | null = null;
  private worldRoot: Node | null = null;
  /** TASK-015B：表现层世界视图（只读步态调试用；不参与领域逻辑）。 */
  private worldView: WorldView | null = null;
  /** TASK-012D：外部基础自定义面板（草稿+实时预览；确认保存/取消回滚）。 */
  private exteriorEditor: ExteriorEditorView | null = null;
  /** TASK-015D：独立于暂停令牌的输入模式；装修时禁玩家移动/普通交互/门传送，但游戏时间与经营照常。 */
  private interactionMode: "gameplay" | "layoutEditor" = "gameplay";
  /** TASK-015D：营业管理弹窗（打烊/取消打烊/开门/装修入口）；仅此菜单可临时暂停便于选择。 */
  private shopOperationModal: ModalController | null = null;
  private restChairPanel: ModalController | null = null;
  private dailySleepPanel: ModalController | null = null;
  private employeeProcurementPanel: EmployeeProcurementView|null=null;
  private shopOperationPauseToken: string | null = null;
  private pendingOpenEditorAfterClose = false;
  /** TASK-014A/B/C：常驻音频管理器（BGM 跨场景；纯表现层，不进存档/随机/经营状态）。 */
  private audioManager: AudioManager | null = null;
  /** 最近一次由 ShopUiController/编辑器发出的专用音频事件时刻，避免同一动作再叠一次普通点击音。 */
  private lastSpecialAudioAt = -1;
  /** TASK-009H：HUD 金额处一次性收款反馈（+¥金额/金币/光晕/金额轻弹）。 */
  private checkoutCashFeedbackView: CheckoutCashFeedbackView | null = null;
  private eventBanner: WorldEventBannerView | null = null;
  /** TASK-010B presentation-only seasonal/lighting/weather overlay (never saved). */
  private environmentView: EnvironmentVisualView | null = null;
  /** 已从 resources/events 读取的事件包原始 JSON；undefined 时 GameRuntime 使用内置示例包。 */
  private stories: Stories | null = null;
  private meeting = -1;
  private retryStoryAt = 0;
  private eventPackRaw: unknown = undefined;
  /** 已从 resources/weather 读取的天气规则原始 JSON；undefined 时使用内置默认规则镜像。 */
  private weatherRulesRaw: unknown = undefined;
  /** 已从 resources/weather 读取的天气/季节经营 TUNING（TASK-010C）；undefined 时使用内置默认镜像。 */
  private weatherBusinessRulesRaw: unknown = undefined;
  private employeeControlView: EmployeeControlView | null = null;
  private keyboardInput: KeyboardInput | null = null;
  private playerInput: CompositePlayerInput | null = null;
  private playerController: PlayerController | null = null;
  /** TASK-015C：镜像镜头机架控制器（follow/free/layout；只影响表现层根节点，不进存档）。 */
  private cameraController: CameraController | null = null;
  /** 键盘镜头平移 IJKL 按住状态（480px/s）；F=回到主角。 */
  private readonly cameraHeldKeys = new Set<number>();
  /** 空白世界/手形视角拖拽（阈值 8 逻辑像素，一次手势只产生镜头平移或点击之一）。 */
  private cameraDrag: { readonly startX: number; readonly startY: number; lastX: number; lastY: number; moved: boolean } | null = null;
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
  private manualWorld:PlayerManualWorkWorldView|null=null;
  private manualCancelChip:Node|null=null;
  private manualCheckoutChip:Node|null=null;
  private manualCheckoutChipState="";
  private worldCheckoutPanel:Node|null=null;
  private worldCheckoutPanelKey="";
  private worldCancelOrderId:string|null=null;
  private lastManualResult:string|null=null;
  private manualTargetCache:{jobId:string;name:string;rect:{x:number;y:number;width:number;height:number};interactionPoint:{x:number;y:number}|null}|null=null;
  private flexibleBackroomMode():typeof FLEXIBLE_BACKROOM_MODE|undefined{
    if(typeof location==="undefined")return undefined;
    return /\/town-shop-04[789]\//.test(location.pathname)||/(?:^|[?&])flexibleBackroom=1(?:&|$)/.test(location.search)?FLEXIBLE_BACKROOM_MODE:undefined;
  }
  private procurementMode():"employee-procurement-v1"|undefined{
    if(typeof location==="undefined")return undefined;
    return this.flexibleBackroomMode()!==undefined||/\/town-shop-046\//.test(location.pathname)||/(?:^|[?&])employeeProcurement=1(?:&|$)/.test(location.search)?"employee-procurement-v1":undefined;
  }
  private dailyOperationsMode():DailyOperationsMode|undefined{
    if(typeof location==="undefined")return undefined;
    return this.procurementMode()!==undefined||/\/town-shop-044\//.test(location.pathname)||/(?:^|[?&])dailyOperations=1(?:&|$)/.test(location.search)?"daily-operations-v1":undefined;
  }
  private backroomRestMode():"backroom-rest-v1"|undefined{
    if(typeof location==="undefined"||this.dailyOperationsMode())return undefined;
    return /\/town-shop-042c2\//.test(location.pathname)||/(?:^|[?&])backroomRest=1(?:&|$)/.test(location.search)?"backroom-rest-v1":undefined;
  }
  private backroomLayoutMode():"backroom-layout-v1"|undefined{
    if(typeof location==="undefined"||this.dailyOperationsMode())return undefined;
    return this.backroomRestMode()!==undefined||/\/town-shop-042a\//.test(location.pathname)||/(?:^|[?&])backroomLayout=1(?:&|$)/.test(location.search)?"backroom-layout-v1":undefined;
  }
  private equipmentGrowthMode():"equipment-growth-v1"|undefined{
    if(typeof location==="undefined")return undefined;
    return this.dailyOperationsMode()!==undefined||this.backroomLayoutMode()!==undefined||/\/town-shop-041d0\//.test(location.pathname)||/(?:^|[?&])equipmentGrowth=1(?:&|$)/.test(location.search)?"equipment-growth-v1":undefined;
  }
  private enduranceMode():EnduranceMode|undefined{
    if(typeof location==="undefined")return undefined;
    return this.equipmentGrowthMode()!==undefined||/\/town-shop-039c1\//.test(location.pathname)||/(?:^|[?&])endurance=1(?:&|$)/.test(location.search)?"endurance-v1":undefined;
  }
  private scheduledWorkMode():"scheduled-work-v1"|undefined{
    if(typeof location==="undefined")return undefined;
    return this.enduranceMode()!==undefined||/\/town-shop-039b1\//.test(location.pathname)||/(?:^|[?&])scheduledWork=1(?:&|$)/.test(location.search)?"scheduled-work-v1":undefined;
  }
  private soloStartMode():"solo-start-v1"|undefined{
    if(typeof location==="undefined")return undefined;
    return this.scheduledWorkMode()!==undefined||/\/town-shop-039a1\//.test(location.pathname)||/(?:^|[?&])soloStart=1(?:&|$)/.test(location.search)?"solo-start-v1":undefined;
  }
  private manualWorkMode():ManualWorkMode|undefined{
    if(typeof location==="undefined")return undefined;
    return this.soloStartMode()!==undefined||/\/town-shop-039a0\//.test(location.pathname)||/(?:^|[?&])manualWork=1(?:&|$)/.test(location.search)?"manual-work-v1":undefined;
  }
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
  /** TASK-008E：最近一次手动/自动保存尝试（成功/安全阻止/失败与阶段）；供界面与 H5 调试读取。 */
  private lastSaveDiagnostic: SaveAttemptRecord | null = null;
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
      // 先完成配置加载（同时意味着 resources bundle 已就绪），再读取事件包与像素美术；
      // 避免 preview/H5 冷启动时在 bundle 就绪前并发 load 子资源导致误报缺资源。
      const runtime = await GameRuntime.getOrLoad(new CocosConfigSource(), async () => {
        const packRaw = await loadCocosWorldEventPack();
        this.eventPackRaw = packRaw;
        return packRaw;
      }, async () => {
        const rulesRaw = await loadCocosWeatherRules();
        this.weatherRulesRaw = rulesRaw;
        return rulesRaw;
      }, async () => {
        const businessRaw = await loadCocosWeatherBusinessRules();
        this.weatherBusinessRulesRaw = businessRaw;
        return businessRaw;
      }, "coarse80-v1", "physical-v1","crowd-v1","management-v1","prepared-food-v1",this.manualWorkMode(),this.soloStartMode(),this.scheduledWorkMode(),this.enduranceMode(),this.equipmentGrowthMode(),this.backroomLayoutMode(),this.backroomRestMode(),this.dailyOperationsMode(),this.procurementMode(),this.flexibleBackroomMode());
      if (this.destroyed || !this.node.isValid) {
        return;
      }
      this.stories = await new Promise<Stories|null>(resolve => {
        resources.load("events/character_stories", JsonAsset, (error,asset)=>{
          try { if(error) throw error; resolve(validateStories(asset.json)); }
          catch(e) { console.warn("人物剧情包不可用",e); resolve(null); }
        });
      });
      // Editor sends only a validated replacement pack via fragment. No save storage access.
      if (typeof location !== "undefined" && (location.port === "18025" || location.port === "18038") && location.hostname === "127.0.0.1" && location.hash.startsWith("#story=")) {
        try {
          if (location.hash.length>120000) throw Error("人物包过大");
          this.stories=validateStories(JSON.parse(decodeURIComponent(location.hash.slice(7))));
        } catch (e) { this.stories=null; console.warn("预览包已拒绝",e); }
      }
      if (this.destroyed || !this.node.isValid) return;
      if (this.eventPackRaw === undefined) {
        // 页面已有 runtime（场景切换/热重载）时 getOrLoad 不再调用 loader；此处补读让新建/读档沿用同一内容包。
        this.eventPackRaw = await loadCocosWorldEventPack();
      }
      if (this.weatherRulesRaw === undefined) {
        // 同上：已有 runtime 时 getOrLoad 不再调用 loader；补读天气规则，让新建/读档/存档校验共用同一份。
        this.weatherRulesRaw = await loadCocosWeatherRules();
      }
      if (this.weatherBusinessRulesRaw === undefined) {
        // 同上：已有 runtime 时补读 010C 经营 TUNING；仅影响经营倍率，不进存档/指纹。
        this.weatherBusinessRulesRaw = await loadCocosWeatherBusinessRules();
      }
      // TASK-009I：世界美术默认 coarse（2px 粗像素）；H5 可 ?pixelStyle=detailed 对照，失败仍灰盒回退。
      const pixelStyleSearch = typeof window !== "undefined" && typeof window.location !== "undefined"
        ? window.location.search
        : "";
      await PixelArtLibrary.ensureLoaded(resolvePixelArtStyle(pixelStyleSearch)).catch((error: unknown) => {
        console.warn("[PixelArt] 像素美术加载失败，本次使用灰盒回退", error);
        return null;
      });
      if (this.destroyed || !this.node.isValid) {
        return;
      }
      // TASK-014A：资源包就绪后预加载音频并注册首次手势解锁（切场景时复用同一常驻管理器）。
      this.ensureAudioManager();
      this.statusView?.destroy();
      this.statusView = null;
      this.saveSlotStore = new SaveSlotStore(new CocosSaveStorage(), runtime.config, { weatherRulesRaw: this.weatherRulesRaw,...(isFlexibleBackroom(runtime.storeLayout.getDefinition())?{mainKey:FLEXIBLE_BACKROOM_MAIN_KEY,backupKey:FLEXIBLE_BACKROOM_BACKUP_KEY}:runtime.config.getProcurementMode()?{mainKey:PROCUREMENT_MAIN_KEY,backupKey:PROCUREMENT_BACKUP_KEY}:runtime.config.getDailyOperationsMode()?{mainKey:DAILY_OPERATIONS_MAIN_KEY,backupKey:DAILY_OPERATIONS_BACKUP_KEY}:isControlledBackroomRest(runtime.storeLayout.getDefinition())?{mainKey:BACKROOM_REST_MAIN_KEY,backupKey:BACKROOM_REST_BACKUP_KEY}:isControlledBackroom(runtime.storeLayout.getDefinition())?{mainKey:BACKROOM_MAIN_KEY,backupKey:BACKROOM_BACKUP_KEY}:runtime.checkoutDevices?{mainKey:EQUIPMENT_GROWTH_MAIN_KEY,backupKey:EQUIPMENT_GROWTH_BACKUP_KEY}:runtime.employment?.hasEndurance()?{mainKey:ENDURANCE_MAIN_KEY,backupKey:ENDURANCE_BACKUP_KEY}:runtime.manualWork?.scheduler?{mainKey:SCHEDULED_WORK_MAIN_KEY,backupKey:SCHEDULED_WORK_BACKUP_KEY}:runtime.employeeRoster?.isSoloRoster()?{mainKey:SOLO_START_MAIN_KEY,backupKey:SOLO_START_BACKUP_KEY}:runtime.manualWork?{mainKey:MANUAL_WORK_MAIN_KEY,backupKey:MANUAL_WORK_BACKUP_KEY}:{}) });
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
      this.statusView?.destroy();
      this.statusView = new ConfigStatusView(this.node, viewport, `配置加载失败\n${shown}`, true);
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
    this.managementInputGuard = false;
    // TASK-015C：IJKL 平移镜头在暂停/装修面板/正常运行中都推进（镜头是表现层，不是世界时钟）。
    this.updateCameraKeyboard(deltaTime);
    if (!this.saveMenuView?.isOpen()) this.shopView?.refreshViewport();
    // TASK-014A：手动暂停、经营弹窗、改造/存档菜单等统一由 session.isPaused 驱动 BGM 暂停/恢复。
    this.audioManager?.setRuntimePaused(runtime.session.isPaused());
    const session = runtime.session;
    // FINAL-03：上一帧/操作队列请求的自动保存在此合并、冷却后统一落盘（暂停态也可写，不推进游戏时间）。
    this.flushAutoSave();

    if (this.discardNextFrame) {
      this.discardNextFrame = false;
      this.fractionalMilliseconds = 0;
      this.playerController?.updateMovement(0);
      this.refreshWorldEnvironment(0);
      this.refreshHud();
      return;
    }

    if (session.isPaused()) {
      // 暂停期间不累积帧毫秒、不移动；清掉仍按住的键/摇杆，恢复后需重新输入。
      this.fractionalMilliseconds = 0;
      this.clearInput();
      this.playerInput?.consumeInteract();
      this.playerController?.updateMovement(0);
      // TASK-010B: frozen state/tint while paused; dt=0 freezes cosmetic particle drift.
      this.refreshWorldEnvironment(0);
      // TASK-009H：暂停冻结收银进度/完成保持计时/收款特效；不 observe 新成交。
      this.syncCheckoutPresentation(0, true);
      // TASK-009K：暂停时卡片仍跟随冻结的可见位置，提示计时不推进。
      this.syncCustomerSpeech(0);
      this.syncCustomerIntent(0);
      this.refreshHud();
      return;
    }

    if (!Number.isFinite(deltaTime) || deltaTime < 0) {
      return;
    }

    const shopStateBeforeTick=runtime.shopOperation.getState();
    const pendingMilliseconds = this.fractionalMilliseconds + deltaTime * 1000;
    const wholeMilliseconds = Math.floor(pendingMilliseconds);
    this.fractionalMilliseconds = pendingMilliseconds - wholeMilliseconds;
    if (wholeMilliseconds > 0) {
      session.advanceRealTime(wholeMilliseconds);
      const gameTime = session.getTime();
      const absMinute = gameTime.dayIndex * 1440 + gameTime.minuteOfDay;
      // TASK-009C：事件先按同一游戏时间推进/到期/触发，顾客系统随后读取当前活动效果。
      if(runtime.preparedFood)runtime.advanceOperatingTo(absMinute);else{
      runtime.worldEvents.advanceTo(absMinute);
      // TASK-010A：天气与事件/顾客使用同一绝对分钟推进；暂停分支在此之前 return，因此暂停不推进天气。
      runtime.weather.advanceTo(absMinute);
      // TASK-010C：活动事件 weather_override → 天气影响对账（事件开始覆盖、结束回退自然天气）；先于顾客策略读取。
      runtime.syncEventWeatherInfluences();
      runtime.customerSimulation.advanceTo(absMinute);
      runtime.consultationService.advanceTo(absMinute);
      if (runtime.employeeRoster !== undefined) runtime.employeeRoster.advanceTo(absMinute);
      else runtime.legacyEmployeeAutomation?.advanceTo(absMinute);
      runtime.checkoutService.advanceTo(absMinute);
      runtime.operatingFinance.advanceTo(absMinute);
      }
      if (this.shopUi?.isOfficialCheckout() === true && absMinute !== this.lastCheckoutRenderMinute && !this.shopView?.isCheckoutPressed()) {
        this.lastCheckoutRenderMinute = absMinute;
        this.shopView?.render();
      }
      this.employeeProcurementPanel?.refreshOrdersIfChanged();
      this.autoSaveIfSafe(false);
      this.checkConversation(runtime);
    }
    // TASK-009H：每帧（含未跨游戏分钟帧）动画进度条/收款特效；成交检测只读 completedCount/lastResult。
    this.syncCheckoutPresentation(deltaTime, false);
    // TASK-009E: only non-paused frames reach here; pass real frame delta so walk phases advance by time,
    // while position deltas (inside sync) decide whether a character is actually walking.
    this.customerWorldView?.sync(deltaTime);
    this.syncCustomerSpeech(deltaTime);
    // TASK-009K：卡片跟随顾客可见位置；首次有顾客时轻提示一次；不暂停模拟。
    this.syncCustomerIntent(deltaTime);
    const employeeRuntime = GameRuntime.peek();
    if (this.employeeWorldView !== null && employeeRuntime?.legacyEmployeeAutomation) this.employeeWorldView.sync(employeeRuntime.legacyEmployeeAutomation.getPresentationState(), deltaTime);
    if (employeeRuntime !== null) this.syncAdditionalEmployeeWorldViews(employeeRuntime,deltaTime);
    // TASK-010B: paint seasonal tint/patches, day-night ambient light and weather particles from
    // authoritative session calendar + weather runtime; dt is real frame time only on active frames.
    this.refreshWorldEnvironment(deltaTime);

    // TASK-015D：closing→closed 的排空判定在时间/顾客/收银/财务全部推进后执行，绝不清表。
    if (runtime.tryFinishShopClosing() || (shopStateBeforeTick==="closing"&&runtime.shopOperation.isClosed())) this.handleShopClosedTransition();
    if (this.interactionMode === "layoutEditor" || this.exteriorEditor?.isOpen === true || runtime.checkoutDevices&&this.shopUi?.isCheckoutReportOnly() || this.restChairPanel!==null || this.dailySleepPanel!==null || this.employeeProcurementPanel!==null) {
      // 装修或v16显式只读经营报表不暂停真实时钟，但屏蔽底层玩家移动与普通交互。
      this.clearInput();
      this.playerInput?.consumeInteract();
      this.playerController?.updateMovement(0);
    } else {
      const moveResult = this.playerController?.updateMovement(deltaTime);
      if (moveResult !== undefined && moveResult.movedDistance > 0) {
        this.debugView?.showMessage(null);
      }
      if (this.playerController?.consumeInteract() === true) {
        this.handleInteract();
      }
    }
    this.debugView?.setShopOperationState(runtime.shopOperation.getState());
    this.refreshHud();
  }

  protected onDestroy(): void {
    if (GameBootstrap.activeInstance !== this) {
      return;
    }
    game.off(Game.EVENT_HIDE, this.handleAppHide, this);
    game.off(Game.EVENT_SHOW, this.handleAppShow, this);
    input.off(Input.EventType.KEY_DOWN, this.handleKeyDown, this);
    input.off(Input.EventType.KEY_UP, this.handleKeyUp, this);
    input.off(Input.EventType.TOUCH_CANCEL, this.handleTouchCancel, this);
    input.off(Input.EventType.TOUCH_END, this.handleWorldPointerEnd, this);
    input.off(Input.EventType.TOUCH_START, this.handleEditorPointerStart, this);
    input.off(Input.EventType.TOUCH_MOVE, this.handleEditorPointerMove, this);
    // TASK-012D：场景销毁时只释放面板/暂停令牌，绝不能 refreshHud（旧场景 HUD/员工视图正在销毁会抛错阻断 loadScene）。
    if (this.exteriorEditor !== null) {
      try { this.exteriorEditor.destroy(); } catch { /* ignore */ }
      this.exteriorEditor = null;
    }
    if (this.shopOperationPauseToken !== null && this.runtime !== null) {
      this.runtime.session.releasePause(this.shopOperationPauseToken);
      this.shopOperationPauseToken = null;
    }
    this.shopOperationModal?.destroy();
    this.shopOperationModal = null;
    this.closeManagementPanel(false);
    this.destroyAdditionalEmployeeWorldViews();
    this.manualWorld?.destroy();this.manualWorld=null;this.manualCancelChip?.destroy();this.manualCancelChip=null;this.manualCheckoutChip?.destroy();this.manualCheckoutChip=null;this.manualCheckoutChipState="";this.worldCheckoutPanel?.destroy();this.worldCheckoutPanel=null;this.worldCheckoutPanelKey="";this.worldCancelOrderId=null;
    this.storeEnvironmentWorldView?.destroy();
    this.storeEnvironmentWorldView = null;
    if (this.audioManager !== null) syncStoreEnvironmentAudio(this.audioManager,null,null,false);
    this.interactionMode = "gameplay";
    if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
      window.removeEventListener("blur", this.handleWindowBlur);
      window.removeEventListener("beforeunload", this.handleBeforeUnload);
    }
    this.saveMenuView?.hide();
    this.saveMenuView = null;
    this.eventBanner?.destroy();
    this.eventBanner = null;
    this.environmentView?.destroy();
    this.environmentView = null;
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
    this.customerIntentView?.destroy();
    this.customerIntentView = null;
    this.eventStudioFallbackView?.destroy();
    this.eventStudioFallbackView = null;
    this.selectedIntentCustomerId = null;
    this.checkoutCashFeedbackView?.destroy();
    this.checkoutCashFeedbackView = null;
    this.checkoutProgressView?.destroy();
    this.checkoutProgressView = null;
    this.checkoutPresentationTracker = null;
    this.townView?.destroy();
    this.townView = null;
    this.worldView = null;
    this.worldRoot = null;
    // TASK-014A：常驻 PersistentAudioRoot 不随场景销毁；仅解除本场景 GameBootstrap 引用（BGM 跨场景继续）。
    this.audioManager = null;
    this.employeeWorldView?.destroy();
    this.employeeWorldView = null;
    this.employeeControlView?.destroy();
    this.employeeControlView = null;
    this.cameraController = null;
    this.cameraHeldKeys.clear();
    this.cameraDrag = null;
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
    this.closeManagementPanel(false);
    this.destroyAdditionalEmployeeWorldViews();
    this.storeEnvironmentWorldView?.destroy();
    this.storeEnvironmentWorldView = null;
    this.runtime = runtime;
    this.ensureAudioManager();
    this.audioManager?.setRuntimePaused(runtime.session.isPaused());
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

    // TASK-011C：使用导航的有效视图（scene_shop 含动态布局障碍/交互点，其余场景等同注册表区域）。
    const worldView = new WorldView(
      this.node,
      runtime.navigation.getCurrentRegion(),
      runtime.navigation.getLocationSnapshot(),
      PixelArtLibrary.getCurrent(),
      runtime.storeLayout.getDefinition(),
    );
    worldView.root.setSiblingIndex(0);
    this.worldRoot = worldView.root;
    this.worldView = worldView;
    this.manualWorld?.destroy();this.manualWorld=null;this.manualCancelChip?.destroy();this.manualCancelChip=null;this.manualCheckoutChip?.destroy();this.manualCheckoutChip=null;this.manualCheckoutChipState="";this.worldCheckoutPanel?.destroy();this.worldCheckoutPanel=null;this.worldCheckoutPanelKey="";this.worldCancelOrderId=null;
    const playerNode=worldView.root.getChildByName("Player");
    if(runtime.manualWork&&region.id==="scene_shop"&&playerNode)this.manualWorld=new PlayerManualWorkWorldView(worldView.root,playerNode);
    this.townView?.destroy();
    this.townView = new TownPresentationView(worldView.root, PixelArtLibrary.getCurrent());
    if (region.id === "scene_shop" && runtime.storeEnvironment !== undefined) this.storeEnvironmentWorldView = new StoreEnvironmentWorldView(worldView.root);
    this.customerWorldView?.destroy();
    this.customerWorldView = null;
    this.employeeWorldView?.destroy();
    this.employeeWorldView = null;
    this.eventBanner?.destroy();
    this.eventBanner = null;
    this.environmentView?.destroy();
    this.environmentView = null;
    const pixelArt = PixelArtLibrary.getCurrent();
    if (region.id === runtime.customerSimulation.getRoute().regionId) {
      if(runtime.legacyEmployeeAutomation){
        this.employeeWorldView = new EmployeeWorldView(worldView.root, pixelArt, runtime.config.getBalance().realMillisecondsPerGameMinute);
        this.employeeWorldView.setCounterRegion(runtime.navigation.getCurrentRegion());
        this.employeeWorldView.sync(runtime.legacyEmployeeAutomation.getPresentationState());
      }
      this.customerWorldView = new CustomerWorldView(worldView.root, runtime.customerSimulation, pixelArt,runtime.consultationService,(actorId,requestId)=>this.answerCustomerConsultation(actorId,requestId),{getOrder:id=>runtime.economy.getOrder(id),getFoodVisit:id=>runtime.preparedFood?.getVisit(id)??null});
      this.customerWorldView.sync();
    }
    // TASK-048: restore the actual trip actor immediately in the loaded region, even when paused.
    this.syncAdditionalEmployeeWorldViews(runtime,0);
    // TASK-009H：收银进度条与完成追踪只读同一 runtime 的 CheckoutService；baseline=当前已完成笔数，
    // 读档/切场景重进不会重播历史收款反馈。挂在 WorldView.root（地图/角色坐标空间）。
    this.checkoutProgressView?.destroy();
    this.checkoutProgressView = null;
    this.checkoutCashFeedbackView?.destroy();
    this.checkoutCashFeedbackView = null;
    const checkoutBaseline = runtime.checkoutService.getView().completedCount;
    this.checkoutProgressView = new CheckoutProgressView(worldView.root, region, checkoutBaseline);
    this.checkoutPresentationTracker = new CheckoutPresentationTracker(checkoutBaseline);
    const cameraController = new CameraController(worldView.root, viewport);
    this.cameraController = cameraController;
    this.cameraHeldKeys.clear();
    this.cameraDrag = null;
    // TASK-010B: Canvas-level ambient/weather layer just above WorldView and below HUD/modals;
    // seasonal ground patches live inside worldRoot below characters/labels (SeasonDecorationLayer).
    const environmentView = new EnvironmentVisualView(this.node, viewport, worldView.root);
    this.environmentView = environmentView;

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
    debugView.weatherLabel = () => runtime.weather.getKindLabel(runtime.getCurrentWeather().kind);
    debugView.bindPixelArt(PixelArtLibrary.getCurrent());
    this.checkoutCashFeedbackView = new CheckoutCashFeedbackView(
      debugView.node,
      PixelArtLibrary.getCurrent(),
      () => debugView.getCashFeedbackAnchors(),
    );
    this.eventBanner = new WorldEventBannerView(this.node, viewport, PixelArtLibrary.getCurrent());
    this.customerDebugView = new CustomerDebugView(this.node, viewport.width, viewport.height, false, id => runtime.config.getItem(id).name);
    debugView.bindCustomerDebug(() => { this.customerDebugView?.toggle(); this.customerDebugView?.refresh(this.runtime?.customerSimulation ?? (null as never)); });
    this.employeeControlView?.destroy();
    this.employeeControlView = new EmployeeControlView(this.node, viewport.width, viewport.height, (task) => {
      const automation = this.runtime ? this.getControlEmployee(this.runtime) : null;
      if (automation === null || automation === undefined) return "idle";
      const roster = this.runtime?.employeeRoster;
      if (roster !== undefined) {
        if (!roster.assign(automation.definition.id,task)) this.debugView?.showMessage("该岗位已被占用或员工正在服务。");
        else this.autoSaveIfSafe(true);
      } else automation.assignTask(task);
      return automation.getTask();
    },()=>{this.managementInputGuard=true;this.openManagementPanel("employees",true);});
    debugView.bindWorld(region.displayName, joystickState);
    this.shopUi = new ShopUiController(runtime.session, runtime.economy, runtime.config, runtime.checkoutService, runtime.operatingFinance, (supplierId) => runtime.worldEvents.isSupplierAvailable(supplierId),()=>runtime.customerSimulation.getCustomerExperience(),runtime.manualWork??null,runtime.checkoutDevices??null);
    // TASK-014C：经营面板专用事件（采购完成/补货完成/阻止/弹窗开合）→ 统一 AudioManager。
    this.shopUi.audioSink = (event) => this.emitSpecialAudio(event);
    // TASK-011D/012E：试营业订单与顾客共享同一有效售价（店内区域装饰加成→上下限裁剪）。
    {
      const effects = runtime.storeLayoutEffects;
      const shopBounds = runtime.config.getShop(runtime.economy.shopId);
      this.shopUi.effectiveUnitPriceCents = (containerId, itemId, basePriceCents) =>
        effects.effectivePriceCents(containerId, itemId, basePriceCents, {
          minCents: shopBounds.retailPriceMinCents,
          maxCents: shopBounds.retailPriceMaxCents,
        });
      this.shopUi.shelfLayoutPriceInfo = (containerId, itemId, basePriceCents) => {
        const local = effects.resolveInterior(containerId, itemId);
        return {
          priceBonusBps: local.priceBonusBps,
          effectivePriceCents: effects.effectivePriceCents(containerId, itemId, basePriceCents, {
            minCents: shopBounds.retailPriceMinCents,
            maxCents: shopBounds.retailPriceMaxCents,
          }),
          sourceNames: local.contributions.filter((item) => item.kind === "local_price_multiplier").map((item) => item.sourceDisplayName),
        };
      };
    }
    // TASK-008E-FOLLOWUP：场景切换时同一 runtime 的账本/AI/天气保持，但 ShopUiController 重建；
    // 必须恢复 UI 已消耗的序号高水位（读档快照或跨场景 live），否则下一次自动保存会 INVALID_UI_SEQUENCES。
    const sceneUiBaseline = runtime.resolveUiSequenceBaseline();
    if (sceneUiBaseline !== null) this.shopUi.restoreUiSequences(sceneUiBaseline);
    runtime.rememberUiSequences(this.shopUi.getUiSequences());
    this.shopView = new ShopView(
      this.node,
      viewport,
      this.shopUi,
      () => {
        this.fractionalMilliseconds = 0;
        this.clearInput();
        this.debugView?.refresh();
        // TASK-008E-FOLLOWUP：先同步 UI 序号高水位（跨场景保留），再请求自动保存。
        this.rememberUiSequences();
        // TASK-014C：ShopView 的操作回调是普通点击音的统一入口；若控制器刚发出采购/补货/阻止等专用音则跳过。
        if (Date.now() - this.lastSpecialAudioAt > 45) this.emitAudioEvent("ui.click");
        // FINAL-03：重大经营操作（采购/上架/改价/升级等）成功后请求自动保存；短时间请求合并。
        this.autoSaveIfSafe(true);
      },
      // TASK-008E：弹窗头部“存档”在经营弹窗之上叠加存档菜单；不关闭弹窗、不释放其暂停令牌。
      () => { this.openInGameSaveMenu(); },
    );
    debugView.setContentInfo(runtime.config.getContentVersion(), runtime.config.getItemCount());
    debugView.bindSaveMenu(() => { this.openInGameSaveMenu(); });
    debugView.bindShopExterior(() => { this.handleShopExteriorRequest(); });
    debugView.bindShopOperation(() => { if(runtime.config.getDailyOperationsMode())this.toggleDailyShop();else this.openShopOperationMenu(); });
    if(runtime.config.getDailyOperationsMode())debugView.bindDailyControls(()=>this.toggleDailyShop(),()=>this.openShopOperationMenu(),()=>this.openDailySleepPanel());
    debugView.bindSoundToggle(() => { this.toggleAudioEnabled(); });
    debugView.setSoundEnabled(this.audioManager?.getSettings().enabled ?? true);
    // TASK-009M：H5 开发预览暴露“事件工坊”入口；微信小游戏/非 H5 隐藏，不尝试 localhost。
    const studioEntry = resolveEventStudioEntry(detectEventStudioEnvironment());
    debugView.bindEventStudio(() => { this.openEventStudioFromUi(); }, studioEntry.available);
    // TASK-009K：顾客意图卡叠层（Canvas 最上层；卡片按 HUD 安全区 clamp，不挡 HUD）。
    this.customerIntentView?.destroy();
    this.customerIntentView = null;
    this.eventStudioFallbackView?.destroy();
    this.eventStudioFallbackView = null;
    this.selectedIntentCustomerId = null;
    this.customerIntentView = new CustomerIntentView(this.node, PixelArtLibrary.getCurrent());
    this.customerIntentView.syncHintLayout(viewport);
    this.customerIntentView.root.setSiblingIndex(this.node.children.length - 1);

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
        console.warn("场景加载失败", error);
        this.debugView?.showMessage("未能进入新区域，仍在原地。请检查网络或试玩服务，恢复后在出口按 E 或点互动重试。");
      },
    );

    game.on(Game.EVENT_HIDE, this.handleAppHide, this);
    game.on(Game.EVENT_SHOW, this.handleAppShow, this);
    input.on(Input.EventType.KEY_DOWN, this.handleKeyDown, this);
    input.on(Input.EventType.KEY_UP, this.handleKeyUp, this);
    input.on(Input.EventType.TOUCH_CANCEL, this.handleTouchCancel, this);
    // TASK-009K：顾客点击/触摸统一走 TOUCH_END；Cocos web 会把鼠标左键模拟为 TOUCH_END（evt 日志实测），
    // 不再同时监听 MOUSE_UP（同一物理点击会触发两次 touchend+mouseup，导致刚开卡又被切换关闭）。
    input.on(Input.EventType.TOUCH_END, this.handleWorldPointerEnd, this);
    input.on(Input.EventType.TOUCH_START, this.handleEditorPointerStart, this);
    input.on(Input.EventType.TOUCH_MOVE, this.handleEditorPointerMove, this);
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener("blur", this.handleWindowBlur);
      window.addEventListener("beforeunload", this.handleBeforeUnload);
    }
    if (this.pendingSceneNotice !== null) {
      debugView.showMessage(this.pendingSceneNotice);
      this.pendingSceneNotice = null;
    }
    this.refreshWorldEnvironment(0);
    this.refreshHud();
    // FINAL-03/04：初始化/场景切换完成后（或新游戏/继续完成后）保存一次，并作为 60 分钟周期起点。
    this.autoSaveIfSafe(true);
  }

  /** 只读调试/H5 验收辅助：返回当前已运行的纯逻辑运行时（不改状态）。 */
  public getRuntimeForInspection(): GameRuntime | null {
    return this.runtime;
  }

  /**
   * TASK-010B — read-only environment presentation refresh.
   * Season comes from the authoritative GameCalendar date; weather kind from the authoritative
   * WeatherRuntime query (never a second weather state). Pure resolver output is repainted only;
   * no gameplay/save/RNG/clock state is changed. Missing art falls back inside EnvironmentVisualView.
   */
  private refreshWorldEnvironment(deltaSeconds: number): void {
    const runtime = this.runtime;
    const view = this.environmentView;
    if (runtime === null || view === null) return;
    const time = runtime.session.getTime();
    const date = runtime.session.getDate();
    let weatherKind: string | null = null;
    try {
      weatherKind = runtime.getCurrentWeather().kind;
    } catch {
      weatherKind = null; // read-only visual resilience; weather validation itself remains strict
    }
    const state = resolveWorldEnvironment({
      seasonId: date.seasonId,
      minuteOfDay: time.minuteOfDay,
      weatherKind,
    });
    view.refresh(state, deltaSeconds, runtime.navigation.getCurrentRegion().id);
  }

  private layoutTitle(visibleHeight: number): void {
    const titleNode = this.node.getChildByName("TitleLabel");
    if (titleNode !== null) {
      // 正式紧凑 HUD 已在左上状态栏呈现经营信息；场景旧品牌标题隐藏以免与状态/暂停区重叠。
      titleNode.active = false;
    }
  }

  public getManualWorkDebugState(){const r=this.runtime;return r?.manualWork?{work:r.manualWork.playerWork.getView(),view:this.manualWorld?.getDebugState()??null,canMove:r.manualWork.canMovePlayer(),canExit:r.manualWork.canExitStore(),owner:r.checkoutService.getOperatorId(),release:r.checkoutService.getReleaseState(),scheduled:r.manualWork.scheduler?.exportSnapshot()??null}:null;}
  private syncManualWorkPresentation():void{
    const r=this.runtime,m=r?.manualWork;if(!r||!m)return;
    const w=m.playerWork.getView(),pose=this.worldView?.getPlayerAnimationDebugState();
    if(!w.active)this.manualTargetCache=null;
    else if(this.manualTargetCache?.jobId!==w.active.jobId){const t=r.storeLayout.getInteriorDraftView().modules.find(x=>x.shelfContainerId===w.active?.shelfContainerId);this.manualTargetCache=t?{jobId:w.active.jobId,name:t.displayName,rect:{...t.rect},interactionPoint:t.interactionPoint?{x:t.interactionPoint.x,y:t.interactionPoint.y}:null}:null;}
    const target=this.manualTargetCache;
    this.manualWorld?.sync(w,{column:pose?.column??0,moving:pose?.moving??false,phaseCycles:pose?.phaseCycles??0},()=>target??null,()=>target?.name??"目标架");
    if(w.lastResult&&w.lastResult.planId!==this.lastManualResult){this.lastManualResult=w.lastResult.planId;this.debugView?.showMessage("已上架 "+w.lastResult.restockedQuantity+"/"+w.lastResult.intendedQuantity+" 件"+(w.lastResult.unfulfilledQuantity?" · 未完成 "+w.lastResult.unfulfilledQuantity+" 件":""));this.autoSaveIfSafe(true);}
    const visible=r.navigation.getCurrentRegion().id==="scene_shop"&&!r.session.isPaused()&&w.canCancel&&!this.shopUi?.isOpen()&&!this.saveMenuView?.isOpen()&&!this.shopOperationModal&&!this.isManagementPanelOpen()&&!this.exteriorEditor?.isOpen;
    if(visible&&!this.manualCancelChip){const vp=this.getViewportSize();this.manualCancelChip=addShopButton(this.node,{name:"ManualCancelWork",box:{x:-vp.width/2+130,y:vp.height/2-90,width:200,height:46},text:"取消搬运",fontSize:18,tone:"wood",onClick:()=>{this.managementInputGuard=true;const work=this.runtime?.manualWork;if(work?.cancelRestock()){this.clearInput();this.debugView?.showMessage("已取消搬运 · 未转移库存");this.autoSaveIfSafe(true);}this.syncManualWorkPresentation();}});}
    if(this.manualCancelChip)this.manualCancelChip.active=visible;
    const pending=!!m.scheduler?.exportSnapshot().pendingPlayerRequest;
    const checkoutVisible=r.navigation.getCurrentRegion().id==="scene_shop"&&(r.checkoutService.getOperatorId()==="player"||pending)&&!r.session.isPaused()&&!this.shopUi?.isOpen()&&!this.saveMenuView?.isOpen()&&!this.shopOperationModal&&!this.isManagementPanelOpen();
    const release=r.checkoutService.getReleaseState(),state=pending?"等待接班 · 请留在收银台":release==="draining"?"本单完成后离岗…":"收银中 · 请求离岗";
    if(r.checkoutDevices){
      if(this.manualCheckoutChip)this.manualCheckoutChip.active=false;
      this.syncWorldCheckoutPanel(r,checkoutVisible,pending);return;
    }
    if(checkoutVisible&&(!this.manualCheckoutChip||this.manualCheckoutChipState!==state)){this.manualCheckoutChip?.destroy();this.manualCheckoutChipState=state;const vp=this.getViewportSize();this.manualCheckoutChip=addShopButton(this.node,{name:"ManualCheckoutReleaseHud",box:{x:-vp.width/2+130,y:vp.height/2-90,width:210,height:46},text:state,fontSize:16,tone:"wood",disabled:pending||release==="draining",onClick:()=>{this.managementInputGuard=true;if(this.runtime?.manualWork?.requestCheckoutRelease())this.debugView?.showMessage("完成当前成交后自动离岗");this.syncManualWorkPresentation();}});}
    if(this.manualCheckoutChip)this.manualCheckoutChip.active=checkoutVisible;
  }
  private syncWorldCheckoutPanel(r:GameRuntime,visible:boolean,pending:boolean):void{
    const service=r.checkoutService,v=service.getView(),active=v.active,player=v.occupiedBy==="player",release=service.getReleaseState();
    if(!active||this.worldCancelOrderId!==active.orderId||!player||release==="draining")this.worldCancelOrderId=null;
    if(!visible){if(this.worldCheckoutPanel)this.worldCheckoutPanel.active=false;return;}
    const key=[pending,player,release,active?.orderId,active?.paymentMethod,active?.totalCents,this.worldCancelOrderId].join("|");
    if(this.worldCheckoutPanel&&this.worldCheckoutPanelKey===key){this.worldCheckoutPanel.active=true;return;}
    this.worldCheckoutPanel?.destroy();this.worldCheckoutPanelKey=key;
    const vp=this.getViewportSize(),width=332,height=100;
    const root=addShopBox(this.node,"WorldCheckoutPanel",{x:-vp.width/2+width/2+16,y:vp.height/2-115,width,height},{fill:shopColor("inkPanel"),stroke:shopColor("rowStroke"),radius:9});
    this.worldCheckoutPanel=root;
    const state=pending?"等待接班 · 请留在台位":release==="draining"?"完成本单后自动离岗":active?(active.paymentMethod==="scan"?"扫码":"现金")+" · "+formatYuan(active.totalCents)+" · "+active.lockedDurationMinutes+"分":"正在收银 · 等待顾客";
    addShopLabel(root,"WorldCheckoutStatus",state,18,{x:0,y:23,width:width-18,height:28},shopColor("warmWhite"),Label.HorizontalAlign.CENTER);
    if(pending){
      addShopLabel(root,"WorldCheckoutPendingNote","完成员工当前单后接手 · 走离台位取消",14,{x:0,y:-17,width:width-18,height:28},shopColor("mutedText"),Label.HorizontalAlign.CENTER);
      return;
    }
    const canCancel=player&&active!==null&&release!=="draining",left=canCancel?-48:0;
    addShopButton(root,{name:"WorldCheckoutRelease",box:{x:left,y:-22,width:canCancel?202:width-26,height:40},text:release==="draining"?"正在安全交接":active?"本单完成后离岗":"离开收银台",fontSize:17,tone:"wood",disabled:!player||release==="draining",onClick:()=>this.releaseWorldCheckout(r)});
    if(canCancel&&active)addShopButton(root,{name:"WorldCheckoutCancel",box:{x:109,y:-22,width:100,height:40},text:this.worldCancelOrderId===active.orderId?"确认取消":"取消本单",fontSize:15,tone:"ghost",onClick:()=>{
      this.managementInputGuard=true;const now=r.checkoutService.getActive();
      if(r.checkoutService.getOperatorId()!=="player"||r.checkoutService.getReleaseState()==="draining"||now?.orderId!==active.orderId){this.worldCancelOrderId=null;this.syncManualWorkPresentation();return;}
      if(this.worldCancelOrderId!==active.orderId){this.worldCancelOrderId=active.orderId;this.syncManualWorkPresentation();return;}
      this.worldCancelOrderId=null;if(r.manualWork?.cancelCheckout()){this.clearInput();this.debugView?.showMessage("已取消本单并离岗");this.autoSaveIfSafe(true);}this.syncManualWorkPresentation();
    }});
  }

  private releaseWorldCheckout(r:GameRuntime):void{
    this.managementInputGuard=true;this.worldCancelOrderId=null;
    if(r.checkoutService.getOperatorId()==="player"&&r.checkoutService.getReleaseState()!=="draining"&&r.manualWork?.requestCheckoutRelease()){
      this.clearInput();this.debugView?.showMessage(r.checkoutService.getOperatorId()==="player"?"当前交易结束后离岗":"已离开收银台");this.autoSaveIfSafe(true);
    }
    this.syncManualWorkPresentation();
  }

  private enterWorldCheckout(r:GameRuntime):void{
    if(!r.manualWork)return;
    this.clearInput();this.hideCustomerIntent();this.fractionalMilliseconds=0;
    if(r.manualWork.scheduler?.exportSnapshot().pendingPlayerRequest){
      this.debugView?.showMessage("等待接班，请留在收银台。");return;
    }
    const ok=r.manualWork.enterCheckout(),pending=!!r.manualWork.scheduler?.exportSnapshot().pendingPlayerRequest;
    if(!ok&&!pending)this.debugView?.showMessage("请站到实际收银台空位，当前无法收银。");
    else if(pending)this.debugView?.showMessage("已申请接班 · 等待当前工作完成");
    this.refreshHud();this.autoSaveIfSafe(true);
  }

  public getWorldCheckoutDebugState(){return this.runtime?.checkoutDevices?{panelVisible:this.worldCheckoutPanel?.activeInHierarchy??false,shopModal:this.shopUi?.getActiveModal()??null,confirmOrderId:this.worldCancelOrderId,owner:this.runtime.checkoutService.getOperatorId(),release:this.runtime.checkoutService.getReleaseState(),pending:this.runtime.manualWork?.scheduler?.exportSnapshot().pendingPlayerRequest??null}:null;}

  private refreshHud(): void {
    const runtime = this.runtime;
    const debugView = this.debugView;
    if (runtime === null || debugView === null) {
      return;
    }
    debugView.setShopOperationState(runtime.shopOperation.getState());
    if(runtime.config.getDailyOperationsMode())debugView.setDailyControlsVisible(runtime.navigation.getCurrentRegion().id==="scene_shop"&&!this.shopUi?.isOpen()&&!this.saveMenuView?.isOpen()&&!this.shopOperationModal&&!this.isManagementPanelOpen()&&!this.exteriorEditor?.isOpen);
    if (runtime.session.isPaused()) {
      debugView.setInteractionPrompt(null);
    } else {
      const candidate = runtime.navigation.getNearbyInteraction();
      // TASK-012B：真实门用门边小上下文提示 + 门高亮，不再叠屏幕中央大号 [E] 前往…。
      const region = runtime.navigation.getCurrentRegion();
      const doors = ((region as unknown as { doors?: readonly { id: string; enabled?: boolean }[] }).doors ?? []);
      const isDoor = candidate !== null && doors.some((door) => door.id === candidate.target.id && door.enabled !== false);
      const work = runtime.manualWork?.playerWork.getView();
      const pending=!!runtime.manualWork?.scheduler?.exportSnapshot().pendingPlayerRequest;
      const prompt = pending || work && (work.phase === "loading" || work.phase === "shelving") ? null
        : work?.phase === "carrying" ? (candidate?.target.type === "shelf" ? "目标货架旁上架" : null)
        : runtime.manualWork && runtime.checkoutService.getOperatorId() === "player" ? "安全离岗"
        : candidate === null || isDoor ? null
        : runtime.manualWork && candidate.target.type === "storage" ? "选择装箱计划"
        : runtime.manualWork && candidate.target.type === "checkout" ? (runtime.checkoutDevices?"开始现场收银":"收银台工作")
        : getInteractionPrompt(candidate.target);
      debugView.setInteractionPrompt(prompt);
    }
    this.syncTownPresentation();
    this.syncManualWorkPresentation();
    debugView.setGuidance(this.shopUi?.isOpen() || this.shopOperationModal !== null || this.isManagementPanelOpen() ? "" : this.shopUi?.getGuidance(runtime.navigation.getCurrentRegion().id) ?? "");
    this.customerDebugView?.refresh(runtime.customerSimulation);
    const events = runtime.worldEvents;
    const drinks = events.getCategoryDemandMultiplierBps("category_drinks");
    this.eventBanner?.refresh(events.getActiveEventViews().map(event => {
      const affectsDrinks = events.getDefinition(event.eventId)?.effects.some(effect =>
        effect.type === "category_demand_multiplier" && effect.targetId === "category_drinks");
      return affectsDrinks ? { ...event, name: event.name + " 饮料需求×" + drinks / 10000 } : event;
    }));

    const shopRegionId = runtime.config.getCustomerRoute(runtime.economy.shopId).regionId;
    const inConsultShop = runtime.navigation.getCurrentRegion().id === shopRegionId;
    const employee=this.getControlEmployee(runtime), employeeVisible=!runtime.config.getContentVersion().endsWith(FIRST_SALE)&&inConsultShop&&!this.isManagementPanelOpen();
    if(employee&&runtime.manualWork?.scheduler){
      const roleText={cashier:"收银",restock:"补货",consultation:"咨询",idle:"待命",cook:"制作"} as const;
      const policy=runtime.employeeRoster?.getPolicy(employee.definition.id),actual=employee.getPresentationState();
      const e=actual.endurance,actualText=e?.phase==="resting_here"?"休息 "+Math.floor(e.staminaBps/100)+"%":e?.phase==="draining"?"交接后休息":roleText[actual.task];
      this.employeeControlView?.refreshScheduled("主："+roleText[policy?.orderedRoles[0]??"idle"]+" · 实："+actualText+" ▾",employeeVisible);
    }else if(employee)this.employeeControlView?.refresh({...employee.getPresentationState(), trust:employee.getTrust(),
      leave:Math.max(0,employee.getLeaveUntil()-employee.getLastProcessedMinute())},employeeVisible);
    else if(runtime.employeeRoster?.isSoloRoster())this.employeeControlView?.refreshSoloEmpty(employeeVisible);
    else this.employeeControlView?.refresh(undefined,false);
    debugView.refresh();
  }

  private handleInteract(): void {
    const runtime = this.runtime;
    if (runtime === null || runtime.session.isPaused()) {
      return;
    }
    const candidate = runtime.navigation.getNearbyInteraction();
    if(runtime.manualWork){
      const work=runtime.manualWork.playerWork.getView();
      if(work.phase==="loading"||work.phase==="shelving"){this.debugView?.showMessage("工作正在进行");return;}
      if(work.phase==="carrying"){const r=runtime.manualWork.beginShelving();this.clearInput();this.debugView?.showMessage(r.ok?"正在上架…":manualBlockedText(r.reason));this.autoSaveIfSafe(true);return;}
      if(runtime.checkoutService.getOperatorId()==="player"){if(runtime.checkoutDevices)this.releaseWorldCheckout(runtime);else{runtime.manualWork.requestCheckoutRelease();this.debugView?.showMessage("当前交易结束后离岗");}return;}
      if(runtime.checkoutDevices&&runtime.manualWork.scheduler?.exportSnapshot().pendingPlayerRequest&&runtime.manualWork.atCheckout()){this.debugView?.showMessage("等待接班，请留在收银台。");return;}
    }
    if (candidate === null) {
      const position=runtime.navigation.getLocationSnapshot().position;
      const pending=runtime.consultationService.getPending().filter(r=>runtime.consultationService.canAnswerAt(r.requestId,position,runtime.storeLayout));
      if(pending[0]&&this.answerCustomerConsultation(pending[0].customerId,pending[0].requestId,true))return;
      this.debugView?.showMessage(runtime.navigation.getCurrentRegion().id === "scene_market"
        ? "摊位仅展示，请到市场中央的批发柜台进货。" : "附近没有可交互目标。");
      return;
    }
    const target = candidate.target;
    this.hideCustomerIntent();
    if (target.type === "scene_exit") {
      if(runtime.manualWork&&!runtime.manualWork.canExitStore()){this.debugView?.showMessage("请先完成或取消当前工作");return;}
      this.emitSpecialAudio("door.enter");
      this.debugView?.showMessage(`正在前往${target.displayName}…`);
      // 切场景前先记住 UI 序号高水位（新场景的 ShopUiController 会从 runtime 恢复）。
      this.rememberUiSequences();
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
    this.hideCustomerIntent();
    let opened = false;
    if (target.type === "supplier") opened = ui.openPurchase(target.id);
    else if (target.type === "storage") opened = ui.openInventory();
    else if (target.type === "shelf") opened = ui.openShelf(target.id);
    else if (target.type === "checkout") {
      const r=this.runtime;
      if(r?.checkoutDevices){this.enterWorldCheckout(r);return;}
      opened = ui.openCheckout();
    }
    if (!opened) {
      this.emitSpecialAudio("ui.blocked");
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

  // ---------------------------------------------------------------------------
  // TASK-014A/B/C：音频（只作为表现层订阅者；失败静默，不改业务/存档/随机）
  // ---------------------------------------------------------------------------

  private ensureAudioManager(): AudioManager | null {
    if (this.audioManager === null) {
      this.audioManager = getSharedAudioManager();
    }
    try {
      this.audioManager.attach();
    } catch (error: unknown) {
      console.warn("[Audio] 音频管理器初始化失败（静默继续）", error);
    }
    return this.audioManager;
  }

  /** 普通音频事件（不抑制同动作的 ShopView 通用点击音）。 */
  private emitAudioEvent(event: AudioEventName): void {
    try { this.audioManager?.playEvent(event); } catch { /* 表现失败不影响游戏 */ }
  }

  /** 专用/关键事件：记录时刻，ShopView onChanged 随后不再叠普通 ui.click。 */
  private emitSpecialAudio(event: AudioEventName): void {
    this.lastSpecialAudioAt = Date.now();
    this.emitAudioEvent(event);
  }

  private toggleAudioEnabled(): void {
    const audio = this.audioManager;
    if (audio === null) return;
    const wasEnabled = audio.getSettings().enabled;
    if (wasEnabled) {
      audio.playEvent("ui.cancel");
      audio.setEnabled(false);
    } else {
      audio.setEnabled(true);
      audio.playEvent("ui.confirm");
    }
    this.debugView?.setSoundEnabled(audio.getSettings().enabled);
    this.debugView?.refresh();
  }

  /** 只读音频调试状态（H5 证据/验收读取，不写状态）。 */
  /** TASK-015A/B/C：只读移动/动画/镜头 trace，H5 手感验收采样用；不写存档、不消费随机。 */
  public getPlayerMotionDebugState(): unknown {
    const runtime = this.runtime;
    if (runtime === null) return null;
    const motion = runtime.navigation.getPlayerMotionState();
    const controlMotion = runtime.navigation.getPlayerControlMotionState();
    const location = runtime.navigation.getLocationSnapshot();
    const render = runtime.navigation.getPlayerRenderSnapshot();
    const intent = this.playerInput?.getMoveIntent() ?? { x: 0, y: 0 };
    const animation = this.worldView?.getPlayerAnimationDebugState?.() ?? null;
    const camera = this.cameraController?.getDebugState() ?? null;
    const speed = Math.hypot(controlMotion.velocity.x, controlMotion.velocity.y);
    // TASK-015H：animationState 由实际运动子步/碰撞得到的 locomotion 派生；零子步帧保留 moving/braking，
    // 不再仅凭单渲染帧位移判断（旧口径会把 0 子步误报为 idle）。
    const animationState = motion.locomotion === "moving"
      ? (speed < runtime.navigation.getMoveSpeed() * 0.9 ? "starting" : "walking")
      : motion.locomotion === "braking"
        ? "stopping"
        : motion.locomotion;
    return {
      timestamp: Date.now(),
      inputX: intent.x,
      inputY: intent.y,
      inputMagnitude: Math.min(1, Math.hypot(intent.x, intent.y)),
      targetVelocity: motion.targetVelocity,
      actualVelocity: motion.velocity,
      controlSpace: controlMotion.space,
      controlVelocity: controlMotion.velocity,
      controlTargetVelocity: controlMotion.targetVelocity,
      resolvedInputMagnitude: controlMotion.inputMagnitude,
      stepDistanceUnit: controlMotion.space === "shop-iso" ? "control" : "ground",
      playerPosition: location.position,
      facing: location.facing,
      movedX: motion.movedX,
      movedY: motion.movedY,
      actualDisplacement: Math.hypot(motion.movedX, motion.movedY),
      blocked: motion.blocked,
      collisionNormal: motion.collisionNormal,
      substeps: motion.substeps,
      locomotion: motion.locomotion,
      stepDistance: motion.stepDistance,
      renderPosition: render.position,
      renderAlpha: render.alpha,
      presentationReset: render.presentationReset,
      animationState,
      animationFrame: animation === null ? null : animation.frameIndex,
      animationRow: animation === null ? null : animation.row,
      animationColumn: animation === null ? null : animation.column,
      animationMoving: animation === null ? null : animation.moving,
      animationPhaseCycles: animation === null ? null : (animation.phaseCycles ?? null),
      footContact: this.worldView?.getPlayerFootContactDebugState?.() ?? null,
      cameraCenter: camera === null ? null : (camera as { center?: unknown }).center ?? null,
      cameraMode: camera === null ? null : (camera as { mode?: unknown }).mode ?? null,
      regionId: runtime.navigation.getCurrentRegion().id,
    };
  }

  public getCameraDebugState(): unknown {
    return this.cameraController?.getDebugState() ?? null;
  }

  /** TASK-015D：营业状态/排空计数/输入模式只读诊断（H5 验收用；不写存档）。 */
  public getShopOperationDebugState(): unknown {
    const runtime = this.runtime;
    if (runtime === null) return null;
    return {
      state: runtime.shopOperation.getState(),
      drain: runtime.getShopDrainState(),
      interactionMode: this.interactionMode,
      editorOpen: this.exteriorEditor?.isOpen === true,
      editorMode: this.exteriorEditor?.getMode?.() ?? null,
      paused: runtime.session.isPaused(),
      pauseReasons: runtime.session.getPauseCount(),
      pendingOpenEditorAfterClose: this.pendingOpenEditorAfterClose,
      operationModalOpen: this.shopOperationModal !== null,
    };
  }

  public getManagementDebugState():unknown {
    const runtime=this.runtime;
    if(runtime===null)return null;
    return {panel:this.employeeProcurementPanel!==null?"procurement":this.employeeManagementView!==null?"employees":this.storeEnvironmentPanel!==null?"environment":this.preparedFoodPanel!==null?"food":null,
      paused:runtime.session.isPaused(),extraEmployeeViews:Array.from(this.additionalEmployeeWorldViews.keys()),
      environment:runtime.storeEnvironment?.getView()??null,employeeContracts:runtime.employment?.getContracts()??[],
      workers:runtime.getEmployeeAutomations().map(w=>({id:w.definition.id,work:w.getPresentationState()})),soloStart:runtime.employeeRoster?.isSoloRoster()??false,legacyActor:runtime.legacyEmployeeAutomation?.definition.id??null,actorViewIds:Array.from(this.additionalEmployeeWorldViews.keys()),scheduledWork:runtime.manualWork?.scheduler?.exportSnapshot()??null,enduranceEnabled:runtime.employment?.hasEndurance()??false,procurement:runtime.procurement?.getOrders()??null,
      storeMusicFactor:this.audioManager?.getStoreMusicOverride()??null,preparedFood:runtime.preparedFood?.exportSnapshot()??null,foodSpace:runtime.foodBridge?{stations:runtime.foodBridge.getSpace().stations,seats:runtime.foodBridge.getSpace().seats,workers:runtime.employeeRoster?.getFoodWorkerOffers()}:null};
  }

  public getAudioDebugState(): ReturnType<AudioManager["getDebugState"]> | null {
    return this.audioManager?.getDebugState() ?? null;
  }

  /** TASK-011B/C/D/012E：只读布局/路线/增益调试状态（H5 证据读取，不写状态）。 */
  public getStoreLayoutDebugState(): unknown {
    const runtime = this.runtime;
    if (runtime === null) return null;
    const layout = runtime.storeLayout;
    const effects = runtime.storeLayoutEffects;
    const region = runtime.navigation.getCurrentRegion();
    const route = runtime.customerSimulation.getRoute();
    const shop = runtime.config.getShop(runtime.economy.shopId);
    const effectivePrices: unknown[] = [];
    for (const shelfId of shop.shelfContainerIds) {
      for (const item of runtime.config.getItems()) {
        if (runtime.economy.getInventoryRecord(shelfId, item.id) === null) continue;
        const base = runtime.economy.getRetailPrice(item.id);
        effectivePrices.push({
          itemId: item.id,
          shelfContainerId: shelfId,
          basePriceCents: base,
          effectivePriceCents: effects.effectivePriceCents(shelfId, item.id, base, { minCents: shop.retailPriceMinCents, maxCents: shop.retailPriceMaxCents }),
          bonuses: effects.resolveInterior(shelfId, item.id),
        });
      }
    }
    return {
      committed: layout.exportSnapshot(),
      renderable: layout.getRenderableSnapshot(),
      renderableIssues: layout.getRenderableIssues().map((issue) => ({ code: issue.code, message: issue.message, instanceId: issue.instanceId })),
      accessibility: layout.getInteriorAccessibilityReport(),
      exteriorEffects: effects.resolveExterior(),
      interiorDescriptions: effects.describeInteriorEffects(),
      effectivePrices,
      shopRegion: {
        obstacleCount: region.obstacles.length,
        shelfObstacles: region.obstacles.filter((item) => item.kind === "shelf").map((item) => ({ id: item.id, x: item.x, y: item.y, width: item.width, height: item.height, displayName: item.displayName })),
        shelfInteractions: region.interactions.filter((item) => item.type === "shelf").map((item) => ({ id: item.id, x: item.position.x, y: item.position.y, radius: item.interactionRadius })),
        storageInteraction: region.interactions.find((item) => item.type === "storage") ?? null,
        checkoutInteraction: region.interactions.find((item) => item.type === "checkout") ?? null,
      },
      route: {
        pointCount: route.points.length,
        edgeCount: route.edges.length,
        entrancePointId: route.entrancePointId,
        exitPointId: route.exitPointId,
        waitingPointIds: route.waitingPointIds,
        queuePointIds: route.queuePointIds,
        shelfAccessPoints: route.shelfAccessPoints,
        canonicalPoints: route.points.filter((point) => !point.id.startsWith("nav_")).map((point) => ({ id: point.id, x: point.position.x, y: point.position.y })),
      },
      customers: runtime.customerSimulation.getActiveCustomers().map((customer) => ({
        id: customer.id,
        status: customer.status,
        orderId: customer.orderId,
        pathHead: customer.journey.path[0] ?? null,
        pathTail: customer.journey.path[customer.journey.path.length - 1] ?? null,
        position: runtime.customerSimulation.getCustomerLocation(customer.id),
      })),
      player: runtime.navigation.getLocationSnapshot(),
    };
  }

  /** 当前装修面板只读调试状态（含模式/选中/预览/问题）；未打开时 null。 */
  public getStoreEditorDebugState(): unknown {
    return this.exteriorEditor?.getDebugState() ?? null;
  }

  // ---------------------------------------------------------------------------
  // TASK-012D：店面改造（外部基础自定义）
  // ---------------------------------------------------------------------------

  // ---------------------------------------------------------------------------
  // TASK-015D：营业状态 HUD 入口 / 非暂停装修
  // ---------------------------------------------------------------------------
  private handleShopExteriorRequest(): void {
    const runtime = this.runtime;
    if (runtime === null || this.exteriorEditor !== null || this.isManagementPanelOpen()) return;
    if (runtime.shopOperation.isOpen()) {
      this.openShopEditBlockedChoice();
      return;
    }
    if (runtime.shopOperation.isClosing()) {
      const drain = runtime.getShopDrainState();
      this.debugView?.showMessage(`正在打烊：还有 ${drain.activeCustomers} 位顾客、${drain.queueLength} 位排队；全部正常离店后可装修。`);
      this.openShopOperationMenu();
      return;
    }
    this.openShopExteriorEditor();
  }

  private checkConversation(rt: GameRuntime):void {
    const now=rt.getOperatingMinute();
    const actors=rt.getEmployeeAutomations().filter(staff=>rt.employment?.getContract(staff.definition.id)?.status!=="resigned");
    if(!actors.length)return;
    if(this.meeting<0) this.meeting=now;
    const scheduler=rt.manualWork?.scheduler;
    if(!this.stories || this.sceneTransitionPending || this.employeeProcurementPanel!==null || !rt.shopOperation.isOpen() ||
      now<this.retryStoryAt || rt.checkoutService.getActive() || rt.session.isPaused() || scheduler?.exportSnapshot().pendingPlayerRequest) return;
    const stories=this.stories;
    const selected=actors.filter(staff=>staff.isOnDuty()&&!rt.preparedFood?.getWorkerAssignment(staff.definition.id)&&
      (!scheduler||(staff.getTask()==="idle"&&!scheduler.getActiveClaim(staff.definition.id)))&&
      (!rt.employment?.hasEndurance()||rt.employeeRoster?.getEndurance(staff.definition.id)?.phase==="available")).map(staff=>({
      staff,scene:rt.worldEvents.nextConversation(stories,staff.getHistory(),rt.navigation.getCurrentRegion().id,
        staff.definition.id,staff.isOnDuty(),this.meeting,rt.employment?.getEmployeeFacts(staff.definition.id))
    })).find(item=>item.scene!==null);
    if(!selected||!selected.scene)return;
    const {staff,scene}=selected;
    const modal=this.openShopOperationModal(staff.definition.displayName,410);
    if(!modal)return;
    this.retryStoryAt=now+10;
    const center=Label.HorizontalAlign.CENTER;
    modal.addLabel("StoryLine",scene.text,21,0,74,570,96,undefined,center,true);
    const wageFacts=rt.employment?.getEmployeeFacts(staff.definition.id);
    modal.addLabel("Bond","剧情信任 "+staff.getTrust()+(wageFacts?"  /  薪资信任 "+wageFacts.trust:"")+"    ·    对话中时间暂停",16,0,6,560,26,undefined,center);
    const width=Math.min(270,578/scene.options.length);
    scene.options.forEach((option,index)=>{
      const x=(index-(scene.options.length-1)/2)*width;
      const delta=option.trust>0?"+"+option.trust:String(option.trust);
      const outcome="信任 "+delta+"  ·  "+(option.leave?"离岗 "+option.leave+" 分钟":"继续值班");
      modal.addLabel("Effect"+index,outcome,15,x,-104,width-4,30,undefined,center);
      modal.addButton({text:option.label,x,y:-55,width:width-12,height:52,fontSize:scene.options.length===3?16:19,onClick:()=>{
        if(this.shopOperationModal!==modal)return;
        if(scheduler&&(staff.getTask()!=="idle"||scheduler.getActiveClaim(staff.definition.id)||
          rt.employment?.hasEndurance()&&rt.employeeRoster?.getEndurance(staff.definition.id)?.phase!=="available")){
          this.closeShopOperationMenu();this.debugView?.showMessage("店员正在工作，稍后再聊。");return;
        }
        staff.answer(scene,option);
        this.retryStoryAt=0;
        this.closeShopOperationMenu();
        this.autoSaveIfSafe(true);
        this.debugView?.showMessage("信任 "+staff.getTrust()+
          (option.leave?" · 离岗 "+option.leave+" 分钟，收银需接手":"，店员继续值班"));
      }});
    });
    modal.addLabel("Defer","关闭可稍后回答，10 分钟后再询问",14,0,-148,540,24,undefined,center);
  }

  private closeShopOperationMenu(): void {
    this.shopOperationModal?.destroy();
    this.shopOperationModal = null;
    if (this.shopOperationPauseToken !== null && this.runtime !== null) {
      this.runtime.session.releasePause(this.shopOperationPauseToken);
      this.shopOperationPauseToken = null;
    }
    this.debugView?.setShopOperationState(this.runtime?.shopOperation.getState() ?? "open");
    this.refreshHud();
  }

  private openShopOperationModal(title: string, height = 430): ModalController | null {
    const runtime = this.runtime;
    if (runtime === null || this.shopOperationModal !== null || this.isManagementPanelOpen()) return null;
    if (this.exteriorEditor?.isOpen === true || this.saveMenuView?.isOpen() === true || this.shopUi?.isOpen() === true) return null;
    this.hideCustomerIntent();
    this.rememberUiSequences();
    this.shopOperationPauseToken = runtime.session.acquirePause("shop-operation-menu");
    const modal = new ModalController(this.node, this.getViewportSize(), title, () => this.closeShopOperationMenu(), undefined, { width: 660, height });
    this.shopOperationModal = modal;
    return modal;
  }

  private requestShopClosing(openEditorAfter: boolean): void {
    const runtime = this.runtime;
    if (runtime === null) return;
    this.closeShopOperationMenu();
    if (!runtime.requestShopClosing()) {
      this.debugView?.showMessage("当前状态不能打烊。");
      return;
    }
    this.pendingOpenEditorAfterClose = openEditorAfter;
    this.debugView?.showMessage(openEditorAfter
      ? "打烊中，顾客离店后自动装修。"
      : "已停止接客，等待顾客离店。");
    this.refreshHud();
  }

  private cancelShopClosing(): void {
    const runtime = this.runtime;
    if (runtime === null) return;
    this.closeShopOperationMenu();
    this.pendingOpenEditorAfterClose = false;
    if (runtime.cancelShopClosing()) this.debugView?.showMessage("已取消打烊，恢复营业。");
    this.refreshHud();
  }

  private reopenShop(): void {
    const runtime = this.runtime;
    if (runtime === null) return;
    this.closeShopOperationMenu();
    if (runtime.reopenShop()) this.debugView?.showMessage("已开门营业。");
    this.refreshHud();
  }

  private openShopEditBlockedChoice(): void {
    const modal = this.openShopOperationModal("营业管理", 380);
    if (modal === null) return;
    const w = modal.width;
    modal.addLabel("ShopOpBlockedText", "装修前需先打烊。\n顾客离店后自动进入装修。", 18, 0, 70, w - 60, 110, undefined, Label.HorizontalAlign.CENTER, true);
    modal.addButton({ text: "打烊后装修", x: -150, y: -90, width: 230, height: 48, onClick: () => { this.pendingOpenEditorAfterClose = true; this.requestShopClosing(true); } });
    modal.addButton({ text: "继续营业", x: 150, y: -90, width: 230, height: 48, onClick: () => { this.closeShopOperationMenu(); this.debugView?.showMessage("继续营业。"); } });
  }

  private isManagementPanelOpen():boolean {
    return this.jobCard!==null||this.employeeManagementView!==null||this.storeEnvironmentPanel!==null||this.preparedFoodPanel!==null||this.restChairPanel!==null||this.dailySleepPanel!==null||this.employeeProcurementPanel!==null;
  }

  private openManagementPanel(kind:"employees"|"environment"|"food",openPolicy=false):void {
    const runtime=this.runtime;
    if(runtime===null||runtime.navigation.getCurrentRegion().id!=="scene_shop"||this.isManagementPanelOpen()||
      this.exteriorEditor?.isOpen===true||this.saveMenuView?.isOpen()===true||this.shopUi?.isOpen()===true)return;
    const roster=runtime.employeeRoster,employment=runtime.employment,environment=runtime.storeEnvironment;
    if(kind==="food"&&isControlledBackroom(runtime.storeLayout.getDefinition())){this.debugView?.showMessage("后仓原型暂不开放热食与餐区");return;}
    if((kind==="employees"&&(roster===undefined||employment===undefined))||(kind==="environment"&&environment===undefined)||(kind==="food"&&(!runtime.preparedFood||!runtime.foodBridge)))return;
    if(this.shopOperationModal!==null)this.closeShopOperationMenu();
    this.hideCustomerIntent();
    this.clearInput();this.cameraHeldKeys.clear();this.cameraDrag=null;this.fractionalMilliseconds=0;
    this.managementPauseToken=runtime.session.acquirePause("store-management-panel");
    const onClose=()=>this.closeManagementPanel(true);
    try {
      if(kind==="employees"&&roster!==undefined&&employment!==undefined){
        this.employeeManagementView=new EmployeeManagementView(this.node,this.getViewportSize(),employment,{
          quickJobs:runtime.config.getContentVersion().endsWith(FIRST_SALE),
          soloStart:roster.isSoloRoster(),
          scheduled:!!runtime.manualWork?.scheduler,
          endurance:runtime.employment?.hasEndurance()??false,
          restFacilityMode:isControlledBackroomRest(runtime.storeLayout.getDefinition())||isFlexibleBackroom(runtime.storeLayout.getDefinition()),
          visualCards:!!runtime.config.getDailyOperationsMode(),
          extraStaffAction:runtime.procurement?id=>({label:runtime.procurement!.activeFor(id)?"采购订单":"委派采购",enabled:true,invoke:()=>{this.closeManagementPanel(true);this.openEmployeeProcurementPanel(id);}}):undefined,
          getEndurance:id=>roster.getEndurance(id),
          getEnduranceProfile:id=>roster.getEnduranceProfile(id),
          getPolicy:id=>roster.getPolicy(id),
          setPolicy:(id,roles)=>roster.setPolicy(id,roles),
          isDraining:id=>runtime.manualWork?.scheduler?.getActiveClaim(id)?.phase==="draining",
          getWork:id=>roster.getWork(id),
          canRecruit:candidate=>roster.canRecruit(candidate),
          recruit:(candidate,wage)=>{const ok=roster.hire(candidate,wage);if(ok)this.syncManagementWorld(runtime);return ok;},
          canSetResting:(id,resting)=>roster.canSetResting(id,resting),
          setResting:(id,resting)=>{const ok=roster.setResting(id,resting);if(ok)this.syncManagementWorld(runtime);return ok;},
          canAssign:(id,role)=>roster.canAssign(id,role),
          assign:(id,role)=>{const ok=roster.assign(id,role);if(ok)this.syncManagementWorld(runtime);return ok;},
          canConfirmDeparture:id=>roster.canConfirmDeparture(id),
          confirmDeparture:id=>{const ok=roster.confirmDeparture(id);if(ok)this.syncManagementWorld(runtime);return ok;},
        },onClose,openPolicy);
      }else if(kind==="environment"&&environment!==undefined){
        this.storeEnvironmentPanel=new StoreEnvironmentPanel(this.node,this.getViewportSize(),environment,onClose,()=>this.syncTownPresentation());
      }else if(kind==="food"&&runtime.preparedFood&&runtime.foodBridge){
        this.preparedFoodPanel=new PreparedFoodManagementView(this.node,this.getViewportSize(),runtime.preparedFood,runtime.economy,runtime.config,runtime.foodBridge.spatial,runtime.session.getTime().dayIndex,onClose,{openDecoration:()=>{this.closeManagementPanel(true);this.handleShopExteriorRequest();},openEmployees:()=>{this.closeManagementPanel(true);this.openManagementPanel("employees");}});
      }
      this.debugView?.setWorldControlsVisible(false);
      this.refreshHud();
    }catch(error){
      this.closeManagementPanel(true);
      console.error("[Management] open failed",error);
    }
  }

  private openEmployeeProcurementPanel(initialEmployeeId?:string):void{
    const r=this.runtime,service=r?.procurement;
    if(!r||!service||r.navigation.getCurrentRegion().id!=="scene_shop"||r.session.isPaused()||this.isManagementPanelOpen()||this.shopUi?.isOpen()||this.exteriorEditor?.isOpen||this.saveMenuView?.isOpen())return;
    const shop=r.config.getPrimaryShop();
    const reason=(code:string|null|undefined):string=>{
      const labels:Record<string,string>={invalid_request:"请选商品并确认预算",supplier_closed:"供应商暂停供货",item_unavailable:"商品暂未解锁或缺设备",invalid_item:"商品不可采购",invalid_quantity:"采购数量无效",budget_exceeded:"实际报价超过预算",insufficient_funds:"现有资金不足",warehouse_full:"仓库容量不足",employee_unavailable:"员工目前不可外出",insufficient_endurance:"体力不足以完成往返",shift_too_short:"剩余班次不足，请明早派单",route_blocked:"前往市场的路径被阻挡",procurement_busy:"另一采购订单仍在执行",request_id_conflict:"请刷新订单后重试",cancelled:"已取消，未支付货款",shift_or_endurance:"班次/体力不足，安全返店"};
      return code?(labels[code]??"采购未完成，请检查订单状态"):"";
    };
    const terminal=(phase:ProcurementPhase)=>["completed","failed","cancelled"].includes(phase);
    const getWorkers=()=>r.getEmployeeAutomations().filter(w=>r.employment?.getContract(w.definition.id)?.status!=="resigned");
    const itemQuantity=(container:string,id:string)=>r.economy.getContainerRecords(container).find(x=>x.itemId===id)?.quantity??0;
    this.hideCustomerIntent();this.clearInput();this.cameraHeldKeys.clear();this.cameraDrag=null;this.fractionalMilliseconds=0;
    this.employeeProcurementPanel=new EmployeeProcurementView(this.node,this.getViewportSize(),{
      getEmployees:()=>getWorkers().map(w=>{const p=w.getPresentationState();return {id:w.definition.id,name:w.definition.displayName,status:p.procurement?.statusLabel??(p.onDuty?(p.work?.statusLabel??"在岗"):"未上班")};}),
      getSuppliers:()=>r.config.getSuppliers().filter(s=>s.id==="supplier_market").map(s=>({id:s.id,name:s.name})),
      getProducts:supplierId=>r.config.getSupplier(supplierId).itemIds.map(id=>r.config.getItem(id)).filter(i=>i.unlockShopLevel<=r.economy.getShopLevel()&&i.requiredEquipmentIds.every(e=>r.economy.getEquipmentIds().includes(e))).map(i=>({itemId:i.id,name:i.name,unit:i.unit,unitPriceCents:i.basePurchasePriceCents,warehouseQuantity:itemQuantity(shop.warehouseContainerId,i.id),shelfQuantity:shop.shelfContainerIds.reduce((sum,c)=>sum+itemQuantity(c,i.id),0)})),
      getQuote:(employeeId,supplierId,lines,budgetCents)=>{
        const q=service.quote(employeeId,supplierId,lines,budgetCents),busy=service.getOrders().some(o=>!terminal(o.phase));
        return {valid:q.ok&&!busy,reasons:busy?["已有采购订单正在执行"]:q.reason?[reason(q.reason)]:[],estimatedCostCents:q.estimatedCents,quantity:q.quantity,walletCents:q.walletCents,warehouseRemaining:q.warehouseRemaining,warehouseCapacity:r.economy.getContainerCapacity(shop.warehouseContainerId),estimatedMinutes:q.estimatedMinutes,estimatedEnduranceUnits:q.estimatedUnits,waitingForHandover:!!r.manualWork?.scheduler?.getActiveClaim(employeeId)};
      },
      request:input=>{const result=service.request(input);if(result.ok){this.autoSaveIfSafe(true);this.syncManagementWorld(r);}return {ok:result.ok,message:result.ok?"已派单，员工交接后出发":reason(result.reason)};},
      cancel:orderId=>{const ok=service.cancel(orderId);if(ok)this.autoSaveIfSafe(true);return {ok,message:ok?"已申请取消，员工将安全返店":"订单已结束或无法取消"};},
      getOrders:()=>service.getOrders().map(o=>({orderId:o.orderId,requestId:o.requestId,employeeId:o.employeeId,supplierId:o.supplierId,phase:o.phase,lines:o.lines,budgetCents:o.budgetCents,estimatedCostCents:o.quoteCents,actualCostCents:o.actualCostCents,actualReceivedQuantity:o.phase==="completed"?o.lines.reduce((sum,l)=>sum+l.quantity,0):null,cancelAllowed:!terminal(o.phase)&&!o.cancelRequested,cancelRequested:o.cancelRequested,statusReason:reason(o.reason)||null,remainingMinutes:terminal(o.phase)?null:service.presentationFor(o.employeeId)?.remainingMinutes??null,elapsedMinutes:o.activeMinutes})),
    },()=>this.closeManagementPanel(true),initialEmployeeId);
    this.debugView?.setWorldControlsVisible(false);this.refreshHud();
  }

  private getControlEmployee(runtime:GameRuntime){
    return runtime.legacyEmployeeAutomation??runtime.getEmployeeAutomations().find(w=>runtime.employment?.getContract(w.definition.id)?.status!=="resigned")??null;
  }

  private syncManagementWorld(runtime:GameRuntime):void{
    if(runtime.legacyEmployeeAutomation)this.employeeWorldView?.sync(runtime.legacyEmployeeAutomation.getPresentationState(),0);
    this.syncAdditionalEmployeeWorldViews(runtime,0);
  }

  private closeManagementPanel(refresh:boolean):void{
    const wasOpen=this.isManagementPanelOpen()||this.managementPauseToken!==null;
    this.jobCard?.destroy();this.jobCard=null;
    this.employeeManagementView?.destroy();this.employeeManagementView=null;
    this.storeEnvironmentPanel?.destroy();this.storeEnvironmentPanel=null;
    this.preparedFoodPanel?.destroy();this.preparedFoodPanel=null;
    this.restChairPanel?.destroy();this.restChairPanel=null;
    this.dailySleepPanel?.destroy();this.dailySleepPanel=null;
    this.employeeProcurementPanel?.destroy();this.employeeProcurementPanel=null;
    const runtime=this.runtime;
    if(this.managementPauseToken!==null&&runtime!==null)runtime.session.releasePause(this.managementPauseToken);
    this.managementPauseToken=null;
    if(!wasOpen)return;
    this.managementInputGuard=true;
    this.clearInput();this.cameraHeldKeys.clear();this.cameraDrag=null;this.fractionalMilliseconds=0;
    if(refresh&&runtime!==null){
      this.syncManagementWorld(runtime);
      this.debugView?.setWorldControlsVisible(true);
      this.rememberUiSequences();
      this.refreshHud();
      this.autoSaveIfSafe(true);
    }
  }

  private openShopOperationMenu(): void {
    const runtime = this.runtime;
    if (runtime === null || this.exteriorEditor?.isOpen === true) return;
    const state = runtime.shopOperation.getState();
    const drain = runtime.getShopDrainState();
    const daily=!!runtime.config.getDailyOperationsMode();
    const modal = this.openShopOperationModal(daily?"店铺管理":"营业管理", 430);
    if (modal === null) return;
    const open = state === "open";
    const closing = state === "closing";
    const status = open ? "营业中" : closing ? "打烊中" : "已打烊";
    const hint = open ? "打烊后不再接新客，店内顾客可继续结账" : closing
      ? "顾客离店、订单处理完后自动打烊" : "可自由进出，工资和租金照常计算";
    const tone = shopColor(open ? "mintStroke" : closing ? "goldText" : "mutedText");
    addShopBox(modal.bodyRoot, "OperationStatus", { x: 0, y: 76, width: 560, height: 118 }, { fill: shopColor("inkPanel") });
    modal.addLabel("ShopStatus", status, 21, -205, 96, 120, 32, tone, Label.HorizontalAlign.CENTER);
    modal.addLabel("ShopHint", hint, 16, 58, 96, 410, 28, shopColor("cream"), Label.HorizontalAlign.CENTER);
    const counters = [["店内", drain.activeCustomers], ["排队", drain.queueLength], ["预留", drain.reservedOrders],
      ["收银", drain.checkoutActive ? "忙" : "闲"], ["咨询", drain.pendingConsultations]];
    counters.forEach(([label, value], index) => {
      const x = (index - 2) * 108;
      addShopBox(modal.bodyRoot, "Counter", { x, y: 49, width: 100, height: 42 }, { fill: shopColor("inkRow") });
      modal.addLabel("Caption", String(label), 15, x - 18, 49, 42, 24, shopColor("mutedText"), Label.HorizontalAlign.CENTER);
      modal.addLabel("Value", String(value), 19, x + 23, 49, 44, 26, shopColor("warmWhite"), Label.HorizontalAlign.CENTER);
    });
    if(daily){
      modal.addLabel("DailyManagementHint","营业、打烊和睡觉由独立按钮操作",18,0,-30,560,34,shopColor("cream"),Label.HorizontalAlign.CENTER);
      if(isFlexibleBackroom(runtime.storeLayout.getDefinition())){
        modal.addButton({text:"装修",x:-210,y:-91,width:128,height:44,onClick:()=>{this.closeShopOperationMenu();this.handleShopExteriorRequest();}});
        modal.addButton({text:"后仓布局",x:-70,y:-91,width:128,height:44,onClick:()=>this.openFlexibleBackroomPanel()});
        modal.addButton({text:"委派采购",x:70,y:-91,width:128,height:44,onClick:()=>{this.closeShopOperationMenu();this.openEmployeeProcurementPanel();}});
        modal.addButton({text:"返回现场",x:210,y:-91,width:128,height:44,onClick:()=>this.closeShopOperationMenu()});
      }else if(runtime.procurement){
        modal.addButton({text:"装修",x:-190,y:-91,width:170,height:44,onClick:()=>{this.closeShopOperationMenu();this.handleShopExteriorRequest();}});
        modal.addButton({text:"委派采购",x:0,y:-91,width:170,height:44,onClick:()=>{this.closeShopOperationMenu();this.openEmployeeProcurementPanel();}});
        modal.addButton({text:"返回现场",x:190,y:-91,width:170,height:44,onClick:()=>this.closeShopOperationMenu()});
      }else{
        modal.addButton({text:"店面 / 室内装修",x:-140,y:-91,width:240,height:44,onClick:()=>{this.closeShopOperationMenu();this.handleShopExteriorRequest();}});
        modal.addButton({text:"返回现场",x:140,y:-91,width:240,height:44,onClick:()=>this.closeShopOperationMenu()});
      }
    }else if (state === "open") {
      modal.addButton({ text: isControlledBackroom(runtime.storeLayout.getDefinition())?"打烊后改店面":"打烊后装修", x: -155, y: -30, width: 250, height: 48, onClick: () => this.requestShopClosing(true) });
      modal.addButton({ text: "打烊", x: 155, y: -30, width: 250, height: 48, onClick: () => this.requestShopClosing(false) });
      modal.addButton({ text: "继续营业", x: 0, y: -100, width: 250, height: 44, onClick: () => { this.closeShopOperationMenu(); this.debugView?.showMessage("继续营业。"); } });
    } else if (state === "closing") {
      modal.addButton({ text: "恢复营业", x: -145, y: -100, width: 260, height: 48, onClick: () => this.cancelShopClosing() });
      modal.addButton({ text: "关闭", x: 145, y: -100, width: 180, height: 48, onClick: () => this.closeShopOperationMenu() });
    } else {
      modal.addButton({ text: "开门营业", x: -155, y: -30, width: 210, height: 48, onClick: () => this.reopenShop() });
      modal.addButton({ text: isControlledBackroom(runtime.storeLayout.getDefinition())?"店面外观装修":"店内 / 店面装修", x: 120, y: -30, width: 260, height: 48, onClick: () => { this.closeShopOperationMenu(); this.openShopExteriorEditor(); } });
      modal.addButton({ text: "关闭", x: 0, y: -100, width: 180, height: 44, onClick: () => this.closeShopOperationMenu() });
    }
    if(runtime.navigation.getCurrentRegion().id==="scene_shop"){
      const backroom=isControlledBackroom(runtime.storeLayout.getDefinition()),restMode=isControlledBackroomRest(runtime.storeLayout.getDefinition());
      const hasFood=runtime.preparedFood!==undefined&&!backroom,hasDevices=runtime.checkoutDevices!==undefined;
      if(runtime.employeeRoster!==undefined&&runtime.employment!==undefined)modal.addButton({text:"员工管理",x:hasDevices?-224:hasFood?-190:-145,y:-157,width:hasDevices?104:hasFood?175:260,height:40,fill:shopColor("inkPanel"),onClick:()=>this.openManagementPanel("employees")});
      if(runtime.storeEnvironment!==undefined)modal.addButton({text:hasDevices?"装修 / 音响":"环境装修 / 音响",x:hasDevices?-112:hasFood?0:145,y:-157,width:hasDevices?104:hasFood?175:260,height:40,fill:shopColor("inkPanel"),onClick:()=>this.openManagementPanel("environment")});
      if(restMode){modal.addButton({text:"休息椅",x:0,y:-157,width:104,height:40,fill:shopColor("inkPanel"),onClick:()=>this.openRestChairPanel()});modal.addLabel("BackroomFoodLocked","热食 / 餐区暂未开放",13,0,-194,240,22,shopColor("mutedText"),Label.HorizontalAlign.CENTER);}
      else if(backroom)modal.addLabel("BackroomFoodLocked","热食 / 餐区\n暂未开放",14,0,-157,104,40,shopColor("mutedText"),Label.HorizontalAlign.CENTER,true);
      if(hasFood)modal.addButton({text:"热食经营",x:hasDevices?0:190,y:-157,width:hasDevices?104:175,height:40,fill:shopColor("inkPanel"),onClick:()=>this.openManagementPanel("food")});
      if(hasDevices){
        modal.addButton({text:"设备采购",x:112,y:-157,width:104,height:40,fill:shopColor("inkPanel"),onClick:()=>{this.closeShopOperationMenu();this.openCheckoutDevicePanel();}});
        modal.addButton({text:"经营报表",x:224,y:-157,width:104,height:40,fill:shopColor("inkPanel"),onClick:()=>{this.closeShopOperationMenu();this.openCheckoutDevicePanel(false);}});
      }
    }
  }

  private dailyActionAllowed():boolean{
    const r=this.runtime;return !!r?.config.getDailyOperationsMode()&&r.navigation.getCurrentRegion().id==="scene_shop"&&!r.session.isPaused()&&!this.shopUi?.isOpen()&&!this.saveMenuView?.isOpen()&&!this.shopOperationModal&&!this.isManagementPanelOpen()&&!this.exteriorEditor?.isOpen&&!this.sceneTransitionPending;
  }
  private toggleDailyShop():void{
    const r=this.runtime;if(!r?.config.getDailyOperationsMode())return;
    if(!this.dailyActionAllowed()){this.debugView?.showMessage("请回到店内现场并解除暂停后操作。");return;}
    const state=r.shopOperation.getState();this.pendingOpenEditorAfterClose=false;
    const ok=state==="open"?r.requestShopClosing():state==="closing"?r.cancelShopClosing():r.reopenShop();
    if(ok){if(state==="open"&&r.tryFinishShopClosing())this.handleShopClosedTransition();else this.debugView?.showMessage(state==="open"?"停止接新客，现有顾客安全离店。":"已开门营业。");this.autoSaveIfSafe(true);}else this.debugView?.showMessage("当前无法改变营业状态，请完成工作或装修。");
    this.clearInput();this.managementInputGuard=true;this.refreshHud();
  }
  private openDailySleepPanel():void{
    if(!this.dailyActionAllowed()){this.debugView?.showMessage("请回到店内现场并解除暂停后睡觉。");return;}
    this.hideCustomerIntent();this.clearInput();this.fractionalMilliseconds=0;
    this.dailySleepPanel=new ModalController(this.node,this.getViewportSize(),"睡觉",()=>this.closeManagementPanel(true),undefined,{width:620,height:360});
    this.renderDailySleep();this.refreshHud();
  }
  private renderDailySleep(error=""):void{
    const r=this.runtime,m=this.dailySleepPanel;if(!r||!m)return;const q=r.getSleepQuote();if(!q)return;
    m.clearBody();const center=Label.HorizontalAlign.CENTER,w=m.width;
    const target=q.targetTime?`第 ${q.targetTime.dayIndex+1} 天 · 08:00`:`夜间 20:00–次日 08:00`;
    m.addLabel("SleepTarget",target,26,0,80,w-45,45,shopColor("warmWhite"),center);
    m.addLabel("SleepHint",q.eligible?`休息 ${Math.floor(q.minutesToSkip/60)} 小时 ${q.minutesToSkip%60} 分钟 · 次早保持打烊`:q.reasons.join(" · "),17,0,17,w-48,70,shopColor(q.eligible?"mintStroke":"goldText"),center,true);
    if(error)m.addLabel("SleepError",error,15,0,-47,w-40,36,shopColor("goldText"),center,true);
    m.addButton({text:"刷新条件",x:-135,y:-102,width:225,height:48,onClick:()=>this.renderDailySleep()});
    addShopButton(m.bodyRoot,{name:"DailySleepConfirm",box:{x:135,y:-102,width:225,height:48},text:"睡到早上",tone:q.eligible?"primary":"ghost",disabled:!q.eligible,onClick:()=>{
      try{const result=r.sleepUntilNextMorning();this.closeManagementPanel(false);this.clearInput();this.fractionalMilliseconds=0;this.playerController?.snapToCurrentLocation();this.rebuildCustomerWorldView();this.destroyAdditionalEmployeeWorldViews();this.syncManagementWorld(r);this.refreshWorldEnvironment(0);this.debugView?.setWorldControlsVisible(true);this.refreshHud();this.autoSaveIfSafe(true);const delta=(result.walletAfter-result.walletBefore)/100;this.debugView?.showMessage(`08:00 · 已打烊 · 夜间资金变动 ${delta>=0?"+":""}¥${delta.toFixed(2)}`);}
      catch(err){this.renderDailySleep(err instanceof Error?err.message:"睡眠条件变化，请刷新");}
    }});
    m.addLabel("SleepAccounting","按实际时间结算工资、房租、天气和事件。",14,0,-153,w-28,22,shopColor("mutedText"),center);
    for(const name of ["ModalTitle","Button_关闭"]){const n=m.panel.getChildByName(name);if(n)n.setSiblingIndex(m.panel.children.length-1);}
  }
  private backroomDraft:FlexibleBackroomPlan|null=null;
  private backroomSelection="";
  private openFlexibleBackroomPanel():void{
    const r=this.runtime;if(!r||!isFlexibleBackroom(r.storeLayout.getDefinition())||r.navigation.getCurrentRegion().id!=="scene_shop"||this.isManagementPanelOpen())return;
    this.closeShopOperationMenu();this.hideCustomerIntent();this.clearInput();this.fractionalMilliseconds=0;
    this.backroomDraft=r.storeLayout.getFlexibleBackroomPlan();this.backroomSelection="";
    this.restChairPanel=new ModalController(this.node,this.getViewportSize(),"后仓布局",()=>this.closeManagementPanel(true),undefined,{width:840,height:600});
    this.renderFlexibleBackroom();this.refreshHud();
  }
  private renderFlexibleBackroom(message=""):void{
    const r=this.runtime,m=this.restChairPanel,d=this.backroomDraft;if(!r||!m||!d)return;
    const def=r.storeLayout.getDefinition(),snap=r.storeLayout.getSnapshot(),grid=createStorePlacementGridSpace(def,snap.unlockedRegions);
    const q=r.getFlexibleBackroomQuote(d);if(!q)return;
    m.clearBody(); const center=Label.HorizontalAlign.CENTER,w=m.width,h=m.height;
    const cell=Math.min(48,(w*.52-35)/8,(h-178)/grid.rows),left=-w*.23,top=h/2-72;
    const front=shopColor("woodButton"),rear=shopColor("mintAction",150),fixture=shopColor("inkPanel"),gold=shopColor("goldText");
    const set=(p:FlexibleBackroomPlan)=>{this.backroomDraft=p;this.renderFlexibleBackroom();};
    const select=(id:string)=>{this.backroomSelection=this.backroomSelection===id?"":id;this.renderFlexibleBackroom();};
    const rackCells=new Map<string,{id:string;text:string;rest:boolean}>(),frontCells=new Set<string>();
    for(const i of snap.instances.filter(i=>i.area==="interior")){
      const c=findStoreModuleCatalogEntry(def,i.catalogId);if(c)for(const p of gridCellsCoveredByRect(grid,getStoreModuleRect(c,i,def)))frontCells.add(p.gridX+":"+p.gridY);
    }
    for(const f of def.fixedRegions.filter(x=>x.kind==="checkout"))for(const p of gridCellsCoveredByRect(grid,f.rect))frontCells.add(p.gridX+":"+p.gridY);
    for(const f of [...d.racks,...d.rest]){
      const rest=f.kind.startsWith("rest_"),cat=BACKROOM_REST_CATALOG.find(c=>c.kind===f.kind),cols=cat?.cols??(f.kind==="wide80"?2:1),rows=cat?.rows??1,turned=f.rotation===90||f.rotation===270;
      for(let x=0;x<(turned?rows:cols);x++)for(let y=0;y<(turned?cols:rows);y++)rackCells.set((f.col+x)+":"+(f.row+y),{id:f.id,text:x||y?"":rest?"椅":f.kind==="wide80"?"80":"40",rest});
    }
    const chosen=[...d.racks,...d.rest].find(f=>f.id===this.backroomSelection);
    const place=(col:number,row:number)=>{
      if(this.backroomSelection==="door"){set({...d,zoning:{...d.zoning,doorCol:col}});return;}
      const hit=rackCells.get(col+":"+row);
      if(chosen&&row>=d.zoning.boundaryRow&&(!hit||hit.id===chosen.id)){
        set({...d,racks:d.racks.map(f=>f.id===chosen.id?{...f,col,row}:f),rest:d.rest.map(f=>f.id===chosen.id?{...f,col,row}:f)});return;
      }
      if(this.backroomSelection.startsWith("add:")&&row>=d.zoning.boundaryRow&&!hit){
        const kind=this.backroomSelection.slice(4),n=d.nextSerial;
        if(kind==="small40"||kind==="wide80"){const f={id:"warehouse_paid_"+n,kind:kind as BackroomRackKind,col,row,rotation:0 as const};this.backroomSelection=f.id;set({...d,racks:[...d.racks,f],nextSerial:n+1});}
        else if(BACKROOM_REST_CATALOG.some(c=>c.kind===kind)){const f={id:"rest_paid_"+n,kind:kind as BackroomRestKind,col,row,rotation:0 as const};this.backroomSelection=f.id;set({...d,rest:[...d.rest,f],nextSerial:n+1});}return;
      }
      if(hit)select(hit.id);
    };
    const yAt=(row:number)=>top-(grid.rows-1-row+.5)*cell;
    for(let row=0;row<grid.rows;row++)for(let col=0;col<grid.cols;col++){
      const key=col+":"+row,hit=rackCells.get(key),occupied=frontCells.has(key),x=left+(col-3.5)*cell,y=yAt(row);
      const keep=col===d.zoning.doorCol&&(row===d.zoning.boundaryRow||row===d.zoning.boundaryRow-1);
      const selected=hit&&hit.id===this.backroomSelection;
      const invalid=(occupied&&row>=d.zoning.boundaryRow)||(hit&&(keep||row<d.zoning.boundaryRow||occupied));
      const box=addShopBox(m.bodyRoot,"RearCell_"+col+"_"+row,{x,y,width:cell-3,height:cell-3},{fill:invalid?shopColor("coralStatus"):hit||occupied?fixture:keep?shopColor("cream",175):row>=d.zoning.boundaryRow?rear:front,stroke:selected?gold:shopColor("rowStroke"),strokeWidth:selected?3:1,radius:3});
      if(hit||occupied){
        const icon=new Node("FixtureIcon");icon.parent=box;icon.layer=box.layer;const g=icon.addComponent(Graphics),size=cell*.44;
        g.strokeColor=shopColor("cream",180);g.lineWidth=2;
        if(hit?.rest){g.roundRect(-size/2,-size/4,size,size*.6,2);g.stroke();g.moveTo(-size/2,-size/4);g.lineTo(-size/2,-size/2);g.moveTo(size/2,-size/4);g.lineTo(size/2,-size/2);g.moveTo(-size/2,size*.35);g.lineTo(-size/2,size/2);g.lineTo(size/2,size/2);g.lineTo(size/2,size*.35);g.stroke();}
        else {g.rect(-size/2,-size/2,size,size);g.stroke();g.moveTo(-size/2,0);g.lineTo(size/2,0);g.stroke();}
        if(hit&&!hit.rest&&hit.text){icon.setPosition(0,5,0);m.addLabel("CellCapacity",hit.text,Math.min(14,cell*.36),x,y-cell*.28,cell-3,cell*.38,shopColor("warmWhite"),center);}
      }else if(keep)m.addLabel("CellIcon","↕",Math.min(17,cell*.46),x,y,cell-3,cell-3,fixture,center);
      box.on(Node.EventType.TOUCH_END,(event:EventTouch)=>{event.propagationStopped=true;place(col,row);});
      if(row===d.zoning.boundaryRow&&col!==d.zoning.doorCol)addShopBox(m.bodyRoot,"Partition",{x,y:y-cell/2,width:cell,height:5},{fill:shopColor("warmWhite"),radius:1});
    }
    const low=top-grid.rows*cell;
    const legend=[{text:"营业区",fill:front},{text:"后仓",fill:rear},{text:"门口",fill:shopColor("cream",175)},{text:"设施",fill:fixture}];
    for(let i=0;i<legend.length;i++){const legendEntry=legend[i]!,x=left+(i-1.5)*cell*1.75;addShopBox(m.bodyRoot,"ZoneSwatch",{x:x-cell*.56,y:low-17,width:13,height:13},{fill:legendEntry.fill,stroke:shopColor("cream",140),radius:2});m.addLabel("ZoneLegend",legendEntry.text,15,x+6,low-17,cell*1.3,25,shopColor("cream"),center);}

    const sx=w*.26,sw=w*.43,button=(text:string,y:number,onClick:()=>void,enabled=true)=>addShopButton(m.bodyRoot,{name:"RearAction_"+text,box:{x:sx,y,width:sw,height:35},text,disabled:!enabled,tone:enabled?"wood":"ghost",onClick});
    m.addLabel("RearRatio",d.zoning.boundaryRow+" 行营业区 / "+(grid.rows-d.zoning.boundaryRow)+" 行后仓",17,sx,top-8,sw,25,shopColor("warmWhite"),center);
    const half=(sw-8)/2;
    addShopButton(m.bodyRoot,{name:"RearLess",box:{x:sx-half/2-3,y:top-40,width:half,height:35},text:"后仓 −",disabled:d.zoning.boundaryRow>=grid.rows-2,onClick:()=>set({...d,zoning:{...d.zoning,boundaryRow:d.zoning.boundaryRow+1}})});
    addShopButton(m.bodyRoot,{name:"RearMore",box:{x:sx+half/2+3,y:top-40,width:half,height:35},text:"后仓 +",disabled:d.zoning.boundaryRow<=4,onClick:()=>set({...d,zoning:{...d.zoning,boundaryRow:d.zoning.boundaryRow-1}})});
    button(this.backroomSelection==="door"?"点击格子选择门列":"移动仓门",top-80,()=>select("door"));
    button("＋ 小货架 40 · "+formatYuan(rackPrice("small40")),top-120,()=>select("add:small40"));
    button("＋ 大货架 80 · "+formatYuan(rackPrice("wide80")),top-160,()=>select("add:wide80"));
    button("＋ 休息椅 · "+formatYuan(facilityPrice("rest_chair")),top-200,()=>select("add:rest_chair"));
    if(chosen){
      addShopButton(m.bodyRoot,{name:"RotateRack",box:{x:sx-half/2-3,y:top-240,width:half,height:35},text:"↻ 旋转",onClick:()=>{const rotation=((chosen.rotation+90)%360) as 0|90|180|270;set({...d,racks:d.racks.map(f=>f.id===chosen.id?{...f,rotation}:f),rest:d.rest.map(f=>f.id===chosen.id?{...f,rotation}:f)});}});
      addShopButton(m.bodyRoot,{name:"RemoveRack",box:{x:sx+half/2+3,y:top-240,width:half,height:35},text:"移除",disabled:chosen.kind==="base40",onClick:()=>{this.backroomSelection="";set({...d,racks:d.racks.filter(f=>f.id!==chosen.id),rest:d.rest.filter(f=>f.id!==chosen.id)});}});
    }
    const caption=chosen?"点空格移动设施":this.backroomSelection.startsWith("add:")?"点击后仓空格放置":this.backroomSelection==="door"?"点任一列移动门":"点设施选择 / 移动";
    m.addLabel("RearHint",caption,14,sx,top-269,sw,25,shopColor("goldText"),center);
    const cap=q.capacityAfter??d.racks.reduce((n,f)=>n+(f.kind==="wide80"?80:40),0),barY=top-315,barW=sw-14;
    m.addLabel("RearCapacity","仓库库存 "+q.quantity+" / "+cap+" 件",16,sx,barY+18,sw,24,shopColor("cream"),center);
    addShopBox(m.bodyRoot,"CapacityTrack",{x:sx,y:barY,width:barW,height:12},{fill:shopColor("inkPanel"),radius:3});
    if(q.quantity>0){const fill=Math.min(1,q.quantity/Math.max(1,cap))*barW;addShopBox(m.bodyRoot,"CapacityFill",{x:sx-barW/2+fill/2,y:barY,width:fill,height:12},{fill:shopColor("mintStroke"),radius:3});}
    const bottom=-h/2+28;
    m.addLabel("RearStatus",message||(!q.eligible?q.reasons[0]??"布局非法":"✓ 通道有效 · 费用 "+formatYuan(q.costCents)),16,0,bottom+51,w-22,30,shopColor(q.eligible?"mintStroke":"coralStatus"),center,true);
    m.addButton({text:"重置草稿",x:-w*.25,y:bottom,width:w*.37,height:40,onClick:()=>{this.backroomSelection="";set(r.storeLayout.getFlexibleBackroomPlan()!);}});
    addShopButton(m.bodyRoot,{name:"ConfirmFlexibleBackroom",box:{x:w*.25,y:bottom,width:w*.37,height:40},text:"确认 · "+formatYuan(q.costCents),tone:"primary",disabled:!q.eligible,onClick:()=>{try{r.commitFlexibleBackroom(d);this.backroomDraft=r.storeLayout.getFlexibleBackroomPlan();this.backroomSelection="";this.syncTownPresentation();this.syncManagementWorld(r);this.autoSaveIfSafe(true);this.renderFlexibleBackroom("✓ 已保存布局");}catch(e){this.renderFlexibleBackroom(e instanceof Error?e.message:"布局未保存");}}});
    for(const name of ["ModalTitle","Button_关闭"]){const n=m.panel.getChildByName(name);if(n)n.setSiblingIndex(m.panel.children.length-1);}
  }
  private openRestChairPanel():void{
    const runtime=this.runtime;
    if(!runtime||!isControlledBackroomRest(runtime.storeLayout.getDefinition())||runtime.navigation.getCurrentRegion().id!=="scene_shop"||this.isManagementPanelOpen())return;
    this.closeShopOperationMenu();this.hideCustomerIntent();this.clearInput();this.fractionalMilliseconds=0;
    this.restChairPanel=new ModalController(this.node,this.getViewportSize(),"休息椅",()=>this.closeManagementPanel(true),undefined,{width:640,height:450});
    this.renderRestChairPanel();this.refreshHud();
  }
  /** Quote is expensive geometry validation; only read on open, explicit refresh or attempted purchase. */
  private renderRestChairPanel(message=""):void{
    const runtime=this.runtime,modal=this.restChairPanel;if(!runtime||!modal)return;
    const q=runtime.getRestChairQuote();if(!q){this.closeManagementPanel(true);return;}
    modal.clearBody();const w=modal.width,center=Label.HorizontalAlign.CENTER;
    const yuan=(n:number)=>`¥${(n/100).toFixed(2)}`;
    modal.addLabel("RestChairTitle",q.installed?"已安装 · 单人椅":"普通休息椅 · 固定后仓槽",22,0,128,w-42,36,shopColor(q.installed?"mintStroke":"goldText"),center);
    modal.addLabel("RestChairPrice",q.installed?`已购 ${yuan(q.priceCents)} · 当前 ${yuan(q.walletCents)}`:`安装 ${yuan(q.priceCents)}   现有 ${yuan(q.walletCents)}   买后 ${yuan(q.remainingCents)}`,20,0,82,w-42,36,shopColor("warmWhite"),center);
    modal.addLabel("RestChairEffect","原地 80 / 分  →  到椅 "+q.recoveryUnitsPerMinute+" / 分（乘个人恢复倍率）",16,0,46,w-36,32,shopColor("cream"),center);
    const reason=q.installed?"一把椅仅供一人；占用时其他员工原地休息。":q.eligible?"安装条件已满足；确认即扣款一次。":q.reasons.join(" · ");
    modal.addLabel("RestChairReasons",reason,16,0,-9,w-52,68,shopColor(q.installed||q.eligible?"mintStroke":"goldText"),center,true);
    if(message)modal.addLabel("RestChairResult",message,16,0,-68,w-42,38,shopColor("cream"),center,true);
    modal.addButton({text:"刷新条件",x:-146,y:-126,width:230,height:50,onClick:()=>this.renderRestChairPanel()});
    addShopButton(modal.bodyRoot,{name:"RestChairBuy",box:{x:146,y:-126,width:230,height:50},text:q.installed?"已安装":`确认安装 ${yuan(q.priceCents)}`,tone:q.eligible?"primary":"ghost",disabled:!q.eligible,onClick:()=>{
      try{const result=runtime.purchaseRestChair(q.bayId);this.syncTownPresentation();this.syncManagementWorld(runtime);this.autoSaveIfSafe(true);this.renderRestChairPanel(result.idempotent?"已安装，无重复扣款":"安装成功 · 已实际扣款");}
      catch(error){this.renderRestChairPanel(error instanceof Error?error.message:"安装未成功");}
    }});
    modal.addLabel("RestChairHelp","条件变化后刷新；时间持续。返回现场可走到后仓标记。",14,0,-185,w-42,22,shopColor("mutedText"),center);
    for(const name of ["ModalTitle","Button_关闭"]){const header=modal.panel.getChildByName(name);if(header)header.setSiblingIndex(modal.panel.children.length-1);}
    this.refreshHud();
  }
  private openCheckoutDevicePanel(devices=true):void{
    const rt=this.runtime,ui=this.shopUi;
    if(!rt?.checkoutDevices||!ui||rt.navigation.getCurrentRegion().id!=="scene_shop"||this.isManagementPanelOpen()||
      this.exteriorEditor?.isOpen||this.saveMenuView?.isOpen()||this.shopOperationModal||ui.isOpen())return;
    if(!(devices?ui.openCheckoutDevices():ui.openCheckoutReports()))return;
    this.clearInput();this.fractionalMilliseconds=0;this.hideCustomerIntent();this.shopView?.render();this.refreshHud();
  }

  public getCheckoutDeviceDebugState(){
    const r=this.runtime;return r?.checkoutDevices?{quote:r.checkoutDevices.quote(),installed:r.economy.getInstalledCheckoutDevices(),visible:this.townView?.isCheckoutDeviceRendered()??false}:null;
  }

  private handleShopClosedTransition(): void {
    const runtime = this.runtime;
    if (runtime === null) return;
    this.debugView?.setShopOperationState(runtime.shopOperation.getState());
    this.debugView?.showMessage(isControlledBackroom(runtime.storeLayout.getDefinition())?"已打烊：前后场固定，当前只可改店面外观；店门仍可进出。":"已打烊：时间照常流动，可进行店内/店面装修；店门仍可进出。");
    if (this.pendingOpenEditorAfterClose) {
      this.pendingOpenEditorAfterClose = false;
      if (this.exteriorEditor === null && this.shopOperationModal === null && !this.isManagementPanelOpen()
        && this.saveMenuView?.isOpen() !== true && this.shopUi?.isOpen() !== true) {
        this.openShopExteriorEditor();
        return;
      }
    }
    this.refreshHud();
  }

  private openShopExteriorEditor(): void {
    const runtime = this.runtime;
    if (runtime === null || this.exteriorEditor !== null || this.isManagementPanelOpen()) return;
    if(runtime.manualWork&&!runtime.manualWork.canEditLayout()){this.debugView?.showMessage("请先完成或取消当前搬运/收银后再装修");return;}
    if (!runtime.shopOperation.isClosed()) {
      this.handleShopExteriorRequest();
      return;
    }
    if (this.saveMenuView?.isOpen() === true || this.shopUi?.isOpen() === true) return;
    this.rememberUiSequences();
    this.autoSaveIfSafe(true);
    this.hideCustomerIntent();
    this.clearInput();
    this.interactionMode = "layoutEditor";
    this.pendingOpenEditorAfterClose = false;
    // TASK-025：编辑器仍走 StoreLayoutService 的草稿/预览 API；确认则委托给 runtime 的
    // 事务入口（几何+可达性+容量/品类+费用+扣费一次校验），避免 UI 直接提交半套状态。
    const editorService = new Proxy(runtime.storeLayout, {
      get: (target, property) => {
        if (property === "draftCost") return () => runtime.getDraftCharges().reduce((sum, f) => sum + f.amountCents, 0);
        if (property === "commitDraft") return () => runtime.commitStoreLayoutDraft();
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    }) as unknown as ConstructorParameters<typeof ExteriorEditorView>[3];
    this.exteriorEditor = new ExteriorEditorView(
      this.node,
      this.getViewportSize(),
      () => (this.worldRoot === null ? null : { x: this.worldRoot.position.x, y: this.worldRoot.position.y }),
      editorService,
      {
        indoor: runtime.navigation.getCurrentRegion().id === "scene_shop",
        exteriorOnly:isControlledBackroom(runtime.storeLayout.getDefinition()),
        onCommit: () => this.closeShopExteriorEditor(true, this.exteriorEditor?.getMode() ?? "exterior"),
        onCancel: () => this.closeShopExteriorEditor(false),
        onUiEvent: (event) => this.emitSpecialAudio(event),
      },
      undefined,
      this.worldRoot,
    );
    this.cameraHeldKeys.clear();
    this.cameraDrag = null;
    this.cameraController?.enterLayout(runtime.navigation.getCurrentRegion(), runtime.navigation.getLocationSnapshot().position);
    this.emitAudioEvent("ui.click");
    this.debugView?.setWorldControlsVisible(false);
    this.debugView?.showMessage(null);
    this.debugView?.setShopOperationState(runtime.shopOperation.getState());
    this.refreshHud();
  }

  private closeShopExteriorEditor(committed: boolean, mode: "interior" | "exterior" = "exterior"): void {
    const editor = this.exteriorEditor;
    this.exteriorEditor = null;
    if (editor !== null) {
      // On commit/cancel callbacks the editor already released its root; destroy is idempotent.
      try { (editor as unknown as { destroy?: () => void }).destroy?.(); } catch { /* ignore */ }
    }
    const runtime = this.runtime;
    this.interactionMode = "gameplay";
    this.cameraHeldKeys.clear();
    this.cameraDrag = null;
    if (runtime !== null) {
      this.cameraController?.exitLayout(runtime.navigation.getCurrentRegion(), runtime.navigation.getLocationSnapshot().position);
    }
    let reconcileError: string | null = null;
    if (committed && runtime !== null) {
      // TASK-011C / TASK-025：提交后统一对账（动态碰撞/交互点 + 顾客路线/行程 + 玩家安全站位）。
      // 即使最后一个标签页是店面，室内换型/扩建也可能在同一个草稿里，必须统一对账。
      try {
        runtime.reconcileStoreLayoutAfterCommit();
        this.playerController?.snapToCurrentLocation();
        this.rebuildCustomerWorldView();
        this.destroyAdditionalEmployeeWorldViews();
        this.employeeWorldView?.setCounterRegion(runtime.navigation.getCurrentRegion());
        this.syncManagementWorld(runtime);
      } catch (error: unknown) {
        reconcileError = error instanceof Error ? error.message : String(error);
        console.error("[TASK-011C] layout reconcile failed", error);
      }
    }
    this.clearInput();
    this.debugView?.setWorldControlsVisible(true);
    this.syncTownPresentation();
    this.refreshHud();
    if (committed) {
      if (reconcileError !== null) {
        this.debugView?.showMessage(`布局已保存，但导航刷新失败：${reconcileError}`);
      } else {
        this.rememberUiSequences();
        this.autoSaveIfSafe(true);
        this.debugView?.showMessage(mode === "interior" ? "店内装修已保存。" : "店面改造已保存。");
      }
    } else if (runtime !== null) {
      this.debugView?.showMessage("已取消装修，布局未改动。");
    }
    this.syncTownPresentation();
  }

  /** TASK-011C：布局路线更新后重建顾客表现层（缓存 routePoints 需刷新；不改变模拟状态）。 */
  private rebuildCustomerWorldView(): void {
    const runtime = this.runtime;
    const worldRoot = this.worldRoot;
    if (runtime === null || worldRoot === null) return;
    this.customerWorldView?.destroy();
    this.customerWorldView = null;
    const shopRegionId = runtime.config.getCustomerRoute(runtime.economy.shopId).regionId;
    if (runtime.navigation.getCurrentRegion().id !== shopRegionId) return;
    this.customerWorldView = new CustomerWorldView(worldRoot, runtime.customerSimulation, PixelArtLibrary.getCurrent(),runtime.consultationService,(actorId,requestId)=>this.answerCustomerConsultation(actorId,requestId),{getOrder:id=>runtime.economy.getOrder(id),getFoodVisit:id=>runtime.preparedFood?.getVisit(id)??null});
    this.customerWorldView.sync();
  }

  private destroyAdditionalEmployeeWorldViews():void {
    for(const view of Array.from(this.additionalEmployeeWorldViews.values()))view.destroy();
    this.additionalEmployeeWorldViews.clear();
  }

  private syncAdditionalEmployeeWorldViews(runtime:GameRuntime,deltaSeconds:number):void {
    const roster=runtime.employeeRoster,root=this.worldRoot;
    if(roster===undefined||root===null){
      this.destroyAdditionalEmployeeWorldViews();return;
    }
    const primaryId=runtime.legacyEmployeeAutomation?.definition.id;
    const regionId=runtime.navigation.getCurrentRegion().id,shopRegionId=runtime.customerSimulation.getRoute().regionId;
    const seen=new Set<string>();
    for(const worker of roster.getAutomations()){
      const identity=worker.definition;
      if(identity.id===primaryId||runtime.employment?.getContract(identity.id)?.status==="resigned")continue;
      const presentation=employeeWorldStateForRegion(worker.getPresentationState(),regionId,shopRegionId);
      if(presentation===null)continue;
      seen.add(identity.id);
      let world=this.additionalEmployeeWorldViews.get(identity.id);
      if(world===undefined){
        world=new EmployeeWorldView(root,PixelArtLibrary.getCurrent(),runtime.config.getBalance().realMillisecondsPerGameMinute,{id:identity.id,displayName:identity.displayName});
        if(regionId===shopRegionId)world.setCounterRegion(runtime.navigation.getCurrentRegion());
        this.additionalEmployeeWorldViews.set(identity.id,world);
      }
      world.sync(presentation,deltaSeconds);
    }
    for(const [id,world] of Array.from(this.additionalEmployeeWorldViews.entries()))if(!seen.has(id)){world.destroy();this.additionalEmployeeWorldViews.delete(id);}
  }

  private handleEditorPointerStart(event: EventTouch): void {
    if(this.isManagementPanelOpen()||this.managementInputGuard)return;
    const location = event.getUILocation();
    const editor = this.exteriorEditor;
    if (editor !== null && editor.isOpen) {
      if (editor.isPointInPanel(location.x, location.y)) return;
      if (editor.isCameraHandActive()) {
        this.beginCameraDrag(location.x, location.y);
        event.propagationStopped = true;
        return;
      }
      if (editor.handlePointerStart(location.x, location.y)) {
        event.propagationStopped = true;
        return;
      }
      // 没有命中家具/调色板放置：空白拖动交给镜头（阈值 8px；未超过阈值仍按原有点击路径）。
      this.beginCameraDrag(location.x, location.y);
      return;
    }
    if (this.canStartWorldCameraDrag(location.x, location.y)) {
      this.beginCameraDrag(location.x, location.y);
    }
  }

  private handleEditorPointerMove(event: EventTouch): void {
    if(this.isManagementPanelOpen()||this.managementInputGuard)return;
    const location = event.getUILocation();
    if (this.cameraDrag !== null) {
      this.updateCameraDrag(location.x, location.y);
      return;
    }
    const editor = this.exteriorEditor;
    if (editor === null || !editor.isOpen) return;
    editor.handlePointerMove(location.x, location.y);
  }

  private handleTouchCancel(): void {
    this.cameraDrag = null;
  }

  private beginCameraDrag(uiX: number, uiY: number): void {
    this.cameraDrag = { startX: uiX, startY: uiY, lastX: uiX, lastY: uiY, moved: false };
  }

  /** 拖动阈值 8 逻辑像素；真正开始平移后，本次手势不再触发门/顾客/装修点击。 */
  private updateCameraDrag(uiX: number, uiY: number): void {
    const drag = this.cameraDrag;
    if (drag === null || this.cameraController === null) return;
    if (!drag.moved) {
      if (Math.hypot(uiX - drag.startX, uiY - drag.startY) < 8) return;
      drag.moved = true;
      this.debugView?.showMessage(this.cameraController.getMode() === "layout"
        ? "装修视角：拖动地图平移 · IJKL 平移 · F 回到主角"
        : "自由镜头：拖动观察 · IJKL 平移 · F / 移动主角回到跟随");
    }
    const dx = uiX - drag.lastX;
    const dy = uiY - drag.lastY;
    drag.lastX = uiX;
    drag.lastY = uiY;
    this.cameraController.panByScreen(dx, dy);
  }

  private canStartWorldCameraDrag(uiX: number, uiY: number): boolean {
    if(this.isManagementPanelOpen()||this.managementInputGuard)return false;
    if (this.saveMenuView?.isOpen() === true || this.shopUi?.isOpen() === true) return false;
    if (this.eventStudioFallbackView !== null) return false;
    const viewport = this.getViewportSize();
    if (uiY > viewport.height - 92) return false; // 顶部 HUD
    // 虚拟摇杆/交互按钮区域不抢镜头拖拽。
    if (uiY < 280 && (uiX < 250 || uiX > viewport.width - 250)) return false;
    return true;
  }

  private updateCameraKeyboard(deltaTime: number): void {
    if (this.cameraHeldKeys.size === 0 || this.cameraController === null || !Number.isFinite(deltaTime) || deltaTime <= 0) return;
    const dx = (this.cameraHeldKeys.has(76) ? 1 : 0) - (this.cameraHeldKeys.has(74) ? 1 : 0); // L / J
    const dy = (this.cameraHeldKeys.has(73) ? 1 : 0) - (this.cameraHeldKeys.has(75) ? 1 : 0); // I / K
    if (dx === 0 && dy === 0) return;
    const speed = 480 * Math.min(deltaTime, 0.1);
    this.cameraController.panByKeyboard(dx * speed, dy * speed);
  }

  private recenterCamera(): void {
    const runtime = this.runtime;
    if (runtime === null || this.cameraController === null) return;
    const layout = this.exteriorEditor?.isOpen === true;
    this.cameraController.recenter(
      runtime.navigation.getCurrentRegion(),
      runtime.navigation.getLocationSnapshot().position,
      layout,
    );
    this.debugView?.showMessage(layout ? "装修视角已回到主角附近。" : "镜头已回到主角。");
  }

  private handleKeyDown(event: EventKeyboard): void {
    if(this.isManagementPanelOpen()){
      if(event.keyCode===KeyCode.ESCAPE)this.closeManagementPanel(true);
      return;
    }
    const cameraKey = event.keyCode === 73 || event.keyCode === 74 || event.keyCode === 75 || event.keyCode === 76;
    if (cameraKey && this.shopUi?.isOpen() !== true && this.saveMenuView?.isOpen() !== true) {
      this.cameraHeldKeys.add(event.keyCode);
      return;
    }
    if (event.keyCode === 70 && this.shopUi?.isOpen() !== true && this.saveMenuView?.isOpen() !== true) {
      this.recenterCamera();
      return;
    }
    if (this.exteriorEditor?.isOpen === true) {
      if (event.keyCode === KeyCode.ESCAPE) this.closeShopExteriorEditor(false);
      else this.exteriorEditor.handleKey(event.keyCode);
      return;
    }
    if (event.keyCode === KeyCode.ESCAPE && this.eventStudioFallbackView !== null) {
      this.eventStudioFallbackView.destroy();
      this.eventStudioFallbackView = null;
      this.customerIntentView?.root.setSiblingIndex(this.node.children.length - 1);
      return;
    }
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
    if (event.keyCode === KeyCode.ESCAPE && this.selectedIntentCustomerId !== null) {
      this.hideCustomerIntent();
      return;
    }
    if (event.keyCode === KeyCode.SPACE) {
      this.toggleManualPause();
    }
  }

  private handleKeyUp(event: EventKeyboard): void {
    this.cameraHeldKeys.delete(event.keyCode);
  }

  // ---------------------------------------------------------------------------
  // TASK-009K：顾客意图点击查看（世界点击优先级高于底层交互；不暂停/不改领域）
  // ---------------------------------------------------------------------------

  private hideCustomerIntent(): void {
    this.selectedIntentCustomerId = null;
    this.customerIntentView?.hide();
  }

  private buildIntentModelFor(customerId: string): CustomerIntentModel | null {
    const runtime = this.runtime;
    if (runtime === null) return null;
    const customer = runtime.customerSimulation.getActiveCustomers().find((item) => item.id === customerId);
    if (customer === undefined) return null;
    let order: { orderId: string; status: string; lines: readonly { itemId: string; quantity: number; unitPriceCents: number }[] } | null = null;
    if (customer.orderId !== null) {
      const found = runtime.economy.getOrder(customer.orderId);
      if (found !== null && found.status !== "cancelled") {
        order = { orderId: found.orderId, status: found.status, lines: found.lines };
      }
    }
    const names = new Map(runtime.config.getItems().map((item) => [item.id, item.name] as const));
    return buildCustomerIntentModel({
      customerId,
      status: customer.status,
      order,
      itemName: (itemId) => names.get(itemId) ?? itemId,
    });
  }

  /** Unpaused sync (dt>0) also ticks the one-time hint; paused dt=0 only repositions. */
  // ---------------------------------------------------------------------------
  // TASK-012B/C/D：街区/店面/真实门 + 外部装修数据读取（只读表现层）
  // ---------------------------------------------------------------------------

  private readRenderableLayoutSnapshot(): unknown {
    const layout = this.runtime?.storeLayout as unknown as
      | { getRenderableSnapshot?: () => unknown; exportSnapshot?: () => unknown }
      | undefined;
    if (layout === undefined || layout === null) return null;
    try {
      if (typeof layout.getRenderableSnapshot === "function") return layout.getRenderableSnapshot();
      if (typeof layout.exportSnapshot === "function") return layout.exportSnapshot();
    } catch {
      // Presentation fallback to default exterior art; never block gameplay on layout preview.
    }
    return null;
  }

  private syncTownPresentation(): void {
    const runtime = this.runtime;
    const townView = this.townView;
    if (runtime === null || townView === null) return;
    const region = runtime.navigation.getCurrentRegion();
    const doors = ((region as unknown as { doors?: readonly { id: string; enabled?: boolean }[] }).doors ?? []);
    let nearbyDoorId: string | null = null;
    if (!runtime.session.isPaused()) {
      const candidate = runtime.navigation.getNearbyInteraction();
      if (candidate !== null && doors.some((door) => door.id === candidate.target.id && door.enabled !== false)) {
        nearbyDoorId = candidate.target.id;
      }
    }
    const invalidIds = this.readRenderableLayoutInvalidIds();
    const device=runtime.config.getEquipmentGrowthCatalog()?.checkoutDevice;
    // Validated equipmentIds is a strict projection of actual purchased/installed records. No separate UI state.
    const installed=!!device&&runtime.economy.getEquipmentIds().includes(device.equipmentId);
    townView.sync(region, nearbyDoorId, this.readRenderableLayoutSnapshot(), invalidIds, runtime.storeLayout.getDefinition(),installed,runtime.storeLayout.getBackroomRestSpace());
    const environment=runtime.storeEnvironment;
    if(environment!==undefined&&region.id==="scene_shop"){
      const model=environment.getView();
      this.storeEnvironmentWorldView?.sync(region,runtime.storeLayout.getDefinition(),model,this.storeEnvironmentPanel!==null);
      if(this.audioManager!==null)syncStoreEnvironmentAudio(this.audioManager,model,runtime.navigation.getLocationSnapshot().position,true);
    }else if(this.audioManager!==null)syncStoreEnvironmentAudio(this.audioManager,null,null,false);
  }

  /** TASK-012D：把 layout 服务当前 preview/草稿的非法实例 id 交给表现层做红色预览。 */
  private readRenderableLayoutInvalidIds(): Set<string> {
    const ids = new Set<string>();
    const layout = this.runtime?.storeLayout as unknown as
      | { getRenderableIssues?: () => readonly { instanceId?: string }[] }
      | undefined;
    if (layout === undefined || layout === null || typeof layout.getRenderableIssues !== "function") return ids;
    try {
      for (const issue of layout.getRenderableIssues()) {
        if (typeof issue.instanceId === "string" && issue.instanceId !== "") ids.add(issue.instanceId);
      }
    } catch {
      // Presentation only; never block gameplay on invalid preview diagnostics.
    }
    return ids;
  }

  /** Direct click/tap on a real door (requires standing near it, same reach as E). */
  private handleDoorPointer(runtime: GameRuntime, location: { x: number; y: number }): boolean {
    if (runtime.session.isPaused() || this.worldRoot === null) return false;
    const region = runtime.navigation.getCurrentRegion();
    const doors = ((region as unknown as { doors?: readonly { id: string; x: number; y: number; width: number; height: number; facing: "up" | "down" | "left" | "right"; enabled?: boolean; interactionRadius?: number; prompt?: string }[] }).doors ?? []);
    if (doors.length === 0) return false;
    const root = this.worldRoot.position;
    const vp = this.getViewportSize();
    const player = runtime.navigation.getLocationSnapshot().position;
    for (const door of doors) {
      if (door.enabled === false) continue;
      const rect = doorClickRect(door);
      const ui = worldToUi(rect.x, rect.y, root.x, root.y, vp.width, vp.height);
      if (isShopIsoRoot(this.worldRoot)) {
        const ground=unprojectShopPoint(location.x-vp.width/2-root.x,location.y-vp.height/2-root.y);
        if(!pointInTownRect(rect,ground.x,ground.y)) continue;
      }else if (!pointInTownRect({ x: ui.x, y: ui.y, width: rect.width, height: rect.height }, location.x, location.y)) continue;
      const reach = (door.interactionRadius ?? 56) + 12;
      if (Math.hypot(player.x - door.x, player.y - door.y) > reach) {
        this.debugView?.showMessage(`走近门口再交互：${door.prompt ?? "进入"}`);
        return true;
      }
      this.triggerDoorTransition(door.id, door.prompt ?? "进入");
      return true;
    }
    return false;
  }

  /** Click/tap on the in-market wholesale counter opens the existing procurement UI. */
  private handleWholesaleCounterPointer(runtime: GameRuntime, location: { x: number; y: number }): boolean {
    if (runtime.session.isPaused() || this.worldRoot === null) return false;
    const candidate = runtime.navigation.getNearbyInteraction();
    if (candidate === null || candidate.target.type !== "supplier") return false;
    const target = candidate.target;
    const vp = this.getViewportSize();
    const root = this.worldRoot.position;
    // Generous counter footprint around the interaction point (covers wooden desk/window/crates art).
    const worldRect = { x: target.position.x - 100, y: target.position.y - 55, width: 200, height: 118 };
    const ui = worldToUi(worldRect.x, worldRect.y, root.x, root.y, vp.width, vp.height);
    if (!pointInTownRect({ x: ui.x, y: ui.y, width: worldRect.width, height: worldRect.height }, location.x, location.y)) return false;
    this.openShopInteraction(target);
    return true;
  }

  private triggerDoorTransition(doorId: string, prompt: string): void {
    const runtime = this.runtime;
    if (runtime === null || runtime.session.isPaused()) return;
    if(runtime.manualWork&&!runtime.manualWork.canExitStore()){this.debugView?.showMessage("请先完成或取消当前工作");return;}
    this.emitSpecialAudio("door.enter");
    this.hideCustomerIntent();
    this.debugView?.showMessage(`正在前往${prompt.replace(/^(进入|回到)/, "")}…`);
    this.rememberUiSequences();
    this.autoSaveIfSafe(true);
    const transition = this.sceneTransitionController?.transitionToExit(doorId);
    if (transition !== undefined) {
      this.fractionalMilliseconds = 0;
      this.clearInput();
      void transition.then((ok) => {
        if (!ok) {
          this.sceneTransitionPending = false;
          GameBootstrap.skipStartMenuOnNextScene = false;
        }
      });
    }
  }

  /** Scene-specific interaction: never answer a different customer's request or remotely. */
  private answerCustomerConsultation(actorId:string,requestId:string, quiet=false):boolean {
    const rt=this.runtime;
    if(!rt||rt.session.isPaused()||this.sceneTransitionPending||this.exteriorEditor?.isOpen===true||
      this.shopUi?.isOpen()===true||this.saveMenuView?.isOpen()===true||this.shopOperationModal!==null||this.isManagementPanelOpen())return false;
    if(rt.navigation.getCurrentRegion().id!==rt.config.getCustomerRoute(rt.economy.shopId).regionId)return false;
    if(!rt.consultationService.getPending().some(r=>r.customerId===actorId&&r.requestId===requestId))return false;
    const t=rt.session.getTime(),position=rt.navigation.getLocationSnapshot().position;
    const result=rt.employeeRoster?.isSoloRoster()?rt.answerPlayerConsultation(requestId):rt.consultationService.answerAt(requestId,"player",t.dayIndex*1440+t.minuteOfDay,position,rt.storeLayout);
    if(!result){
      if(!quiet)this.debugView?.showMessage("请走到顾客身边再回应。");
      return false;
    }
    this.hideCustomerIntent();
    this.debugView?.showMessage("已回复顾客："+result.answerText);
    this.syncCustomerSpeech(0);
    this.autoSaveIfSafe(true);
    return true;
  }

  public getCustomerIntentMarkerDebugState(){return this.customerWorldView?.getIntentMarkerDebugState()??[];}
  public getWorldSpeechDebugState(){return this.customerWorldView?.getSpeechDebugState()??[];}
  private syncCustomerSpeech(deltaSeconds:number):void{
    this.customerWorldView?.syncSpeech(this.getViewportSize(),deltaSeconds, this.exteriorEditor?.isOpen!==true&&this.shopUi?.isOpen()!==true&&this.saveMenuView?.isOpen()!==true&&this.shopOperationModal===null&&!this.isManagementPanelOpen());
  }
  private syncCustomerIntent(deltaSeconds: number): void {
    const view = this.customerIntentView;
    const runtime = this.runtime;
    const worldView = this.customerWorldView;
    if (view === null || runtime === null || worldView === null) return;
    const viewport = this.getViewportSize();
    view.syncHintLayout(viewport);
    view.syncHint(deltaSeconds);
    if (this.selectedIntentCustomerId === null) {
      // First-time light hint once per page session when a customer is present and no modal is open.
      if (this.saveMenuView?.isOpen() !== true && this.shopUi?.isOpen() !== true
        && runtime.customerSimulation.getActiveCustomers().length > 0 && !view.hasShownHint) {
        view.showFirstHint();
      }
      return;
    }
    const customerId = this.selectedIntentCustomerId;
    const model = this.buildIntentModelFor(customerId);
    const foot = worldView.getCustomerVisualScreenPosition(customerId, viewport);
    if (model === null || foot === null) {
      this.hideCustomerIntent();
      return;
    }
    const compact = viewport.height < 600 || viewport.width < 900;
    const placement = resolveCustomerIntentPlacement({
      footX: foot.x,
      footY: foot.y,
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
      hasOrder: model.hasOrder,
      compact,
    });
    view.show(model, placement, viewport);
  }

  private jobCard:Node|null=null;
  private tryStaffTap(r:GameRuntime,x:number,y:number):boolean{
    const roster=r.employeeRoster;
    if(!roster||!r.config.getContentVersion().endsWith(FIRST_SALE)||r.session.isPaused()||this.shopOperationModal)return false;
    const v=this.getViewportSize();
    for(const worker of r.getEmployeeAutomations()){
      const id=worker.definition.id,actor=this.worldRoot?.getChildByName("Employee_"+id);
      if(!actor?.activeInHierarchy)continue;
      const foot=actor.worldPosition;
      if(Math.abs(foot.x-x)>40||y<foot.y-9||y>foot.y+100)continue;
      const p=worker.getPresentationState(),away=!!r.procurement?.activeFor(id),rest=!!p.endurance&&p.endurance.phase!=="available";
      const status=away?"外出采购":rest?"休息中":!p.onDuty?"未上班":p.work?.statusLabel??"等待任务";
      this.hideCustomerIntent();this.clearInput();this.cameraHeldKeys.clear();
      this.managementPauseToken=r.session.acquirePause("store-management-panel");
      const close=()=>this.closeManagementPanel(true);
      this.jobCard=quickJobs(this.node,v,foot.x-v.width/2,foot.y-v.height/2,worker.definition.displayName,status,
        roster.getPolicy(id)?.orderedRoles??[],away||rest||!p.onDuty,roles=>{
          if(!roster.setPolicy(id,roles))return false;
          close();
          const empty=r.economy.getTotalInventoryQuantity()===r.economy.getTotalShelfQuantity();
          this.debugView?.showMessage(roles[0]==="idle"?"已安排待命":
            roles[0]==="restock"&&empty?"已安排补货 · 仓库暂无备货":
            roles[0]==="cashier"&&!r.customerSimulation.getOperatingStatistics().waiting?"已安排收银 · 等待顾客":"岗位已更新 · 交接后按需接单");
          return true;
        },close,()=>{close();this.openEmployeeProcurementPanel(id);});
      return true;
    }
    return false;
  }

  private handleWorldPointerEnd(event: EventTouch): void {
    if(this.isManagementPanelOpen()||this.managementInputGuard)return;
    const location = event.getUILocation();
    if (this.cameraDrag !== null) {
      const moved = this.cameraDrag.moved;
      this.cameraDrag = null;
      if (moved) return; // 本次手势已判定为镜头拖拽：不再触发门/顾客/家具点击或放置
    }
    if (this.exteriorEditor?.isOpen === true) {
      this.exteriorEditor.handlePointerEnd(location.x, location.y);
      return;
    }
    const runtime = this.runtime;
    const view = this.customerIntentView;
    if (runtime === null || view === null) return;
    if (this.eventStudioFallbackView !== null) return;
    if (this.saveMenuView?.isOpen() === true || this.shopUi?.isOpen() === true) return;
    if(this.tryStaffTap(runtime,location.x,location.y))return;
    // TASK-012B：真实门点击优先于世界其它交互；门不在店内时也能用鼠标/触摸直接进入。
    if (this.handleDoorPointer(runtime, location)) return;
    // TASK-012B：室内批发柜台直接点击/触摸打开采购 UI（与走到柜台按 E 同一 action）。
    if (this.handleWholesaleCounterPointer(runtime, location)) return;
    const worldView = this.customerWorldView;
    if (worldView === null) return;
    const cardRect = view.getCardRect();
    if (view.isOpen && cardRect !== null && pointInsideIntentRect(cardRect, location.x, location.y)) {
      // Clicking the card itself keeps it open (not a blank click, not another customer).
      return;
    }
    const viewport = this.getViewportSize();
    const zones: CustomerIntentHitZone[] = [];
    for (const customer of runtime.customerSimulation.getActiveCustomers()) {
      const foot = worldView.getCustomerVisualScreenPosition(customer.id, viewport);
      if (foot !== null) zones.push({ customerId: customer.id, footX: foot.x, footY: foot.y });
    }
    const hit = hitTestCustomerIntents(zones, location.x, location.y);
    if (hit === null) {
      this.hideCustomerIntent();
      return;
    }
    const request=runtime.consultationService.getPending().find(r=>r.customerId===hit);
    if(request&&this.answerCustomerConsultation(hit,request.requestId))return;
    if (this.selectedIntentCustomerId === hit) {
      this.hideCustomerIntent();
      return;
    }
    this.selectedIntentCustomerId = hit;
    this.syncCustomerIntent(0);
  }

  // ---------------------------------------------------------------------------
  // TASK-012A：开始菜单、游戏内存档菜单、安全自动保存
  // ---------------------------------------------------------------------------

  private getViewportSize(): { width: number; height: number } {
    const size = view.getVisibleSize();
    return size.width > 0 && size.height > 0 ? { width: size.width, height: size.height } : { width: 1280, height: 720 };
  }

  /**
   * 最近一次手动/自动保存尝试的完整诊断（成功=SAVE_OK；阻止=safety_guard+原因码；失败=阶段+错误码+原因）。
   * 供 H5 回归/调试读取，不参与业务状态，也不写入存档。
   */
  public getLastSaveDiagnostic(): SaveAttemptRecord | null {
    return this.lastSaveDiagnostic;
  }

  private showSaveMenuState(state: SaveMenuState): void {
    this.hideCustomerIntent();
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
    // TASK-009M：H5 开发预览开始菜单增加“事件工坊”（独立 H5 工具，不影响存档/经营）。
    if (resolveEventStudioEntry(detectEventStudioEnvironment()).available) {
      buttons.push({ id: "event-studio", label: "事件工坊" });
    }
    return {
      title: meta !== null ? "小城有间店 · 继续经营" : "小城有间店 · V0.2 Alpha",
      paragraphs, buttons, showClose: false,
    };
  }

  // ---------------------------------------------------------------------------
  // TASK-009M：找回事件工坊（仅 H5 开发预览；微信小游戏/非 H5 不露出、不打开 localhost）
  // ---------------------------------------------------------------------------

  private openEventStudioFromUi(): void {
    const entry = resolveEventStudioEntry(detectEventStudioEnvironment());
    if (!entry.available || entry.url === null) {
      this.debugView?.showMessage("事件工坊仅在 H5 开发预览中可用。");
      return;
    }
    const result = openEventStudioInBrowser(entry.url);
    if (result.opened) {
      this.hideCustomerIntent();
      this.debugView?.showMessage("事件工坊："+entry.url);
      return;
    }
    // Popup blocked: show the full copyable URL + copy button instead of failing silently.
    this.showEventStudioFallback(result.url);
  }

  private showEventStudioFallback(url: string): void {
    this.eventStudioFallbackView?.destroy();
    this.eventStudioFallbackView = new EventStudioFallbackView(this.node, this.getViewportSize(), url, () => {
      this.eventStudioFallbackView?.destroy();
      this.eventStudioFallbackView = null;
      this.customerIntentView?.root.setSiblingIndex(this.node.children.length - 1);
    });
    this.debugView?.showMessage("已显示可复制地址："+url);
  }

  /** 当前安全门禁输入；手动/自动保存与存档菜单渲染共用同一份事实，避免判断分叉。 */
  private buildSaveSafetyContext(runtime: GameRuntime): SaveSafetyContext {
    const checkout = runtime.checkoutService;
    return {
      sceneTransitionPending: this.sceneTransitionPending,
      shopModalOpen: this.shopUi?.isOpen() === true || this.isManagementPanelOpen(),
      pendingTrialOrder: this.shopUi?.getPendingOrderId() != null,
      operatorId: checkout.getOperatorId(),
      activeCheckout: checkout.getActive() !== null,
      manualSaveMenuOpen: this.saveMenuView?.isOpen() === true,
    };
  }

  /** 安全阻止也进入 lastSaveDiagnostic（stage=safety_guard），连续相同原因不重复刷写。 */
  private recordBlockedSave(decision: SaveSafetyDecision): void {
    if (decision.allowed) return;
    const diagnostic = safetyDiagnostic(decision);
    if (diagnostic === null) return;
    const previous = this.lastSaveDiagnostic;
    if (previous !== null && previous.outcome === "blocked"
      && previous.errorCode === diagnostic.errorCode && previous.message === diagnostic.message) {
      return;
    }
    this.lastSaveDiagnostic = blockedSaveAttempt(diagnostic.errorCode, diagnostic.message);
  }

  private handleManualSaveBlocked(decision: SaveSafetyDecision): void {
    this.emitAudioEvent("ui.blocked");
    this.saveMenuConfirmSave = false;
    this.saveMenuStatus = null;
    this.recordBlockedSave(decision);
    this.showSaveMenuState(this.buildInGameSaveState());
  }

  /** 保存失败：记录完整 stage+code+message，HUD 提示与存档菜单状态都保留诊断，不再吞成“保存错误”。 */
  private recordSaveFailure(diagnostic: SaveDiagnostic): void {
    this.lastSaveDiagnostic = failedSaveAttempt(diagnostic);
    const message = formatSaveFailure(diagnostic);
    this.debugView?.showMessage(message);
    console.error("[TASK-008E] Save failed", diagnostic.stage, diagnostic.errorCode, diagnostic.message);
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
    // 只读判断，不写状态：玩家在台空闲/普通经营弹窗打开均允许；仅真正未完成的交易/切换阻止。
    const saveDecision = evaluateSaveSafety(this.buildSaveSafetyContext(runtime), "manual");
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
      paragraphs.push({
        text: saveDecision.allowed
          ? "当前还没有有效存档；点“立即保存”建立第一个存档。"
          : "当前还没有有效存档；先解除上面的阻止原因，再点“立即保存”建立第一个存档。",
        size: 18,
        tone: "muted",
      });
    }
    if (this.saveMenuStatus !== null) {
      const warn = this.saveMenuStatus.startsWith("保存失败") || this.saveMenuStatus.startsWith("未保存");
      paragraphs.push({ text: this.saveMenuStatus, size: 19, tone: warn ? "warn" : "good" });
    }
    if (!saveDecision.allowed) {
      paragraphs.push({ text: formatSaveBlocked(saveDecision.reasonCode, saveDecision.message), size: 19, tone: "warn" });
    }
    const buttons: SaveMenuButton[] = [];
    if (saveDecision.allowed) {
      if (this.saveMenuConfirmSave) {
        buttons.push({ id: "confirm-save", label: "确认覆盖旧存档（保留备份）", primary: true });
      } else {
        buttons.push({ id: "save", label: "立即保存", primary: true });
      }
    }
    buttons.push({ id: "close", label: "返回游戏" });
    return {
      title: this.saveMenuConfirmSave ? "确认覆盖存档" : "存档与菜单 · 已暂停",
      paragraphs, buttons, showClose: true,
    };
  }

  /**
   * 打开游戏内存档菜单。允许在普通经营弹窗打开时叠加（菜单 root 在 ModalController 中
   * 最后创建并再次置顶），不关闭/不改写原弹窗，也不释放原弹窗自己的暂停令牌。
   * 重复调用幂等：已打开时保留当前确认/状态，不重复获取令牌。
   */
  private openInGameSaveMenu(): void {
    const runtime = this.runtime;
    if (runtime === null || this.saveSlotStore === null) return;
    if (this.saveMenuView?.isOpen() === true || this.isManagementPanelOpen()) return;
    // TASK-012D：店面改造草稿未确认前不叠开手动存档菜单（草稿不落盘）。
    if (this.exteriorEditor?.isOpen === true) return;
    this.saveMenuKind = "in-game";
    this.saveMenuConfirmSave = false;
    this.saveMenuStatus = null;
    this.fractionalMilliseconds = 0;
    this.clearInput();
    // 独立令牌：与经营弹窗的 "shop-ui-modal" 互不覆盖；关闭存档菜单只释放这一个。
    if (this.saveMenuPauseToken === null) this.saveMenuPauseToken = runtime.session.acquirePause("save-menu");
    this.showSaveMenuState(this.buildInGameSaveState());
    this.recordBlockedSave(evaluateSaveSafety(this.buildSaveSafetyContext(runtime), "manual"));
    this.emitAudioEvent("ui.click");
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
      this.emitAudioEvent("ui.cancel");
      this.saveMenuConfirmNew = false;
      this.startMenuError = null;
      this.showSaveMenuState(this.buildStartMenuState());
    } else if (action === "save" && this.saveMenuKind === "in-game") {
      this.emitAudioEvent("ui.click");
      this.requestManualSave();
    } else if (action === "confirm-save" && this.saveMenuKind === "in-game") {
      // 只有仍处于覆盖确认态才提交；过期/重复的确认点击不得直接覆盖存档。
      if (this.saveMenuConfirmSave) this.commitManualSave();
    } else if (action === "event-studio") {
      // Start-menu entry: open the standalone H5 authoring tool; never closes/changes saves.
      this.openEventStudioFromUi();
    } else if (action === "close") {
      this.closeSaveMenu();
    }
  }

  private requestNewGame(): void {
    const inspection = this.saveSlotStore?.inspect();
    if (inspection?.activeMetadata != null && !this.saveMenuConfirmNew) {
      this.emitAudioEvent("ui.click");
      this.saveMenuConfirmNew = true;
      this.startMenuError = null;
      this.showSaveMenuState(this.buildStartMenuState());
      return;
    }
    this.startNewGame();
  }

  private startNewGame(): void {
    const source = GameRuntime.peek();
    if (source === null) return;
    const base = typeof location!=="undefined" && location.pathname.includes("/town-shop-049/")
      ? {config:withFirstSaleConfig(source.config)} : source;
    this.emitAudioEvent("ui.confirm");
    this.saveMenuConfirmNew = false;
    this.startMenuError = null;
    try {
      const fresh = GameRuntime.createNewFromConfig(base.config, this.eventPackRaw, this.weatherRulesRaw, this.weatherBusinessRulesRaw, "coarse80-v1", "physical-v1","crowd-v1","management-v1","prepared-food-v1",this.manualWorkMode(),this.soloStartMode(),this.scheduledWorkMode(),this.enduranceMode(),this.equipmentGrowthMode(),this.backroomLayoutMode(),this.backroomRestMode(),this.dailyOperationsMode(),this.procurementMode(),this.flexibleBackroomMode());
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
      if(fresh.config.getContentVersion().endsWith(FIRST_SALE))
        this.debugView?.showMessage("点店员采购 → 选补货和收银 → 开门营业");
    } catch (error: unknown) {
      this.emitAudioEvent("ui.blocked");
      this.startMenuError = `开始新游戏失败：${error instanceof Error ? error.message : String(error)}`;
      this.saveMenuKind = "start";
      this.showSaveMenuState(this.buildStartMenuState());
    }
  }

  private continueSavedGame(): void {
    const base = GameRuntime.peek();
    const store = this.saveSlotStore;
    if (base === null || store === null) return;
    this.emitAudioEvent("ui.confirm");
    const loaded = store.tryLoad();
    if (!loaded.ok) {
      this.emitAudioEvent("ui.blocked");
      this.startMenuError = `无法读取存档：${this.describeSaveError(loaded.code)}`;
      this.showSaveMenuState(this.buildStartMenuState());
      return;
    }
    try {
      const previousRegionId = this.currentSceneRegionId() ?? base.navigation.getCurrentRegion().id;
      const restored = GameRuntime.restoreFromSave(loaded.snapshot, base.config, this.eventPackRaw, this.weatherRulesRaw, this.weatherBusinessRulesRaw);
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
      this.emitAudioEvent("ui.blocked");
      this.startMenuError = `无法读取存档：${error instanceof Error ? error.message : String(error)}`;
      this.saveMenuKind = "start";
      this.showSaveMenuState(this.buildStartMenuState());
    }
  }

  private requestManualSave(): void {
    const runtime = this.runtime;
    if (runtime === null || this.saveMenuKind !== "in-game") return;
    const decision = evaluateSaveSafety(this.buildSaveSafetyContext(runtime), "manual");
    if (!decision.allowed) {
      this.handleManualSaveBlocked(decision);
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
    const runtime = this.runtime;
    if (runtime === null || this.saveMenuKind !== "in-game") return;
    // 已有有效主档时必须先进入覆盖确认态；过期/重复的 confirm 调用只重新发起确认，不直接写盘。
    if (this.saveMenuConfirmSave !== true && this.saveSlotStore?.inspect().activeMetadata != null) {
      this.requestManualSave();
      return;
    }
    this.saveMenuConfirmSave = false;
    const decision = evaluateSaveSafety(this.buildSaveSafetyContext(runtime), "manual");
    if (!decision.allowed) {
      this.handleManualSaveBlocked(decision);
      return;
    }
    if (this.saveNow()) {
      this.emitAudioEvent("ui.confirm");
      const saved = this.lastSaveDiagnostic;
      const savedAt = saved !== null && saved.outcome === "saved" && saved.savedAt !== undefined
        ? saved.savedAt
        : this.saveSlotStore?.inspect().activeMetadata?.savedAt ?? new Date().toISOString();
      this.saveMenuStatus = `已保存：${this.formatSavedAt(savedAt)}。刷新或重新打开游戏后可在开始菜单继续。`;
    } else {
      this.emitAudioEvent("ui.blocked");
      const failed = this.lastSaveDiagnostic;
      const diagnostic: SaveDiagnostic = failed !== null && failed.outcome === "failed"
        ? failed
        : { stage: "storage_main", errorCode: "SAVE_FAILED", message: "未知错误" };
      // 与 HUD 提示一致：保留 stage + errorCode + message，不再只显示笼统“保存失败”。
      this.saveMenuStatus = formatSaveFailure(diagnostic);
    }
    this.showSaveMenuState(this.buildInGameSaveState());
  }

  private closeSaveMenu(): void {
    const runtime = this.runtime;
    const wasOpen = this.saveMenuView?.isOpen() === true;
    if (wasOpen) this.emitAudioEvent("ui.cancel");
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
   * FINAL-03/TASK-008E 自动保存策略（轻量）：
   * - 定期：每 60 游戏分钟一次（统一分钟已推进的安全点，含收银台/账单等非冻结弹窗内）；
   * - 操作：采购/上架/改价/收银完成/升级成功后请求保存（ShopView onChanged → force）；
   * - 场景切换完成后、进入后台/卸载前、离开收银岗位关弹窗后请求保存；
   * - 请求合并：设置 pending 标志，flushAutoSave 在 update 每帧检查，冷却 1.8s 后只写一次。
   * 安全窗统一由 SaveSafetyPolicy 判断：允许员工在途收银、玩家在台空闲（active=null）与普通经营弹窗/
   * 暂停内已提交的安全状态；只拒绝存档菜单打开/场景切换中/玩家正在收银（player & active!=null）/
   * 试营业挂起订单。强制/操作触发可发生在经营弹窗内/暂停中；周期请求只写统一分钟已推进的状态。
   */
  /**
   * TASK-009H：收银表现层统一驱动（只读 CheckoutServiceView）。
   * - 进度条：空闲隐藏 / 收银中平滑增长 / 完成金色保持 180ms 后收起；
   * - 成交追踪：completedCount 增加且 active 结束且未处理 → 一次性收款反馈（不用钱包差）。
   * - paused 时传 dt=0：冻结进度、保持计时、特效与不检测新成交；不推进任何领域状态。
   */
  private syncCheckoutPresentation(deltaSeconds: number, paused: boolean): void {
    const runtime = this.runtime;
    if (runtime === null) return;
    const view = runtime.checkoutService.getView();
    // TASK-009L：连续进度只读权威时钟余数 + active 起止分钟；不修改 CheckoutService/存档。
    let continuousProgress: number | null = null;
    if (view.busy && view.active !== null) {
      const realMsPerMinute = runtime.config.getBalance().realMillisecondsPerGameMinute;
      continuousProgress = resolveContinuousCheckoutProgress({
        currentMinute: view.currentMinute,
        accumulatedMilliseconds: runtime.session.getAccumulatedMilliseconds(),
        realMillisecondsPerGameMinute: realMsPerMinute,
        startedAtMinute: view.active.startedAtMinute,
        completesAtMinute: view.active.completesAtMinute,
      });
    }
    this.checkoutProgressView?.sync(view, paused ? 0 : deltaSeconds, paused, continuousProgress);
    if (!paused) {
      const completion = this.checkoutPresentationTracker?.observe(view, runtime.checkoutService.getLastResult()) ?? null;
      if (completion !== null) this.checkoutCashFeedbackView?.play(completion.revenueCents);
      if(completion!==null&&runtime.config.getContentVersion().endsWith(FIRST_SALE)){
        const day=runtime.economy.getDailySummary(runtime.session.getTime().dayIndex);
        this.debugView?.showMessage("入账 +¥"+(completion.revenueCents/100).toFixed(2)+" · 库存 "+runtime.economy.getTotalInventoryQuantity()+" 件 · 今日毛利 ¥"+(day.grossProfitCents/100).toFixed(2));
      }
      // TASK-014C：每笔收银完成只触发一次金币/收款音（由同一 completion 追踪保证）；不改变原收款表现条件。
      if (completion !== null) this.emitSpecialAudio("checkout.complete");
    }
    this.checkoutCashFeedbackView?.sync(paused ? 0 : deltaSeconds);
  }

  /** TASK-008E-FOLLOWUP：把当前 UI 序号高水位登记到同一 runtime，供保存/下一场景恢复。 */
  private rememberUiSequences(): void {
    const runtime = this.runtime;
    const ui = this.shopUi;
    if (runtime !== null && ui !== null) runtime.rememberUiSequences(ui.getUiSequences());
  }

  private autoSaveIfSafe(force: boolean): void {
    const runtime = this.runtime;
    if (runtime === null || this.saveSlotStore === null) return;
    if (!force) {
      const time = runtime.session.getTime();
      const absMinute = time.dayIndex * 1440 + time.minuteOfDay;
      if (this.lastAutoSaveMinute >= 0 && absMinute - this.lastAutoSaveMinute < AUTO_SAVE_PERIOD_MINUTES) return;
    }
    const decision = evaluateSaveSafety(this.buildSaveSafetyContext(runtime), "auto");
    if (!decision.allowed) {
      this.recordBlockedSave(decision);
      return;
    }
    this.autoSaveRequested = true;
    this.flushAutoSave();
  }

  /** 合并短时间内的多个保存请求；需由 update（含暂停分支）或 request 之后调用。 */
  private flushAutoSave(): void {
    if (!this.autoSaveRequested) return;
    const runtime = this.runtime;
    if (runtime === null || this.saveSlotStore === null) return;
    // 状态可能在排队冷却期间变化（打开了存档菜单/玩家开始收银/场景切换/试营业挂起）：
    // 此时保留 pending 请求、不写盘，等下一次安全时机再合并落盘（不破坏 1.8s 合并与离岗保存）。
    const decision = evaluateSaveSafety(this.buildSaveSafetyContext(runtime), "auto");
    if (!decision.allowed) {
      this.recordBlockedSave(decision);
      return;
    }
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
      this.recordSaveFailure({ stage: "snapshot_capture", errorCode: "SAVE_RUNTIME_NOT_READY", message: "尚未进入游戏，无法抓取运行态快照。" });
      return false;
    }
    let snapshot: ReturnType<GameRuntime["exportSaveSnapshot"]>;
    try {
      // TASK-008E-FOLLOWUP：保存前把当前 controller 序号并入 runtime 高水位（覆盖绕过 ShopView 回调
      // 的直接 controller 调用）；快照写高水位，既保证合法（≥ 账本已用 UI ID 序号），也让后续
      // 场景切换重建 ShopUiController 时恢复到同一高水位。
      const currentUiSequences = this.shopUi?.getUiSequences() ?? null;
      if (currentUiSequences !== null) runtime.rememberUiSequences(currentUiSequences);
      const uiSequences = runtime.getLiveUiSequences()
        ?? runtime.resolveUiSequenceBaseline()
        ?? { purchaseRequestSequence: 0, autoRestockSequence: 0, transferSequence: 0, trialOrderSequence: 0 };
      snapshot = runtime.exportSaveSnapshot({
        savedAt: new Date().toISOString(),
        uiSequences,
      });
    } catch (error: unknown) {
      // 快照抓取/序列化失败（含 UI 序号、时间戳等捕获参数校验）单独归到 snapshot_capture。
      this.recordSaveFailure(saveDiagnosticFromError(error, { stage: "snapshot_capture", errorCode: "SAVE_CAPTURE_FAILED" }));
      return false;
    }
    try {
      const result = store.save(snapshot);
      const time = runtime.session.getTime();
      this.lastAutoSaveMinute = time.dayIndex * 1440 + time.minuteOfDay;
      this.autoSaveLastWallMs = Date.now();
      this.autoSaveRequested = false;
      this.lastSaveDiagnostic = savedSaveAttempt(snapshot.savedAt, snapshot.saveId, result.backupUpdated);
      return true;
    } catch (error: unknown) {
      // SaveSlotStore 已标注 snapshot_validation/serialization/storage_backup/storage_main/rollback 阶段；
      // 这里保留它的 stage、稳定错误码与原始错误码，仅对无阶段异常回退到 storage_main。
      this.recordSaveFailure(saveDiagnosticFromError(error, { stage: "storage_main", errorCode: "SAVE_STORE_FAILED" }));
      return false;
    }
  }

  private toggleManualPause(): void {
    const runtime = this.runtime;
    if (runtime === null) {
      return;
    }
    runtime.toggleManualPause();
    this.emitAudioEvent("ui.click");
    this.fractionalMilliseconds = 0;
    this.clearInput();
    this.debugView?.refresh();
  }

  private handleWindowBlur = (): void => {
    this.clearInput();
    this.cameraDrag = null;
    this.cameraHeldKeys.clear();
    this.playerController?.snapToCurrentLocation();
  };

  private handleBeforeUnload = (): void => {
    this.autoSaveIfSafe(true);
  };

  private handleAppHide(): void {
    this.audioManager?.setAppHidden(true);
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
    this.cameraDrag = null;
    this.cameraHeldKeys.clear();
    this.debugView?.refresh();
  }

  private handleAppShow(): void {
    this.audioManager?.setAppHidden(false);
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
