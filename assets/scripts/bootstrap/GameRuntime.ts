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
  ) {}

  /** 同一运行只加载一次配置；并发调用共享同一次加载，失败后不缓存残缺世界。 */
  public static async getOrLoad(source: ConfigSource): Promise<GameRuntime> {
    if (GameRuntime.current !== null) {
      return GameRuntime.current;
    }
    if (GameRuntime.loading !== null) {
      return GameRuntime.loading;
    }
    const loading = (async (): Promise<GameRuntime> => {
      const config = await new LoadGameConfig(source).execute();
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
      const customerQuery: CustomerShopQuery = { getShelfOffers: (shopId: string): readonly ShelfOffer[] => readCustomerShelfOffers(economy, config, shopId) };
      const initialTime = session.getTime();
      const customerSimulation = new CustomerStoreSimulation({ shopId: economy.shopId, archetypes: config.getCustomerArchetypes(), spawnRules: config.getCustomerSpawnRules(), route: config.getCustomerRoute(economy.shopId), knownCategoryIds: config.getCategories().map((x) => x.id), knownItemIds: config.getItems().map((x) => x.id), knownContainerIds: config.getShop(economy.shopId).shelfContainerIds }, {
        nextUint32: () => session.nextRandomUint32(), nextFloat: () => session.nextRandomFloat(), snapshot: () => session.getSnapshot().random,
      }, customerQuery, new ShopEconomyCustomerGateway(economy), initialTime.dayIndex * 1440 + initialTime.minuteOfDay);
      const checkoutService = new CheckoutService(economy, customerSimulation, config, config.getCheckoutRules());
      const employee = config.getEmployees()[0];
      if (employee === undefined) throw new Error("EMPLOYEE_CONFIG_MISSING");
      const startAbs = initialTime.dayIndex * 1440 + initialTime.minuteOfDay;
      const consultationService = new CustomerConsultationService(economy, config, customerSimulation, economy.shopId, startAbs);
      const employeeAutomation = new EmployeeAutomation(economy, config, customerSimulation, checkoutService, employee, startAbs, consultationService);
      employeeAutomation.advanceTo(startAbs);
      const operatingFinance = new OperatingFinance(economy, config.getFinanceRules(), startAbs);
      const runtime = new GameRuntime(config, session, navigation, economy, customerSimulation, checkoutService, employeeAutomation, operatingFinance, consultationService);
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
}
