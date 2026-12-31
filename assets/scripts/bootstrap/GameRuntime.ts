import { FIRST_SALE, withFirstSaleConfig } from "../domain/config/FlexibleBackroomConfig";
import {withFlexibleBackroomConfig} from "../domain/config/FlexibleBackroomConfig";
import {FLEXIBLE_BACKROOM_MODE,isFlexibleBackroom,readFlexibleBackroomPlan,flexibleFixtureFees,type FlexibleBackroomPlan} from "../domain/layout/FlexibleBackroomProfile";
import type {BackroomRestValidated} from "../domain/layout/BackroomRestFacilityPrototype";
import {withProcurementConfig} from "../domain/config/ProcurementConfig";
import {withBackroomRestConfig} from "../domain/config/BackroomLayoutConfig";
import {isControlledBackroomRest,CONTROLLED_REST_BAY,CONTROLLED_REST_CHAIR,REST_INSTALL_PRICE} from "../domain/layout/BackroomRestControlledProfile";
import {buildShopRuntimeRegion} from "../application/layout/StoreRuntimeRegion";
import {isSegmentClearOfRects} from "../domain/layout/StoreAccessibility";
import {withBackroomLayoutConfig} from "../domain/config/BackroomLayoutConfig";
import {matchesControlledBackroomFloor,isControlledBackroom} from "../domain/layout/BackroomControlledProfile";
import {withEquipmentGrowthConfig,withDailyOperationsConfig} from "../domain/config/ConfigValidator";
import {CheckoutDeviceService} from "../application/equipment/CheckoutDeviceService";
import {ManualWorkRuntime,type ManualWorkMode} from "../application/work/ManualWorkRuntime";
import {deriveCrowdShopDefinition} from "../domain/layout/CoarseShopSpace";
import { PreparedFoodRuntimeBridge } from "../application/prepared-food/PreparedFoodRuntimeBridge";
import type { PreparedFoodService } from "../application/prepared-food/PreparedFoodService";
import { withPreparedFoodConfig } from "../domain/prepared-food/PreparedFoodCatalog";
import type {CustomerFoodMode,CustomerCrowdMode} from "../domain/customer/CustomerStoreSimulation";
import type {EmployeeWorkMode} from "../application/employee/EmployeePhysicalWork";
import type { StoreRoomProfile } from "../domain/layout/StoreLayoutTypes";
import type { ConfigSource } from "../application/config/ConfigSource";
import { LoadGameConfig } from "../application/config/LoadGameConfig";
import { GameSession } from "../application/session/GameSession";
import { WorldNavigation } from "../application/world/WorldNavigation";
import { isWalkablePosition } from "../domain/world/RegionDefinition";
import type { CustomerRouteDefinition } from "../domain/customer/CustomerRoutes";
import type { GameConfigRegistry } from "../domain/config/ConfigRegistry";
import { ShopEconomy } from "../domain/shop/ShopEconomy";
import type { CustomerShopQuery, ShelfOffer } from "../domain/customer/CustomerSimulation";
import { CustomerStoreSimulation } from "../domain/customer/CustomerStoreSimulation";
import { ShopEconomyCustomerGateway } from "../application/customer/ShopEconomyCustomerGateway";
import { CheckoutService } from "../application/shop/CheckoutService";
import { EmploymentService } from "../application/employee/EmploymentService";
import { createEmploymentCandidates } from "../application/employee/EmploymentCandidateCatalog";
import { EmployeeWorkRoster } from "../application/employee/EmployeeWorkRoster";
import { StoreEnvironmentService } from "../application/environment/StoreEnvironmentService";
import { EmployeeAutomation } from "../application/employee/EmployeeAutomation";
import { OperatingFinance } from "../application/finance/OperatingFinance";
import { readCustomerShelfOffers } from "../application/customer/CustomerShopOffers";
import { CustomerConsultationService } from "../application/customer/CustomerConsultationService";
import { canonicalJson } from "../application/save/ConfigFingerprint";
import { GameSaveValidationError } from "../application/save/GameSaveErrors";
import { validateUiSequences } from "../application/save/GameSaveSnapshot";
import type { CaptureGameSaveOptions, GameSaveSnapshot, UiSequencesSnapshot } from "../application/save/GameSaveSnapshot";
import {
  captureGameSaveSnapshot,
  createRestoredSaveComponents,
  GameSaveRestoreStageError,
  type RestoredSaveComponents,
} from "../application/save/GameSaveService";
import { validateGameSaveSnapshot } from "../application/save/GameSaveSnapshotValidator";
import { EventAwareCustomerDemandPolicy } from "../application/events/EventAwareCustomerDemandPolicy";
import { createNewWorldEventRuntime } from "../application/events/WorldEventBootstrap";
import type { WorldEventRuntime } from "../application/events/WorldEventRuntime";
import { createNewWeatherRuntime, weatherSeasonResolverFromConfig } from "../application/weather/WeatherBootstrap";
import { resolveWeatherBusinessRules } from "../application/weather/DefaultWeatherBusinessRules";
import { EventWeatherInfluenceAdapter, type WeatherInfluenceSyncResult } from "../application/weather/WeatherInfluenceAdapter";
import { StoreLayoutService } from "../application/layout/StoreLayoutService";
import { StoreLayoutEffectsService } from "../application/layout/StoreEffectsService";
import { StoreLayoutDemandPolicy } from "../application/layout/StoreLayoutDemandPolicy";
import {
  buildStoreDynamicRoute,
  buildStoreShopRegion,
  createCustomerPriceResolver,
  createStoreEffectsService,
} from "../application/layout/StoreLayoutRuntimeFactory";
import type { StoreLayoutDiagnostic, StoreLayoutIssue, StoreLayoutSnapshot } from "../domain/layout/StoreLayoutTypes";
import { commitStoreLayoutDraft as buildCommittedLayoutCandidate, type StoreLayoutCommitOutcome } from "../domain/layout/StoreLayout";
import { validateStoreLayoutAccessibility } from "../domain/layout/StoreAccessibility";
import { resolveStoreShelfSpecs } from "../domain/layout/StoreShelfSpecs";
import { findStoreModuleCatalogEntry } from "../domain/layout/StoreLayoutRules";
import { WeatherSeasonCustomerDemandPolicy } from "../application/weather/WeatherSeasonCustomerDemandPolicy";
import type { WeatherRuntime } from "../application/weather/WeatherRuntime";
import type { WeatherBusinessRules } from "../domain/weather/WeatherBusinessRules";
import { ShopOperationService, DAILY_SLEEP_START_MINUTE, DAILY_SLEEP_WAKE_MINUTE, type DailyOperationsMode, type ShopDrainState } from "../domain/shop/ShopOperation";
import { capacityBonusesAtLevel } from "../domain/shop/GrowthRules";
import type {
  CurrentWeatherView,
  WeatherForecastView,
  WeatherRuntimeSnapshot,
} from "../domain/weather/WeatherTypes";

const RUNTIME_SNAPSHOT_SECTION_KEYS = [
  "session", "navigation", "economy", "customerSimulation", "checkout", "employee", "finance", "consultation", "worldEvents", "weather", "layout", "shopOperation", "employment","employeeRoster","storeEnvironment","preparedFood","playerWork","workClaims","workScheduler","employeeEndurance","backroom","backroomRest","dailyOperations","procurement","flexibleBackroom",
] as const;

/**
 * 明确的单游戏会话/配置所有者。只在运行期模块存在，不写存档、不依赖场景节点；
 * 场景切换时 GameBootstrap 重建，但配置注册表、GameSession、WorldNavigation 保持同一实例。
 */
export class GameRuntime {
  private static current: GameRuntime | null = null;
  private static loading: Promise<GameRuntime> | null = null;
  private manualPauseToken: string | null = null;
  public readonly checkoutDevices?:CheckoutDeviceService;

  private constructor(
    public readonly config: GameConfigRegistry,
    public readonly session: GameSession,
    public readonly navigation: WorldNavigation,
    public readonly economy: ShopEconomy,
    public readonly customerSimulation: CustomerStoreSimulation,
    public readonly checkoutService: CheckoutService,
    public readonly legacyEmployeeAutomation: EmployeeAutomation|null,
    public readonly operatingFinance: OperatingFinance,
    public readonly consultationService: CustomerConsultationService,
    public readonly worldEvents: WorldEventRuntime,
    public readonly weather: WeatherRuntime,
    /** TASK-010C resolved weather/season TUNING (not persisted; loaded from resource/builtin mirror). */
    public readonly weatherBusinessRules: WeatherBusinessRules,
    /** TASK-011A：已提交布局的唯一权威（草稿只在内存，不入存档）；读取/导出走此服务。 */
    public readonly storeLayout: StoreLayoutService,
    /** TASK-015D：轻量营业状态（open/closing/closed）；只影响新客/咨询生成与装修许可，不冻结时钟。 */
    public readonly shopOperation: ShopOperationService = ShopOperationService.createOpen(),
    private readonly restoredUiSequences: UiSequencesSnapshot | null = null,
    /** TASK-011A：布局资源回退 + 读档回退诊断（正常新局/合法 v4 为空）。 */
    private readonly layoutDiagnostics: readonly StoreLayoutDiagnostic[] = [],
    public readonly employment?:EmploymentService,
    public readonly employeeRoster?:EmployeeWorkRoster,
    public readonly storeEnvironment?:StoreEnvironmentService,
    public readonly preparedFood?:PreparedFoodService,
    public readonly foodBridge?:PreparedFoodRuntimeBridge,
    public readonly manualWork?:ManualWorkRuntime,
  ) {
    this.eventWeatherInfluenceAdapter = new EventWeatherInfluenceAdapter(this.weather);
    this.storeLayoutEffects = createStoreEffectsService(this.config, this.storeLayout);
    this.customerSimulation.setSpawningEnabled(this.shopOperation.isOpen());
    if(isControlledBackroomRest(this.config.getStoreLayout())){this.economy.bindRestInstallGuard(t=>this.restInstallInProgress&&t.dayIndex*1440+t.minuteOfDay===this.getOperatingMinute());this.storeLayout.bindControlledRestCommitGuard(installed=>this.restInstallInProgress||installed===!!this.economy.getRestChairReceipt());}
    if(isFlexibleBackroom(this.config.getStoreLayout())){
      this.storeLayout.bindFlexibleBackroomCommitGuard(plan=>this.flexibleCommit?.plan!==undefined&&canonicalJson(plan)===canonicalJson(this.flexibleCommit.plan));
      this.economy.bindFlexibleWarehouseGuard((capacity,fees,t)=>!!this.flexibleCommit&&capacity===this.flexibleCommit.capacity&&canonicalJson(fees)===canonicalJson(this.flexibleCommit.fees)&&t.dayIndex*1440+t.minuteOfDay===this.getOperatingMinute());
    }
    if(this.config.getEquipmentGrowthCatalog()){if(!this.manualWork)throw Error("EQUIPMENT_GROWTH_REQUIRES_MANUAL_WORK");this.checkoutDevices=new CheckoutDeviceService(config,economy,session,storeLayout,checkoutService,this.manualWork,()=>this.getOperatingMinute());}
  }

  private flexibleCommit:{plan:FlexibleBackroomPlan;capacity:number;fees:{targetId:string;amountCents:number}[]}|null=null;
  private flexibleActorIssues(proof:BackroomRestValidated,snapshot=this.storeLayout.getSnapshot()):string[]{
    const result:string[]=[],location=this.navigation.getLocationSnapshot(),region=buildShopRuntimeRegion(this.config.getRegion("scene_shop"),snapshot,proof.physicalDefinition);
    if(location.regionId!=="scene_shop")result.push("请返回店内确认分区");
    else if(!isWalkablePosition(region,location.position)||!proof.staffNavigation.reachableCells.some(c=>Math.hypot(c.x-location.position.x,c.y-location.position.y)<=56&&isSegmentClearOfRects(location.position,c,proof.staffNavigation.blockers,8)))result.push("玩家脚下布局将改变，请先离开冲突位置");
    for(const w of this.getEmployeeAutomations()){
      const feet=w.getPresentationState().work?.position;
      if(w.getTask()!=="idle")result.push("员工正在工作，请等待空闲");
      if(feet&&!proof.staffNavigation.reachableCells.some(c=>Math.hypot(c.x-feet.x,c.y-feet.y)<=64&&isSegmentClearOfRects(feet,c,proof.staffNavigation.blockers,32)))result.push("员工站位与新布局冲突，请先留出通道");
    }
    return Array.from(new Set(result));
  }
  public getFlexibleBackroomQuote(raw:unknown){
    const before=this.storeLayout.getFlexibleBackroomPlan();if(!before)return null;
    const plan=readFlexibleBackroomPlan(raw),warehouseId=this.config.getPrimaryShop().warehouseContainerId;
    const quantity=this.economy.getContainerRecords(warehouseId).reduce((n,r)=>n+r.quantity,0),capacityBefore=this.economy.getContainerCapacity(warehouseId),wallet=this.economy.getWalletBalanceCents();
    const reasons:string[]=[];let fees:{targetId:string;amountCents:number}[]=[];
    try{fees=flexibleFixtureFees(before,plan);}catch(e){reasons.push(String(e instanceof Error?e.message:e));}
    const costCents=fees.reduce((n,f)=>n+f.amountCents,0);
    const proof=this.storeLayout.previewFlexibleBackroom(plan,quantity);
    if(!proof.ok)reasons.push(...proof.issues.map(i=>i.detail));
    else reasons.push(...this.flexibleActorIssues(proof));
    if(this.session.isPaused()||this.session.getTime().dayIndex*1440+this.session.getTime().minuteOfDay!==this.getOperatingMinute())reasons.push("请恢复游戏时间");
    if(!this.shopOperation.isClosed()||Object.values(this.getShopDrainState()).some(v=>!!v)||this.preparedFood?.getVisits().length)reasons.push("请先打烊并等待订单及顾客排空");
    if(!this.manualWork?.canEditLayout()||this.manualWork.scheduler?.exportSnapshot().pendingPlayerRequest||this.storeLayout.getDraft())reasons.push("请先完成工作、采购和其他装修");
    if(wallet<costCents)reasons.push("钱包余额不足");
    return {plan,proof,fees,costCents,walletCents:wallet,quantity,capacityBefore,capacityAfter:proof.ok?proof.warehouse.capacity:undefined,eligible:reasons.length===0,reasons:Array.from(new Set(reasons))};
  }
  public commitFlexibleBackroom(raw:unknown){
    const quote=this.getFlexibleBackroomQuote(raw),before=this.storeLayout.getFlexibleBackroomPlan();
    if(!quote||!before||!quote.eligible||!quote.proof.ok)throw Error(quote?.reasons.join("；")||"后仓布局非法");
    const capacity=quote.proof.warehouse.capacity;
    this.flexibleCommit={plan:quote.plan,capacity,fees:quote.fees};
    try{
      this.storeLayout.applyFlexibleBackroom(quote.plan,quote.quantity);
      let result;
      try{result=this.economy.settleFlexibleWarehouse(capacity,quote.fees,this.session.getTime());}
      catch(e){this.flexibleCommit={plan:before,capacity:quote.capacityBefore,fees:[]};this.storeLayout.applyFlexibleBackroom(before,quote.quantity);throw e;}
      const reconciled=this.reconcileStoreLayoutAfterCommit();
      if(reconciled.relocatedPlayer)throw Error("FLEXIBLE_BACKROOM_UNEXPECTED_RELOCATION");
      return result;
    }finally{this.flexibleCommit=null;}
  }

  private restInstallInProgress=false;
  public getRestChairQuote(){
    if(!isControlledBackroomRest(this.config.getStoreLayout()))return null;
    const installed=!!this.economy.getRestChairReceipt(),wallet=this.economy.getWalletBalanceCents(),reasons:string[]=[];
    const proof=this.storeLayout.previewControlledRest(true,this.economy.getContainerRecords(this.config.getPrimaryShop().warehouseContainerId).reduce((n,r)=>n+r.quantity,0));
    const slot=proof.restSlots[0]!,position=this.navigation.getLocationSnapshot();
    const time=this.session.getTime(),minute=time.dayIndex*1440+time.minuteOfDay;
    if(installed)reasons.push("已安装休息椅");
    if(this.session.isPaused()||minute!==this.getOperatingMinute())reasons.push("请返回现场并同步游戏时间");
    if(this.shopOperation.isOpen()||this.shopOperation.isClosing()||Object.values(this.getShopDrainState()).some(v=>!!v))reasons.push("请先打烊并等顾客及订单排空");
    if(!this.manualWork?.canEditLayout()||this.manualWork.scheduler?.exportSnapshot().pendingPlayerRequest||this.storeLayout.getDraft())reasons.push("请先完成工作和装修");
    if(position.regionId!=="scene_shop"||Math.hypot(position.position.x-slot.position.x,position.position.y-slot.position.y)>64||!isSegmentClearOfRects(position.position,slot.position,proof.staffNavigation.blockers,8))reasons.push("请走到后场休息椅安装点");
    const region=buildShopRuntimeRegion(this.config.getRegion("scene_shop"),this.storeLayout.getSnapshot(),proof.physicalDefinition);
    if(position.regionId==="scene_shop"&&!isWalkablePosition(region,position.position))reasons.push("请离开椅子占地");
    for(const w of this.getEmployeeAutomations()){
      const view=w.getPresentationState().work;if(view&&(!proof.staffNavigation.reachableCells.some(c=>Math.hypot(c.x-view.position.x,c.y-view.position.y)<=56&&isSegmentClearOfRects(c,view.position,proof.staffNavigation.blockers,32))||w.getTask()!=="idle"))reasons.push("员工正在工作或占用安装点");
    }
    if(wallet<REST_INSTALL_PRICE)reasons.push("钱包余额不足");
    return {bayId:CONTROLLED_REST_BAY,instanceId:CONTROLLED_REST_CHAIR.id,priceCents:REST_INSTALL_PRICE,walletCents:wallet,remainingCents:wallet-REST_INSTALL_PRICE,installed,eligible:reasons.length===0,reasons,rect:proof.restFacilities[0]!.rect,slotPosition:{x:slot.position.x,y:slot.position.y},recoveryUnitsPerMinute:slot.recoveryUnitsPerMinute};
  }
  public purchaseRestChair(bayId=CONTROLLED_REST_BAY){
    const quote=this.getRestChairQuote();if(!quote||bayId!==CONTROLLED_REST_BAY)throw Error("REST_INVALID_BAY");
    if(quote.installed)return this.economy.purchaseRestChair(this.session.getTime());
    if(!quote.eligible)throw Error(quote.reasons.join("；"));
    const quantity=this.economy.getContainerRecords(this.config.getPrimaryShop().warehouseContainerId).reduce((n,r)=>n+r.quantity,0),before=this.storeLayout.previewControlledRest(false,quantity),after=this.storeLayout.previewControlledRest(true,quantity);
    const apply=(proof:typeof before)=>{this.storeLayout.applyControlledRest(proof);this.navigation.setRegionOverride("scene_shop",buildStoreShopRegion(this.config,this.storeLayout));this.customerSimulation.updateRoute(buildStoreDynamicRoute(this.config,this.storeLayout,this.economy.shopId));this.employeeRoster?.reconcilePhysicalWork();};
    try{this.restInstallInProgress=true;apply(after);return this.economy.purchaseRestChair(this.session.getTime());}
    catch(err){if(!this.economy.getRestChairReceipt())apply(before);throw err;}
    finally{this.restInstallInProgress=false;}
  }
  /** Compatibility only; new solo mode must read the real roster, never a fictitious primary. */
  public get employeeAutomation():EmployeeAutomation{
    if(!this.legacyEmployeeAutomation)throw Error("SOLO_START_HAS_NO_LEGACY_PRIMARY");
    return this.legacyEmployeeAutomation;
  }
  public getEmployeeAutomations():readonly EmployeeAutomation[]{return this.employeeRoster?.getAutomations()??(this.legacyEmployeeAutomation?[this.legacyEmployeeAutomation]:[]);}
  public get procurement(){return this.manualWork?.procurement;}
  public getOperatingMinute():number{return this.customerSimulation.getCurrentMinute();}
  public answerPlayerConsultation(requestId:string){
    if(this.session.isPaused()||this.navigation.getLocationSnapshot().regionId!=="scene_shop"||(this.manualWork&&!this.manualWork.canExitStore()))return null;
    const t=this.session.getTime(),minute=t.dayIndex*1440+t.minuteOfDay;
    if(minute!==this.getOperatingMinute())return null;
    return this.consultationService.answerAt(requestId,"player",minute,this.navigation.getLocationSnapshot().position,this.storeLayout);
  }
  /** Advance all real operating domains once per game minute in v11. */
  public advanceOperatingTo(targetMinute:number):void {
    if(!Number.isSafeInteger(targetMinute)||targetMinute<this.customerSimulation.getCurrentMinute())throw Error("INVALID_OPERATING_ADVANCE");
    if(this.manualWork){const t=this.session.getTime();if(this.session.isPaused()||targetMinute!==t.dayIndex*1440+t.minuteOfDay)throw Error("MANUAL_WORK_CLOCK_MISMATCH");}
    for(let m=this.customerSimulation.getCurrentMinute()+1;m<=targetMinute;m++){
      this.worldEvents.advanceTo(m);this.weather.advanceTo(m);this.syncEventWeatherInfluences();
      this.preparedFood?.advanceTo(m);this.customerSimulation.advanceTo(m);this.consultationService.advanceTo(m);
      this.manualWork?.advanceTo(m);this.manualWork?.advanceScheduled(m,this.customerSimulation);
      if(this.employeeRoster)this.employeeRoster.advanceTo(m);else this.legacyEmployeeAutomation?.advanceTo(m);
      const active=this.checkoutService.getActive(),cashierId=active&&active.startedAtMinute<m?this.checkoutService.getOperatorId():null;
      this.checkoutService.advanceTo(m);this.manualWork?.finalizeScheduled(m,cashierId);this.operatingFinance.advanceTo(m);
      if(this.config.getDailyOperationsMode())this.tryFinishShopClosing();
    }
  }

  /** TASK-015D：排空判定的唯一输入快照（只读；供 UI/存档校验/回归读取）。 */
  public getShopDrainState(): ShopDrainState {
    const view = this.checkoutService.getView();
    const orders = this.economy.getOrders();
    return {
      activeCustomers: this.customerSimulation.getActiveCustomers().length,
      queueLength: this.customerSimulation.getQueueEntries().length,
      checkoutActive: view.busy,
      stationOccupied: view.stationOccupied,
      reservedOrders: orders.filter((o) => o.status === "reserved").length,
      servingOrders: orders.filter((o) => o.status === "serving").length,
      pendingConsultations: this.consultationService.getPendingCount(),
    };
  }

  /** 玩家主动打烊：只切营业意图；绝不冻结时钟、不清顾客/订单/预留、不锁门。 */
  public requestShopClosing(): boolean {
    if(this.config.getDailyOperationsMode()&&this.session.isPaused())return false;
    if (!this.shopOperation.requestClosing()) return false;
    this.customerSimulation.setSpawningEnabled(false);
    return true;
  }

  /** 取消打烊恢复营业：不恢复已离店顾客/已完成订单/已清咨询；恢复新客生成。 */
  public cancelShopClosing(): boolean {
    if(this.config.getDailyOperationsMode()&&this.session.isPaused())return false;
    if (!this.shopOperation.cancelClosing()) return false;
    this.customerSimulation.setSpawningEnabled(true);
    return true;
  }

  /** 已打烊后玩家主动开门营业（不自动开门）。 */
  public reopenShop(): boolean {
    if(this.config.getDailyOperationsMode()&&(this.session.isPaused()||this.storeLayout.getDraft()))return false;
    if (!this.shopOperation.reopen()) return false;
    this.customerSimulation.setSpawningEnabled(true);
    return true;
  }

  /** 每个游戏分钟推进后调用：仅当全部排空条件满足才 closing→closed；不直接改表。 */
  public tryFinishShopClosing(): boolean {
    if (!this.shopOperation.isClosing()) return false;
    if (!this.shopOperation.completeClosing(this.getShopDrainState())) return false;
    this.customerSimulation.setSpawningEnabled(false);
    return true;
  }

  private sleeping=false;
  /** Read-only eligibility and exact next morning in game time. No clock/state mutation. */
  public getSleepQuote(){
    if(!this.config.getDailyOperationsMode())return null;
    const time=this.session.getTime(),fromMinute=time.dayIndex*1440+time.minuteOfDay;
    const atNight=time.minuteOfDay>=DAILY_SLEEP_START_MINUTE||time.minuteOfDay<DAILY_SLEEP_WAKE_MINUTE;
    const targetTime=atNight?{dayIndex:time.dayIndex+(time.minuteOfDay>=DAILY_SLEEP_START_MINUTE?1:0),minuteOfDay:DAILY_SLEEP_WAKE_MINUTE}:null;
    const targetMinute=targetTime?targetTime.dayIndex*1440+targetTime.minuteOfDay:null;
    const reasons:string[]=[];
    if(!atNight)reasons.push("20:00 后才可睡觉");
    if(this.sleeping||this.session.isPaused()||fromMinute!==this.getOperatingMinute())reasons.push("请先退出暂停或等待时间同步");
    if(this.navigation.getLocationSnapshot().regionId!=="scene_shop")reasons.push("请先回到店内");
    if(!this.shopOperation.isClosed()||Object.values(this.getShopDrainState()).some(v=>!!v)||this.preparedFood?.getVisits().length)reasons.push("请先打烊并等顾客、交易排空及释放收银台");
    if(!this.manualWork?.canEditLayout()||this.manualWork.scheduler?.exportSnapshot().pendingPlayerRequest||this.storeLayout.getDraft())reasons.push("请先完成手持货物、排班预约及装修");
    if(this.procurement?.getOrders().some(o=>!["completed","failed","cancelled"].includes(o.phase)))reasons.push("请先等待采购员工安全返回或取消采购");
    if(this.getEmployeeAutomations().some(w=>w.isOnDuty()||w.getTask()!=="idle"||w.hasCookAssignment()))reasons.push("请等待员工安全下班");
    return {eligible:reasons.length===0,reasons,fromMinute,targetMinute,targetTime,minutesToSkip:targetMinute===null?0:targetMinute-fromMinute};
  }
  /** Synchronous normal minute loop, never a direct clock/calendar/finance rewrite. */
  public sleepUntilNextMorning(){
    const quote=this.getSleepQuote();
    if(!quote?.eligible||quote.targetMinute===null)throw Error("SLEEP_BLOCKED:"+quote?.reasons.join("；"));
    const walletBefore=this.economy.getWalletBalanceCents();
    this.sleeping=true;
    try{
      for(let minute=quote.fromMinute+1;minute<=quote.targetMinute;minute++){
        this.session.advanceGameMinutes(1);
        this.advanceOperatingTo(minute);
      }
    }finally{this.sleeping=false;}
    return {fromMinute:quote.fromMinute,toMinute:quote.targetMinute,minutesAdvanced:quote.minutesToSkip,time:this.session.getTime(),date:this.session.getDate(),walletBefore,walletAfter:this.economy.getWalletBalanceCents()};
  }

  /** TASK-010C：活动事件天气效果 → WeatherRuntime 的唯一同步适配器（不持有第二份天气状态）。 */
  private readonly eventWeatherInfluenceAdapter: EventWeatherInfluenceAdapter;
  /** TASK-011D/012E：已提交布局的唯一效果读取服务（价格/购买权重/耐心/店外吸引力）。 */
  public readonly storeLayoutEffects: StoreLayoutEffectsService;

  /** Load config without creating a runtime; lets the save menu validate a slot before choosing new-game vs restore. */
  public static async loadConfig(source: ConfigSource): Promise<GameConfigRegistry> {
    return new LoadGameConfig(source).execute();
  }

  /** 同一运行只加载一次配置；并发调用共享同一次加载，失败后不缓存残缺世界。 */
  public static async getOrLoad(
    source: ConfigSource,
    eventPackInput?: unknown | (() => Promise<unknown>),
    weatherRulesInput?: unknown | (() => Promise<unknown>),
    weatherBusinessRulesInput?: unknown | (() => Promise<unknown>),
    roomProfile?: StoreRoomProfile,
    employeeWorkMode?:EmployeeWorkMode,
    customerCrowdMode?:CustomerCrowdMode,
    managementMode?:"management-v1",
    foodMode?:CustomerFoodMode,
    manualWorkMode?:ManualWorkMode,
    soloStartMode?:"solo-start-v1",
    scheduledMode?:"scheduled-work-v1",
    enduranceMode?:"endurance-v1",
    equipmentGrowthMode?:"equipment-growth-v1",
    backroomLayoutMode?:"backroom-layout-v1",
    backroomRestMode?:"backroom-rest-v1",
    dailyOperationsMode?:DailyOperationsMode,
    procurementMode?:"employee-procurement-v1",
    flexibleBackroomMode?:typeof FLEXIBLE_BACKROOM_MODE,
  ): Promise<GameRuntime> {
    if (GameRuntime.current !== null) {
      return GameRuntime.current;
    }
    if (GameRuntime.loading !== null) {
      return GameRuntime.loading;
    }
    const loading = (async (): Promise<GameRuntime> => {
      const config = await new LoadGameConfig(source).execute();
      // 资源包在配置读取完成后才可靠就绪；事件包 loader 可延迟到此时再读取 resources。
      const eventPackRaw = typeof eventPackInput === "function"
        ? await (eventPackInput as () => Promise<unknown>)()
        : eventPackInput;
      const weatherRulesRaw = typeof weatherRulesInput === "function"
        ? await (weatherRulesInput as () => Promise<unknown>)()
        : weatherRulesInput;
      const weatherBusinessRulesRaw = typeof weatherBusinessRulesInput === "function"
        ? await (weatherBusinessRulesInput as () => Promise<unknown>)()
        : weatherBusinessRulesInput;
      const runtime = GameRuntime.buildNewRuntime(config, eventPackRaw, weatherRulesRaw, weatherBusinessRulesRaw, roomProfile, employeeWorkMode,customerCrowdMode,managementMode,foodMode,manualWorkMode,soloStartMode,scheduledMode,enduranceMode,equipmentGrowthMode,backroomLayoutMode,backroomRestMode,dailyOperationsMode,procurementMode,flexibleBackroomMode);
      GameRuntime.current = runtime;
      return runtime;
    })();
    GameRuntime.loading = loading;
    try {
      return await loading;
    } finally {
      if (GameRuntime.loading === loading) {
        GameRuntime.loading = null;
      }
    }
  }

  /** Builds a fresh new-game runtime from an already validated config (no config reload). */
  public static createNewFromConfig(
    config: GameConfigRegistry,
    eventPackRaw?: unknown,
    weatherRulesRaw?: unknown,
    weatherBusinessRulesRaw?: unknown,
    roomProfile?: StoreRoomProfile,
    employeeWorkMode?:EmployeeWorkMode,
    customerCrowdMode?:CustomerCrowdMode,
    managementMode?:"management-v1",
    foodMode?:CustomerFoodMode,
    manualWorkMode?:ManualWorkMode,
    soloStartMode?:"solo-start-v1",
    scheduledMode?:"scheduled-work-v1",
    enduranceMode?:"endurance-v1",
    equipmentGrowthMode?:"equipment-growth-v1",
    backroomLayoutMode?:"backroom-layout-v1",
    backroomRestMode?:"backroom-rest-v1",
    dailyOperationsMode?:DailyOperationsMode,
    procurementMode?:"employee-procurement-v1",
    flexibleBackroomMode?:typeof FLEXIBLE_BACKROOM_MODE,
  ): GameRuntime {
    const runtime = GameRuntime.buildNewRuntime(config, eventPackRaw, weatherRulesRaw, weatherBusinessRulesRaw, roomProfile, employeeWorkMode,customerCrowdMode,managementMode,foodMode,manualWorkMode,soloStartMode,scheduledMode,enduranceMode,equipmentGrowthMode,backroomLayoutMode,backroomRestMode,dailyOperationsMode,procurementMode,flexibleBackroomMode);
    GameRuntime.current = runtime;
    return runtime;
  }

  /**
   * Validates the unified snapshot against `config`, builds a brand-new runtime, proves the
   * restored runtime re-exports the exact same validated snapshot, and only then adopts it
   * as the static current runtime. On any failure the previous current runtime is untouched.
   * No pause tokens are carried: the new session starts unpaused and manualPauseToken is null.
   */
  public static restoreFromSave(
    raw: unknown,
    config: GameConfigRegistry,
    eventPackRaw?: unknown,
    weatherRulesRaw?: unknown,
    weatherBusinessRulesRaw?: unknown,
  ): GameRuntime {
    // TASK-011A：收集布局回退/迁移诊断（缺失/非法 layout → 默认布局 + 诊断，不拒绝整份存档）。
    if(raw&&typeof raw==="object"&&"schemaVersion" in raw&&(raw.schemaVersion===11||raw.schemaVersion===12||raw.schemaVersion===13||raw.schemaVersion===14||raw.schemaVersion===15||raw.schemaVersion===16||raw.schemaVersion===17||raw.schemaVersion===18||raw.schemaVersion===19||(raw.schemaVersion===20||raw.schemaVersion===21)))config=withPreparedFoodConfig(config);
    if(raw&&typeof raw==="object"&&"schemaVersion" in raw&&(raw.schemaVersion===16||raw.schemaVersion===17||raw.schemaVersion===18||raw.schemaVersion===19||(raw.schemaVersion===20||raw.schemaVersion===21)))config=withEquipmentGrowthConfig(config);
    if(raw&&typeof raw==="object"&&"schemaVersion" in raw&&(raw.schemaVersion===17||raw.schemaVersion===18))config=withBackroomLayoutConfig(config);
    if(raw&&typeof raw==="object"&&"schemaVersion" in raw&&raw.schemaVersion===18)config=withBackroomRestConfig(config);
    if(raw&&typeof raw==="object"&&"schemaVersion" in raw&&(raw.schemaVersion===19||(raw.schemaVersion===20||raw.schemaVersion===21)))config=withDailyOperationsConfig(config);
    if(raw&&typeof raw==="object"&&"schemaVersion" in raw&&(raw.schemaVersion===20||raw.schemaVersion===21))config=withProcurementConfig(config);
    if(raw&&typeof raw==="object"&&"schemaVersion" in raw&&raw.schemaVersion===21)config=withFlexibleBackroomConfig(config);
    if(raw && typeof raw==="object" && "contentVersion" in raw && typeof raw.contentVersion==="string" && raw.contentVersion.endsWith(FIRST_SALE))config=withFirstSaleConfig(config);
    const collectedLayoutDiagnostics: StoreLayoutDiagnostic[] = [];
    const snapshot = validateGameSaveSnapshot(raw, config, weatherRulesRaw, {
      onLayoutDiagnostic: (diagnostic) => collectedLayoutDiagnostics.push(diagnostic),
    });
    let components: RestoredSaveComponents;
    try {
      components = createRestoredSaveComponents(snapshot, config, eventPackRaw, weatherRulesRaw, weatherBusinessRulesRaw);
    } catch (error: unknown) {
      if (error instanceof GameSaveRestoreStageError) {
        const detail = error.originalError instanceof Error ? error.originalError.message : String(error.originalError);
        throw new GameSaveValidationError("SAVE_RESTORE_INVARIANT_FAILED", `$.${error.section}`, `Restored runtime stage failed: ${detail}`);
      }
      throw new GameSaveValidationError("SAVE_RESTORE_INVARIANT_FAILED", "$", `Restored runtime could not be constructed: ${error instanceof Error ? error.message : String(error)}`);
    }
    const runtime = new GameRuntime(
      config, components.session, components.navigation, components.economy, components.customerSimulation,
      components.checkoutService, components.legacyEmployeeAutomation, components.operatingFinance, components.consultationService,
      components.worldEvents, components.weather, components.weatherBusinessRules,
      components.storeLayout,
      components.shopOperation,
      snapshot.uiSequences ?? null,
      [...config.getStoreLayoutDiagnostics(), ...collectedLayoutDiagnostics],
      components.employment,components.employeeRoster,components.storeEnvironment,components.preparedFood,components.foodBridge,components.manualWork,
    );
    // TASK-011C：读档恢复布局后，同一份动态有效区域用于后续移动/交互/切场景；快照内容不变。
    runtime.attachInitialStoreLayoutRuntime(false);
    // Post-construction invariant check before adopting: the real runtime's exports must equal
    // the already-validated snapshot section by section. This also proves no active service,
    // ledger row, reservation, employee task or sequence counter changed during restore.
    let restoredSnapshot: GameSaveSnapshot;
    try {
      restoredSnapshot = runtime.exportSaveSnapshot({
        savedAt: snapshot.savedAt,
        saveId: snapshot.saveId,
        ...(snapshot.uiSequences === undefined ? {} : { uiSequences: snapshot.uiSequences }),
      });
    } catch (error: unknown) {
      throw new GameSaveValidationError("SAVE_RESTORE_INVARIANT_FAILED", "$", `Restored runtime could not be re-exported for invariant checking: ${error instanceof Error ? error.message : String(error)}`);
    }
    for (const section of RUNTIME_SNAPSHOT_SECTION_KEYS) {
      if (canonicalJson(restoredSnapshot[section]) !== canonicalJson(snapshot[section])) {
        throw new GameSaveValidationError(
          "SAVE_RESTORE_INVARIANT_FAILED",
          `$.${section}`,
          `Restored runtime section "${section}" differs from the validated snapshot; refusing to adopt partially restored state.`,
        );
      }
    }
    if (runtime.session.getPauseCount() !== 0 || runtime.isManualPauseActive()) {
      throw new GameSaveValidationError("SAVE_RESTORE_INVARIANT_FAILED", "$.session", "Restored runtime must not contain pause tokens; refusing to adopt paused restore state.");
    }
    // 在原始快照逐段严格复核后，才做旧 025 锁区脚位的兼容处理。
    runtime.recoverLegacyClosedAreaPlayerPosition();
    // TASK-010C：读档后对账活动事件→天气影响。同一事件包下这是幂等 no-op（不影响上面的快照复验）；
    // 若事件包已变化（事件被移除/新增天气效果），按 009C“未知事件保留记录、忽略效果”的语义在采用前修复天气投影。
    try {
      runtime.syncEventWeatherInfluences();
    } catch (error: unknown) {
      throw new GameSaveValidationError(
        "SAVE_RESTORE_INVARIANT_FAILED",
        "$.weather",
        `Event→weather reconciliation failed after restore: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    GameRuntime.current = runtime;
    return runtime;
  }

  /** Captures the complete unified snapshot from this live runtime. `savedAt` is caller supplied. */
  public exportSaveSnapshot(options: CaptureGameSaveOptions): GameSaveSnapshot {
    return captureGameSaveSnapshot(this, options);
  }

  /**
   * TASK-010A read-only weather query API for TASK-010B (visuals) and TASK-010C (economy).
   * `weather` itself is public for the full runtime query/influence API; these three helpers
   * are the stable, snapshot-friendly entry points.
   */
  public getWeatherSnapshot(): WeatherRuntimeSnapshot {
    return this.weather.exportSnapshot();
  }

  /**
   * TASK-011A read-only layout access for TASK-011B (editor) / 011C (navigation): the committed
   * layout snapshot (canonical, detached) and the diagnostics recorded for this runtime
   * (config layout-resource fallback + restore/migration fallback). Draft layouts never appear.
   */
  public getStoreLayoutSnapshot(): StoreLayoutSnapshot {
    return this.storeLayout.exportSnapshot();
  }

  /** TASK-011A：本次运行时创建/读档记录的布局诊断（新局 + 合法 v4 → []）。 */
  public getStoreLayoutDiagnostics(): readonly StoreLayoutDiagnostic[] {
    return this.layoutDiagnostics.map((diagnostic) => ({ ...diagnostic, issues: diagnostic.issues.map((item) => ({ ...item })) }));
  }

  /**
   * TASK-011C：初始化运行时把已提交布局映射为玩家碰撞/交互有效区域（只存于 WorldNavigation 覆盖表，
   * 不修改区域注册表、配置或存档）。新局与读档都调用；重复调用幂等。
   */
  public attachInitialStoreLayoutRuntime(recoverPlayer = true): void {
    const region = buildStoreShopRegion(this.config, this.storeLayout);
    this.navigation.setRegionOverride("scene_shop", region);
    if (recoverPlayer) this.recoverLegacyClosedAreaPlayerPosition();
  }

  private recoverLegacyClosedAreaPlayerPosition(): void {
    const region = this.navigation.getCurrentRegion();
    if (region.id !== "scene_shop") return;
    // 早期 v3 允许站在未开通的北区。只在加载该类冲突时寻找附近合法脚位。
    const location = this.navigation.getLocationSnapshot();
    if (location.regionId === region.id && !isWalkablePosition(region, location.position)) {
      const { x, y } = location.position;
      const closed = region.obstacles.find(o => o.id.startsWith("closed_") &&
        x > o.x - region.collision.halfWidth && x < o.x + o.width + region.collision.halfWidth &&
        y > o.y - region.collision.halfHeight && y < o.y + o.height + region.collision.halfHeight);
      if (closed) {
        const safe = [{ x, y: closed.y - 16 }, { x: 480, y: 150 }, { x: 480, y: 64 }]
          .find(point => isWalkablePosition(region, point));
        if (safe) this.navigation.ensurePlayerWalkable(safe);
      }
    }
  }

  /**
   * TASK-011C：室内装修提交成功后统一对账（在 StoreLayoutService.commitDraft 成功且已通过可达性校验后调用）：
   * 1) 重建玩家碰撞/交互有效区域；
   * 2) 按新布局确定性重建顾客导航路线，并重定位所有在店顾客行程（不改变订单/队列/顾客数/时间/随机）；
   * 3) 若玩家当前站位被新模块占用，回退到入口安全站位（可达性已保证入口净空）。
   * 返回实际生成的新路线与是否重定位玩家；失败抛错（调用方负责提示/回滚策略）。
   */
  public reconcileStoreLayoutAfterCommit(): { readonly route: CustomerRouteDefinition; readonly relocatedPlayer: boolean } {
    const region = buildStoreShopRegion(this.config, this.storeLayout);
    const route = buildStoreDynamicRoute(this.config, this.storeLayout, this.economy.shopId);
    this.navigation.setRegionOverride("scene_shop", region);
    this.customerSimulation.updateRoute(route);
    if(this.employeeRoster)this.employeeRoster.reconcilePhysicalWork();else this.legacyEmployeeAutomation?.reconcilePhysicalWork();
    this.storeEnvironment?.reconcileCommittedLayout();
    let relocatedPlayer = false;
    if (this.navigation.getLocationSnapshot().regionId === "scene_shop") {
      const current = this.navigation.getLocationSnapshot().position;
      if (!isWalkablePosition(region, current)) {
        const fallbacks = [{ x: 480, y: 150 }, { x: 480, y: 128 }, { x: 480, y: 104 }, { x: 480, y: 64 }];
        const safe = fallbacks.find((candidate) => isWalkablePosition(region, candidate));
        if (safe === undefined) throw new Error("STORE_LAYOUT_RECONCILE_NO_SAFE_PLAYER_FALLBACK");
        relocatedPlayer = this.navigation.ensurePlayerWalkable(safe);
      }
    }
    return { route, relocatedPlayer };
  }

  /**
   * TASK-025：编辑器确认的唯一事务入口。先以纯候选快照完成几何 + 可达性（含玩家当前脚位/
   * 候位点/通道）+ 货架容量/品类 + 余额预检；任何一项失败都不改正式布局、草稿、钱包或容器。
   * 成功时先提交布局，再以一次经营结算更新容量/品类并写费用账本；若结算意外失败则回滚布局与草稿。
   */
  public getDraftCharges(): { targetId: string; amountCents: number }[] {
    const draft = this.storeLayout.getDraft();
    if (!draft) return [];
    const candidate = draft.working;
    const definition = this.storeLayout.getDefinition();
    const baseById = new Map(draft.base.instances.map((instance) => [instance.id, instance] as const));
    const fees: { targetId: string; amountCents: number }[] = [];
    for (const instance of candidate.instances) {
      if (instance.spaceId !== "shop_floor" || instance.kind !== "shelf") continue;
      const before = baseById.get(instance.id);
      if (before === undefined || before.catalogId === instance.catalogId) continue;
      const entry = findStoreModuleCatalogEntry(definition, instance.catalogId);
      const cost = entry?.shelfSpecCostCents ?? 0;
      if (cost > 0) fees.push({ targetId: `shelf:${instance.id}:${instance.catalogId}`, amountCents: cost });
    }
    for (const extensionId of candidate.unlockedRegions) {
      if (draft.base.unlockedRegions.includes(extensionId)) continue;
      const extension = definition.extensions.find((item) => item.id === extensionId);
      if (extension !== undefined && extension.costCents > 0) {
        fees.push({ targetId: `extension:${extensionId}`, amountCents: extension.costCents });
      }
    }
    return fees;
  }

  public commitStoreLayoutDraft(): StoreLayoutCommitOutcome {
    if(this.manualWork&&!this.manualWork.canEditLayout())return {ok:false,snapshot:null,issues:[{code:"LAYOUT_CROWD_ACTIVE",path:"$",message:"请完成或取消当前搬运/收银后再装修。"}]};
    const draft = this.storeLayout.getDraft();
    if (draft === null) {
      return { ok: false, snapshot: null, issues: [{ code: "LAYOUT_DRAFT_NOT_ACTIVE", path: "$", message: "没有进行中的装修草稿可提交。" }] };
    }
    const definition = this.storeLayout.getDefinition();
    if (definition.customerCrowdMode && this.customerSimulation.getActiveCustomers().length > 0) {
      return { ok: false, snapshot: null, issues: [{ code: "LAYOUT_CROWD_ACTIVE", path: "$", message: "店内还有顾客，请先停止营业，等顾客离开后再确认装修。" }] };
    }
    const candidateOutcome = buildCommittedLayoutCandidate(draft, definition);
    if (!candidateOutcome.ok) return candidateOutcome;
    const candidate = candidateOutcome.snapshot;
    if(!matchesControlledBackroomFloor(candidate,definition))return {ok:false,snapshot:null,issues:[{code:"LAYOUT_CROWD_ACTIVE",path:"$.layout",message:"后场试验暂固定室内格与仓架；仅允许外观装修。"}]};

    if(definition.flexibleBackroomPlan){
      const warehouse=this.economy.getContainerRecords(this.config.getPrimaryShop().warehouseContainerId).reduce((n,r)=>n+r.quantity,0);
      const proof=this.storeLayout.previewFlexibleBackroom(definition.flexibleBackroomPlan,warehouse,candidate);
      if(!proof.ok)return {ok:false,snapshot:null,issues:proof.issues.map(i=>({code:"LAYOUT_CROWD_ACTIVE",path:"$.layout",message:i.detail,...(i.instanceId?{instanceId:i.instanceId}:{})}))};
      const actors=this.flexibleActorIssues(proof,candidate);
      if(actors.length)return {ok:false,snapshot:null,issues:actors.map(message=>({code:"ACCESS_PLAYER_BLOCKED",path:"$.layout",message}))};
    }
    const location = this.navigation.getLocationSnapshot();
    const shopRegion = this.config.getRegion("scene_shop");
    const accessibility = validateStoreLayoutAccessibility(
      candidate,
      definition,
      location.regionId === "scene_shop"
        ? {
          playerPosition: { x: location.position.x, y: location.position.y },
          playerHalfWidth: shopRegion.collision.halfWidth,
          playerHalfHeight: shopRegion.collision.halfHeight,
        }
        : {},
    );
    if (!accessibility.ok) {
      return { ok: false, snapshot: null, issues: accessibility.issues.map((issue) => ({ ...issue })) };
    }

    const shelfSpecs = resolveStoreShelfSpecs(candidate, definition);
    const shelfBonus = capacityBonusesAtLevel(this.config.getGrowthRules(), this.economy.getShopLevel()).shelf;
    const issues: StoreLayoutIssue[] = [];
    for (const spec of shelfSpecs) {
      const records = this.economy.getContainerRecords(spec.containerId);
      const total = records.reduce((sum, record) => sum + record.quantity, 0);
      const capacity = spec.baseCapacity + shelfBonus;
      if (total > capacity) {
        issues.push({
          code: "LAYOUT_STOCK_OVERFLOW", path: `$.instances[${spec.instanceId}].catalogId`,
          message: `「${spec.containerId}」现有 ${total} 件，超过新规格 ${capacity} 件；请先下架 ${total - capacity} 件再确认。`,
          instanceId: spec.instanceId,
        });
      }
      if (spec.allowedCategoryIds !== null) {
        for (const record of records) {
          if (record.quantity <= 0) continue;
          let categoryId = "";
          try { categoryId = this.config.getItem(record.itemId).categoryId; } catch { categoryId = ""; }
          if (!spec.allowedCategoryIds.includes(categoryId)) {
            issues.push({
              code: "LAYOUT_STOCK_CATEGORY_MISMATCH", path: `$.instances[${spec.instanceId}].catalogId`,
              message: `该货架新规格只收 ${spec.allowedCategoryIds.join(" / ")} 品类；现有 ${record.itemId}（${record.quantity} 件）请先下架不符品类。`,
              instanceId: spec.instanceId,
            });
            break;
          }
        }
      }
    }
    if (issues.length > 0) return { ok: false, snapshot: null, issues };

    const fees = this.getDraftCharges();
    const totalFeeCents = fees.reduce((sum, fee) => sum + fee.amountCents, 0);
    if (totalFeeCents > this.economy.getWalletBalanceCents()) {
      return {
        ok: false, snapshot: null,
        issues: [{
          code: "LAYOUT_INSUFFICIENT_FUNDS", path: "$.settlement",
          message: `余额不足：本次装修需 ${(totalFeeCents / 100).toFixed(2)} 元，钱包 ${(this.economy.getWalletBalanceCents() / 100).toFixed(2)} 元；未扣费、布局未改。`,
        }],
      };
    }

    const before = this.storeLayout.getSnapshot();
    const committed = this.storeLayout.commitDraft();
    if (!committed.ok) return committed;
    try {
      this.economy.settleStoreLayout({
        shopId: this.economy.shopId,
        fees: fees.map((fee) => ({ targetId: fee.targetId, amountCents: fee.amountCents })),
        shelfSpecs: shelfSpecs.map((spec) => ({
          containerId: spec.containerId,
          baseCapacity: spec.baseCapacity,
          allowedCategoryIds: spec.allowedCategoryIds,
        })),
      }, this.session.getTime());
    } catch (error) {
      this.storeLayout.rollbackCommittedSnapshot(before, draft);
      const message = error instanceof Error ? error.message : String(error);
      return {
        ok: false, snapshot: null,
        issues: [{ code: "LAYOUT_SETTLEMENT_FAILED", path: "$.settlement", message: `确认未生效：${message}` }],
      };
    }
    return committed;
  }

  /** Current authoritative effective weather (kind, label, window bounds, remaining minutes). */
  public getCurrentWeather(): CurrentWeatherView {
    return this.weather.getCurrentWeather();
  }

  /** Deterministic exact forecast (no RNG consumption) for display/business pre-reads. */
  public getWeatherForecast(): WeatherForecastView {
    return this.weather.getForecast();
  }

  /**
   * TASK-010C：把活动事件的 `weather_override` 投影幂等同步进 WeatherRuntime（唯一天气权威）。
   * 正常驱动顺序：worldEvents.advanceTo → weather.advanceTo → syncEventWeatherInfluences → customerSimulation…
   * 事件开始 → 加影响；事件结束/被移除 → 移影响并恢复自然天气；不另存第二份天气状态。
   */
  public syncEventWeatherInfluences(): WeatherInfluenceSyncResult {
    return this.eventWeatherInfluenceAdapter.sync(this.worldEvents.getActiveWeatherEffects());
  }

  /** UI counters read from the snapshot used by the most recent restoreFromSave; null for a new game. */
  public getRestoredUiSequences(): UiSequencesSnapshot | null {
    return this.restoredUiSequences === null ? null : { ...this.restoredUiSequences };
  }

  /**
   * TASK-008E-FOLLOWUP：ShopUiController 在场景切换时会随 GameBootstrap 重建，而经济账本中的
   * UI 发出 ID（ui_purchase_N/ui_auto_restock_N/ui_transfer_N/trial_order_N）仍留在同一 runtime。
   * UI 序号属于“本次游玩会话的已消耗 ID 高水位”，必须跟 runtime 跨场景保留，否则新场景的
   * 控制器从 0 开始，下一次自动保存会被 INVALID_UI_SEQUENCES 拒绝（并显示保存失败）。
   */
  private liveUiSequences: UiSequencesSnapshot | null = null;

  /** 最近一次从 ShopUiController 同步的 UI 序号（跨场景高水位；不进入存档字段，快照仍按原契约抓取）。 */
  public getLiveUiSequences(): UiSequencesSnapshot | null {
    return this.liveUiSequences === null ? null : { ...this.liveUiSequences };
  }

  /** 场景切换/每次界面动作后报告当前 UI 序号；逐字段取高水位，避免迟到/较旧的回调把计数器回退。 */
  public rememberUiSequences(raw: UiSequencesSnapshot): void {
    const validated = validateUiSequences(raw, "$.liveUiSequences");
    if (this.liveUiSequences === null) {
      this.liveUiSequences = validated;
      return;
    }
    this.liveUiSequences = {
      purchaseRequestSequence: Math.max(this.liveUiSequences.purchaseRequestSequence, validated.purchaseRequestSequence),
      autoRestockSequence: Math.max(this.liveUiSequences.autoRestockSequence, validated.autoRestockSequence),
      transferSequence: Math.max(this.liveUiSequences.transferSequence, validated.transferSequence),
      trialOrderSequence: Math.max(this.liveUiSequences.trialOrderSequence, validated.trialOrderSequence),
    };
  }

  /**
   * 新建场景时 ShopUiController 的序号基线：优先跨场景 live 高水位，其次读档时快照中的序号；
   * 全新游戏两者都为空（由调用方记下 0 基线）。
   */
  public resolveUiSequenceBaseline(): UiSequencesSnapshot | null {
    if (this.liveUiSequences !== null) return { ...this.liveUiSequences };
    return this.restoredUiSequences === null ? null : { ...this.restoredUiSequences };
  }

  public static peek(): GameRuntime | null {
    return GameRuntime.current;
  }

  public isManualPauseActive(): boolean {
    return this.manualPauseToken !== null;
  }

  public toggleManualPause(): boolean {
    if (this.manualPauseToken === null) {
      this.manualPauseToken = this.session.acquirePause("debug-manual");
      return true;
    }
    this.session.releasePause(this.manualPauseToken);
    this.manualPauseToken = null;
    return false;
  }

  private static buildNewRuntime(
    config: GameConfigRegistry,
    eventPackRaw?: unknown,
    weatherRulesRaw?: unknown,
    weatherBusinessRulesRaw?: unknown,
    roomProfile?: StoreRoomProfile,
    employeeWorkMode?:EmployeeWorkMode,
    customerCrowdMode?:CustomerCrowdMode,
    managementMode?:"management-v1",
    foodMode?:CustomerFoodMode,
    manualWorkMode?:ManualWorkMode,
    soloStartMode?:"solo-start-v1",
    scheduledMode?:"scheduled-work-v1",
    enduranceMode?:"endurance-v1",
    equipmentGrowthMode?:"equipment-growth-v1",
    backroomLayoutMode?:"backroom-layout-v1",
    backroomRestMode?:"backroom-rest-v1",
    dailyOperationsMode?:DailyOperationsMode,
    procurementMode?:"employee-procurement-v1",
    flexibleBackroomMode?:typeof FLEXIBLE_BACKROOM_MODE,
  ): GameRuntime {
    if(dailyOperationsMode&&(!equipmentGrowthMode||backroomLayoutMode||backroomRestMode))throw Error("DAILY_OPERATIONS_REQUIRES_EDITABLE_EQUIPMENT_GROWTH");
    if(flexibleBackroomMode&&!procurementMode)throw Error("FLEXIBLE_BACKROOM_REQUIRES_PROCUREMENT");
    if(!flexibleBackroomMode&&isFlexibleBackroom(config.getStoreLayout()))throw Error("FLEXIBLE_BACKROOM_MODE_REQUIRED");
    if(procurementMode&&!dailyOperationsMode)throw Error("PROCUREMENT_REQUIRES_DAILY_OPERATIONS");
    if(!procurementMode&&config.getProcurementMode())throw Error("PROCUREMENT_MODE_REQUIRED");
    if(!dailyOperationsMode&&config.getDailyOperationsMode())throw Error("DAILY_OPERATIONS_MODE_REQUIRED");
    if(backroomRestMode&&!backroomLayoutMode)throw Error("REST_REQUIRES_BACKROOM");
    if(backroomLayoutMode&&!equipmentGrowthMode)throw Error("BACKROOM_REQUIRES_EQUIPMENT_GROWTH");
    if(!backroomLayoutMode&&isControlledBackroom(config.getStoreLayout()))throw Error("BACKROOM_MODE_REQUIRED");
    if(equipmentGrowthMode&&!enduranceMode)throw Error("EQUIPMENT_GROWTH_REQUIRES_ENDURANCE");
    if(!equipmentGrowthMode&&config.getEquipmentGrowthCatalog())throw Error("EQUIPMENT_GROWTH_MODE_REQUIRED");
    if(enduranceMode&&!scheduledMode)throw Error("ENDURANCE_REQUIRES_SCHEDULER");
    if(scheduledMode&&!soloStartMode)throw Error("SCHEDULER_REQUIRES_SOLO");
    if(soloStartMode&&!manualWorkMode)throw Error("SOLO_REQUIRES_MANUAL_WORK");
    if(manualWorkMode&&(!foodMode||!managementMode||!customerCrowdMode||employeeWorkMode!=="physical-v1"||roomProfile!=="coarse80-v1"))throw Error("MANUAL_WORK_REQUIRES_PREPARED_FOOD");
    if(foodMode){if(!managementMode||!customerCrowdMode)throw Error("FOOD_REQUIRES_MANAGEMENT");config=withPreparedFoodConfig(config);}
    if(equipmentGrowthMode)config=withEquipmentGrowthConfig(config);
    if(backroomLayoutMode)config=withBackroomLayoutConfig(config);
    if(backroomRestMode)config=withBackroomRestConfig(config);
    if(dailyOperationsMode)config=withDailyOperationsConfig(config);
    if(procurementMode)config=withProcurementConfig(config);
    if(flexibleBackroomMode)config=withFlexibleBackroomConfig(config);
    const balance = config.getBalance();
    const session = GameSession.createNew({
      calendarConfig: balance.calendar,
      timeSpeed: { realMillisecondsPerGameMinute: balance.realMillisecondsPerGameMinute },
      initialTime: balance.initialTime,
      randomSeed: balance.initialRandomSeed,
    });
    const initialRegion = config.getRegion(balance.initialRegionId);
    const initialSpawn = initialRegion.spawns.find((spawn) => spawn.id === balance.initialSpawnId);
    if (initialSpawn === undefined) {
      throw new Error(
        `Initial spawn ${balance.initialRegionId}.${balance.initialSpawnId} is not registered.`,
      );
    }
    const navigation = new WorldNavigation(session, config.getRegionRegistry(), {
      moveSpeedUnitsPerSecond: balance.moveSpeedUnitsPerSecond,
      initialLocation: {
        regionId: initialRegion.id,
        position: initialSpawn.position,
        facing: "down",
      },
    });
    // 经营状态与配置/会话/导航同生命周期：跨场景复用，不随 GameBootstrap 重建。
    if(customerCrowdMode&&(roomProfile!=="coarse80-v1"||employeeWorkMode!=="physical-v1"))throw Error("CROWD_REQUIRES_COARSE_PHYSICAL");
    const storeLayout = StoreLayoutService.createNew(customerCrowdMode?deriveCrowdShopDefinition(config.getStoreLayout()):config.getStoreLayout(), roomProfile);
    if(backroomRestMode)storeLayout.applyControlledRest(storeLayout.previewControlledRest(false,0));
    const economy = ShopEconomy.createNew(config, undefined, resolveStoreShelfSpecs(storeLayout.getSnapshot(),storeLayout.getDefinition()));
    const initialTime = session.getTime();
    const initialAbs = initialTime.dayIndex * 1440 + initialTime.minuteOfDay;
    const worldEvents = createNewWorldEventRuntime(config, session, economy, initialAbs, eventPackRaw);
    // TASK-010A：独立天气流在初始分钟引导；不消费 Session 随机，也不改变事件/顾客随机。
    const weather = createNewWeatherRuntime(config, initialAbs, weatherRulesRaw);
    // TASK-010C：天气/季节经营 TUNING 只在这里组合一次（事件→天气→季节各乘一次，不重复叠加）。
    const weatherBusinessRules = resolveWeatherBusinessRules(weatherBusinessRulesRaw, {
      categoryIds: config.getCategories().map((category) => category.id),
    });
    const seasonAt = weatherSeasonResolverFromConfig(config);
    const getAbsMinute = (): number => {
      const current = session.getTime();
      return current.dayIndex * 1440 + current.minuteOfDay;
    };
    // TASK-011A/011C/D/012E：新局初始布局先于顾客策略/路线/定价装配，保证同一布局同时驱动
    // 顾客路线、有效售价、区域增益与玩家碰撞区域；初始布局确定性，不随机生成模块。
    const storeLayoutEffects = createStoreEffectsService(config, storeLayout);
    if(managementMode&&!customerCrowdMode)throw Error("MANAGEMENT_REQUIRES_CROWD");
    const storeEnvironment=managementMode?StoreEnvironmentService.createNew(storeLayout,economy,storeLayoutEffects):undefined;
    const effectivePrice = createCustomerPriceResolver(config, economy, storeLayoutEffects);
    const dynamicRoute = buildStoreDynamicRoute(config, storeLayout, economy.shopId);
    const baseDemandPolicy = new WeatherSeasonCustomerDemandPolicy({
      events: new EventAwareCustomerDemandPolicy(worldEvents),
      weather,
      seasonAt,
      getAbsMinute,
      rules: weatherBusinessRules,
    });
    // TASK-011D/012E：店内区域装饰/店外吸引力作为最外层 modifier 接入（基础事件→天气→季节后再乘布局层）。
    const demandPolicy = new StoreLayoutDemandPolicy(baseDemandPolicy, storeLayoutEffects,storeEnvironment?(containerId,itemId)=>storeEnvironment.additionalOfferAttractionBonusBps(containerId,itemId):undefined);
    const customerQuery: CustomerShopQuery = { getShelfOffers: (shopId: string): readonly ShelfOffer[] => readCustomerShelfOffers(economy, config, shopId, effectivePrice) };
    const customerSimulation = new CustomerStoreSimulation({ shopId: economy.shopId, archetypes: config.getCustomerArchetypes(), spawnRules: config.getCustomerSpawnRules(), route: dynamicRoute,...(customerCrowdMode?{crowdMode:customerCrowdMode}:{}),...(foodMode?{foodMode}:{}), knownCategoryIds: config.getCategories().map((x) => x.id), knownItemIds: config.getItems().map((x) => x.id), knownContainerIds: config.getShop(economy.shopId).shelfContainerIds }, {
      nextUint32: () => session.nextRandomUint32(), nextFloat: () => session.nextRandomFloat(), snapshot: () => session.getSnapshot().random,
    }, customerQuery, new ShopEconomyCustomerGateway(economy, effectivePrice), initialAbs, demandPolicy);
    if(storeEnvironment)customerSimulation.setExperiencePolicy({observeComfortAt:position=>storeEnvironment.observeComfortAt(position),scoreAdjustment:(_c,reason,comfort)=>reason===null?comfort:0});
    const employee = config.getEmployees()[0];
    if (employee === undefined) throw new Error("EMPLOYEE_CONFIG_MISSING");
    const startAbs = initialTime.dayIndex * 1440 + initialTime.minuteOfDay;
    const consultationService = new CustomerConsultationService(economy, config, customerSimulation, economy.shopId, startAbs, effectivePrice);
    if(employeeWorkMode&&roomProfile!=="coarse80-v1")throw Error("EMPLOYEE_PHYSICAL_REQUIRES_COARSE");
    const foodBridge=foodMode?new PreparedFoodRuntimeBridge(storeLayout,customerSimulation):undefined;
    const employment=managementMode?new EmploymentService(economy,config.getFinanceRules(),createEmploymentCandidates(config,!!enduranceMode),startAbs,enduranceMode,!!backroomRestMode||!!flexibleBackroomMode):undefined;
    if(employment&&!soloStartMode&&!employment.hire(employee.id,config.getFinanceRules().employeeDailyWageCents,()=>true))throw Error("INITIAL_EMPLOYMENT_FAILED");
    const manualWork=manualWorkMode?new ManualWorkRuntime(economy,config,session,navigation,storeLayout,soloStartMode?[]:[employee.id],startAbs,scheduledMode):undefined;
    const checkoutService=new CheckoutService(economy,customerSimulation,config,config.getCheckoutRules(),undefined,employment?(id,role)=>employment.speedBps(id,role):undefined,!!manualWork,manualWork?(id,minute)=>manualWork.canEnterCheckout(id,minute):undefined);
    if(soloStartMode)consultationService.enablePhysicalConsultation(storeLayout);
    const employeeAutomation = soloStartMode?null:new EmployeeAutomation(economy, config, customerSimulation, checkoutService, employee, startAbs, consultationService,employeeWorkMode==="physical-v1"?storeLayout:undefined,employment,foodBridge?.cookPort,manualWork?.employeeLane);
    const employeeRoster=employment?new EmployeeWorkRoster(employeeAutomation,employment,economy,config,customerSimulation,checkoutService,consultationService,storeLayout,2,foodBridge?.cookPort,manualWork?.employeeLane,soloStartMode?startAbs:undefined):undefined;
    if(manualWork&&employeeRoster){manualWork.attachCheckout(checkoutService,employeeRoster);if(soloStartMode)manualWork.bindSoloConsultations(consultationService);}
    if(dailyOperationsMode){
      const starter=employment?.getCandidates().find(c=>c.definition.id===employee.id);
      if(!starter||!employeeRoster?.hire(starter,starter.expectedWageCents)||!employeeRoster.setPolicy(employee.id,["cashier"]))throw Error("DAILY_STARTER_EMPLOYEE_FAILED");
    }
    if(procurementMode)manualWork!.enableProcurement(id=>worldEvents.isSupplierAvailable(id));
    if(foodBridge&&employeeRoster)foodBridge.attachRoster(employeeRoster);
    const preparedFood=foodBridge?foodBridge.create(config,economy,startAbs):undefined;
    employeeAutomation?.advanceTo(startAbs);
    // Align checkout's processed minute with the new session even when the employee's default
    // task is not cashier; a fresh runtime is then immediately a valid unified-save capture point.
    checkoutService.advanceTo(startAbs);
    const operatingFinance = new OperatingFinance(economy, config.getFinanceRules(), startAbs,employment);
    const runtime = new GameRuntime(config, session, navigation, economy, customerSimulation, checkoutService, employeeAutomation, operatingFinance, consultationService, worldEvents, weather, weatherBusinessRules, storeLayout, dailyOperationsMode?ShopOperationService.createClosed():ShopOperationService.createOpen(), null, config.getStoreLayoutDiagnostics(),employment,employeeRoster,storeEnvironment,preparedFood,foodBridge,manualWork);
    runtime.attachInitialStoreLayoutRuntime();
    // TASK-010C：新局在初始分钟也可能已有活动天气事件（自定义包）；构建完成即对账一次。
    runtime.syncEventWeatherInfluences();
    return runtime;
  }
}
