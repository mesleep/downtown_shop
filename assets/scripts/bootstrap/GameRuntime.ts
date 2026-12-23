import type { ConfigSource } from "../application/config/ConfigSource";
import { LoadGameConfig } from "../application/config/LoadGameConfig";
import { GameSession } from "../application/session/GameSession";
import { WorldNavigation } from "../application/world/WorldNavigation";
import type { GameConfigRegistry } from "../domain/config/ConfigRegistry";
import { ShopEconomy } from "../domain/shop/ShopEconomy";
import type { CustomerShopQuery, ShelfOffer } from "../domain/customer/CustomerSimulation";
import { CustomerStoreSimulation } from "../domain/customer/CustomerStoreSimulation";
import { ShopEconomyCustomerGateway } from "../application/customer/ShopEconomyCustomerGateway";
import { CheckoutService } from "../application/shop/CheckoutService";
import { EmployeeAutomation } from "../application/employee/EmployeeAutomation";
import { OperatingFinance } from "../application/finance/OperatingFinance";
import { readCustomerShelfOffers } from "../application/customer/CustomerShopOffers";
import { CustomerConsultationService } from "../application/customer/CustomerConsultationService";
import { canonicalJson } from "../application/save/ConfigFingerprint";
import { GameSaveValidationError } from "../application/save/GameSaveErrors";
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
import { createNewWeatherRuntime } from "../application/weather/WeatherBootstrap";
import type { WeatherRuntime } from "../application/weather/WeatherRuntime";
import type {
  CurrentWeatherView,
  WeatherForecastView,
  WeatherRuntimeSnapshot,
} from "../domain/weather/WeatherTypes";

const RUNTIME_SNAPSHOT_SECTION_KEYS = [
  "session", "navigation", "economy", "customerSimulation", "checkout", "employee", "finance", "consultation", "worldEvents", "weather",
] as const;

/**
 * 明确的单游戏会话/配置所有者。只在运行期模块存在，不写存档、不依赖场景节点；
 * 场景切换时 GameBootstrap 重建，但配置注册表、GameSession、WorldNavigation 保持同一实例。
 */
export class GameRuntime {
  private static current: GameRuntime | null = null;
  private static loading: Promise<GameRuntime> | null = null;
  private manualPauseToken: string | null = null;

  private constructor(
    public readonly config: GameConfigRegistry,
    public readonly session: GameSession,
    public readonly navigation: WorldNavigation,
    public readonly economy: ShopEconomy,
    public readonly customerSimulation: CustomerStoreSimulation,
    public readonly checkoutService: CheckoutService,
    public readonly employeeAutomation: EmployeeAutomation,
    public readonly operatingFinance: OperatingFinance,
    public readonly consultationService: CustomerConsultationService,
    public readonly worldEvents: WorldEventRuntime,
    public readonly weather: WeatherRuntime,
    private readonly restoredUiSequences: UiSequencesSnapshot | null = null,
  ) {}

  /** Load config without creating a runtime; lets the save menu validate a slot before choosing new-game vs restore. */
  public static async loadConfig(source: ConfigSource): Promise<GameConfigRegistry> {
    return new LoadGameConfig(source).execute();
  }

  /** 同一运行只加载一次配置；并发调用共享同一次加载，失败后不缓存残缺世界。 */
  public static async getOrLoad(
    source: ConfigSource,
    eventPackInput?: unknown | (() => Promise<unknown>),
    weatherRulesInput?: unknown | (() => Promise<unknown>),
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
      const runtime = GameRuntime.buildNewRuntime(config, eventPackRaw, weatherRulesRaw);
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
  public static createNewFromConfig(config: GameConfigRegistry, eventPackRaw?: unknown, weatherRulesRaw?: unknown): GameRuntime {
    const runtime = GameRuntime.buildNewRuntime(config, eventPackRaw, weatherRulesRaw);
    GameRuntime.current = runtime;
    return runtime;
  }

  /**
   * Validates the unified snapshot against `config`, builds a brand-new runtime, proves the
   * restored runtime re-exports the exact same validated snapshot, and only then adopts it
   * as the static current runtime. On any failure the previous current runtime is untouched.
   * No pause tokens are carried: the new session starts unpaused and manualPauseToken is null.
   */
  public static restoreFromSave(raw: unknown, config: GameConfigRegistry, eventPackRaw?: unknown, weatherRulesRaw?: unknown): GameRuntime {
    const snapshot = validateGameSaveSnapshot(raw, config, weatherRulesRaw);
    let components: RestoredSaveComponents;
    try {
      components = createRestoredSaveComponents(snapshot, config, eventPackRaw, weatherRulesRaw);
    } catch (error: unknown) {
      if (error instanceof GameSaveRestoreStageError) {
        const detail = error.originalError instanceof Error ? error.originalError.message : String(error.originalError);
        throw new GameSaveValidationError("SAVE_RESTORE_INVARIANT_FAILED", `$.${error.section}`, `Restored runtime stage failed: ${detail}`);
      }
      throw new GameSaveValidationError("SAVE_RESTORE_INVARIANT_FAILED", "$", `Restored runtime could not be constructed: ${error instanceof Error ? error.message : String(error)}`);
    }
    const runtime = new GameRuntime(
      config, components.session, components.navigation, components.economy, components.customerSimulation,
      components.checkoutService, components.employeeAutomation, components.operatingFinance, components.consultationService,
      components.worldEvents, components.weather,
      snapshot.uiSequences ?? null,
    );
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

  /** Current authoritative effective weather (kind, label, window bounds, remaining minutes). */
  public getCurrentWeather(): CurrentWeatherView {
    return this.weather.getCurrentWeather();
  }

  /** Deterministic exact forecast (no RNG consumption) for display/business pre-reads. */
  public getWeatherForecast(): WeatherForecastView {
    return this.weather.getForecast();
  }

  /** UI counters read from the snapshot used by the most recent restoreFromSave; null for a new game. */
  public getRestoredUiSequences(): UiSequencesSnapshot | null {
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

  private static buildNewRuntime(config: GameConfigRegistry, eventPackRaw?: unknown, weatherRulesRaw?: unknown): GameRuntime {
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
    const economy = ShopEconomy.createNew(config);
    const initialTime = session.getTime();
    const initialAbs = initialTime.dayIndex * 1440 + initialTime.minuteOfDay;
    const worldEvents = createNewWorldEventRuntime(config, session, economy, initialAbs, eventPackRaw);
    // TASK-010A：独立天气流在初始分钟引导；不消费 Session 随机，也不改变事件/顾客随机。
    const weather = createNewWeatherRuntime(config, initialAbs, weatherRulesRaw);
    const demandPolicy = new EventAwareCustomerDemandPolicy(worldEvents);
    const customerQuery: CustomerShopQuery = { getShelfOffers: (shopId: string): readonly ShelfOffer[] => readCustomerShelfOffers(economy, config, shopId) };
    const customerSimulation = new CustomerStoreSimulation({ shopId: economy.shopId, archetypes: config.getCustomerArchetypes(), spawnRules: config.getCustomerSpawnRules(), route: config.getCustomerRoute(economy.shopId), knownCategoryIds: config.getCategories().map((x) => x.id), knownItemIds: config.getItems().map((x) => x.id), knownContainerIds: config.getShop(economy.shopId).shelfContainerIds }, {
      nextUint32: () => session.nextRandomUint32(), nextFloat: () => session.nextRandomFloat(), snapshot: () => session.getSnapshot().random,
    }, customerQuery, new ShopEconomyCustomerGateway(economy), initialAbs, demandPolicy);
    const checkoutService = new CheckoutService(economy, customerSimulation, config, config.getCheckoutRules());
    const employee = config.getEmployees()[0];
    if (employee === undefined) throw new Error("EMPLOYEE_CONFIG_MISSING");
    const startAbs = initialTime.dayIndex * 1440 + initialTime.minuteOfDay;
    const consultationService = new CustomerConsultationService(economy, config, customerSimulation, economy.shopId, startAbs);
    const employeeAutomation = new EmployeeAutomation(economy, config, customerSimulation, checkoutService, employee, startAbs, consultationService);
    employeeAutomation.advanceTo(startAbs);
    // Align checkout's processed minute with the new session even when the employee's default
    // task is not cashier; a fresh runtime is then immediately a valid unified-save capture point.
    checkoutService.advanceTo(startAbs);
    const operatingFinance = new OperatingFinance(economy, config.getFinanceRules(), startAbs);
    return new GameRuntime(config, session, navigation, economy, customerSimulation, checkoutService, employeeAutomation, operatingFinance, consultationService, worldEvents, weather);
  }
}
