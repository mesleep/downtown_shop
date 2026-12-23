import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { GameSession } from "../session/GameSession";
import {
  cloneDefaultWorldEventPack,
  worldEventValidationContextFromConfig,
} from "./DefaultWorldEventPack";
import { WorldEventRuntime, type WorldEventConditionState } from "./WorldEventRuntime";

/**
 * 组合根辅助：把内容包 + 配置校验上下文 + Session 确定性随机源 + 只读经济条件
 * 装配为 WorldEventRuntime。测试/Event Studio 隔离运行可用自定义 pack，Bootstrap
 * 可传入从 resources/events 读取并校验的 pack；未提供时使用内置三示例包。
 */
export function createWorldEventConditions(economy: ShopEconomy): WorldEventConditionState {
  return {
    getCompletedOrders: (): number => economy.getOrders().filter((order) => order.status === "completed").length,
    getShopLevel: (): number => economy.getShopLevel(),
    getWalletCents: (): number => economy.getWalletBalanceCents(),
  };
}

function eventPackOrBuiltin(raw: unknown): unknown {
  return raw === undefined ? cloneDefaultWorldEventPack() : raw;
}

export function createNewWorldEventRuntime(
  config: GameConfigRegistry,
  session: GameSession,
  economy: ShopEconomy,
  startMinute: number,
  eventPackRaw?: unknown,
): WorldEventRuntime {
  return WorldEventRuntime.createNew(
    eventPackOrBuiltin(eventPackRaw),
    worldEventValidationContextFromConfig(config),
    {
      calendar: config.getBalance().calendar,
      conditions: createWorldEventConditions(economy),
      random: { nextUint32: () => session.nextRandomUint32() },
    },
    startMinute,
  );
}

export function restoreWorldEventRuntime(
  config: GameConfigRegistry,
  session: GameSession,
  economy: ShopEconomy,
  worldEventsSnapshot: unknown,
  eventPackRaw?: unknown,
): WorldEventRuntime {
  return WorldEventRuntime.restoreFromSnapshot(
    eventPackOrBuiltin(eventPackRaw),
    worldEventValidationContextFromConfig(config),
    {
      calendar: config.getBalance().calendar,
      conditions: createWorldEventConditions(economy),
      random: { nextUint32: () => session.nextRandomUint32() },
    },
    worldEventsSnapshot,
  );
}
