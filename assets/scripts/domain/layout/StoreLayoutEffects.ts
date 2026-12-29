/**
 * TASK-011D / TASK-012E — StoreLayout 装饰增益纯解析器（无状态、无 RNG、无时间、无 cc/DOM/Node 依赖）。
 *
 * 本文件只做“读取已提交布局快照 → 计算室内局部增益 / 店外店铺级增益”，不修改快照或 definition，
 * 不写存档，也不自行把倍率应用到经济/顾客状态；是否、如何消费由 application 层 modifier pipeline 决定。
 *
 * ## 室内局部增益（TASK-011D，resolveInteriorForOffer）
 * 一条室内装饰效果作用于某个货架容器报出的 offer 当且仅当：
 *  (a) effect.kind ∈ { local_price_multiplier, local_purchase_weight, local_patience_bonus }；
 *  (b) effect.targetTags 与 query.itemTags（item.tags）至少有一个完全相同（区分大小写；空集合永不命中）；
 *  (c) 快照中存在货架实例（目录 kind=shelf、area=interior、shelfContainerId === query.containerId），且该
 *      室内装饰的 footprint 与该货架 footprint（均经 getStoreModuleRect(entry, instance, definition)，
 *      含旋转/前坪以外的世界定位）的矩形最小欧氏距离 <= effect.radiusCells * definition.gridSize。
 *      矩形最小距离 = 两条边的最近距离：重叠/贴边/角接触 = 0；用整数平方距离比较，恰好等于半径也算命中
 *      （闭区间 <=）。不检查隔墙/遮挡，纯几何；多货架共享同一 containerId 时“任一在范围内”即可。
 * - 同一 catalogId 的多个实例（或同一目录里多条同 kind 效果）对同一 offer 只产生一条贡献：
 *   取命中项中 valueBps 最大者；并列时依次取 sourceInstanceId 码元升序、目录 effects 下标升序。
 *   多个实例都在范围内也只计一次。
 * - 不同 catalogId 的贡献相加。
 * - 每个 kind 的合计最后统一封顶：cap(kind) = definition 中所有“室内装饰目录条目”
 *   （kind=decoration、area=interior、spaceId=shop_floor）该 kind 的 capBps 最小值；该 kind 在目录中
 *   不存在则 cap=0。默认资源下：local_price_multiplier=1500、local_purchase_weight=2000、
 *   local_patience_bonus=2000。贡献列表保存每目录被选中项的原始 valueBps；结果字段保存裁剪后的值。
 * - 结果字段：priceBonusBps（0..cap，默认 0..1500；价格倍率 = (10000 + priceBonusBps) / 10000，
 *   例如 500 表示 +5%）；purchaseWeightBonusBps（购买权重乘区 (10000 + bonus) / 10000）；
 *   patienceBonusBps（耐心加值，bps 口径同上）。空/未知 containerId、itemTags 为空、目录未知、
 *   快照缺少对应货架、畸形数值等均安全返回全 0，不抛异常。
 *
 * ## 店外吸引力增益（TASK-012E，resolveExterior）
 * 店外装饰作用于整间店（店铺级聚合）：跨快照中所有 area=exterior（shop_facade + shop_frontage）的装饰
 * 实例，不按坐标/半径筛选（radiusCells 对外部效果仅是面板展示元数据），也不按 targetTags 过滤
 * （targetTags 仅标注面向对象）。室内 kind 出现在店外实例上会被忽略，反之亦然。
 * - kind ∈ { shop_attraction, footfall_weight, first_purchase_intent }。
 * - 同一 catalogId 重复摆放只计一次（按 kind 取最大 valueBps；并列取 sourceInstanceId 码元升序、
 *   目录 effects 下标升序）；不同 catalogId 相加。
 * - 吸引力合并：raw = shop_attraction 原始合计 + footfall_weight 原始合计；上限 cap = 参与贡献的
 *   attraction 效果（两类）中最小 capBps，无贡献则为 0（默认资源 1500）。
 *   `attractionBonusBps` = min(raw, cap) 是玩法使用的封顶合并值（0..cap）。
 *   `footfallWeightBonusBps` / `shopAttractionBonusBps` 是各自 kind 去重后的原始合计，仅供 UI 展示
 *   来源，未单独封顶，二者之和可能大于 `attractionBonusBps`；玩法不得把它们再相加/当乘区使用。
 * - 首购意愿：`firstPurchaseIntentBonusBps` = min(第一类原始合计, 参与贡献的该类效果最小 capBps)，
 *   无贡献则 0（默认 cap 500）。
 * - 贡献列表：每个 catalogId × kind 一条（valueBps 为选中原始值）；`capped=true` 表示该贡献所属的
 *   合计被上限裁剪（原始合计 > 上限）。contributions 顺序固定：kind 顺序（STORE_EXTERIOR_EFFECT_KINDS）
 *   → sourceCatalogId 码元升序 → sourceInstanceId 码元升序。
 * - 空快照、未知 catalogId、未知/畸形 kind 等安全返回全 0，不抛异常。
 *
 * ## UI 辅助 describeInterior
 * 列出快照中所有带 ≥1 条室内 kind 效果的室内装饰实例（按 instanceId 码元升序；即使当前范围内没有
 * 货架也列出），返回实例的 tags（装饰内容标签）与每条室内效果；每条效果附带当前半径内的货架实例 id
 * 与货架容器 id（分别按升序/去重），供装修面板展示来源与受影响货架。
 *
 * ## 确定性 / 不可变性
 * - 输出只由构造时的 definition 与每次调用的 snapshot 决定；不读时间、不取随机；不修改入参。
 * - 每次调用都返回全新对象/数组（贡献的 targetTags 也是拷贝），修改返回值不会影响后续调用结果。
 * - 贡献顺序、并列裁决与 describeInterior 顺序均不依赖 snapshot.instances 的排列顺序。
 * - 构造时缓存目录索引与室内各 kind 上限；调用方不应在构造后修改 definition（类型为 readonly）。
 * - 未知目录、缺少/非数组 effects、未知 kind、畸形数值（NaN/非正 valueBps 等）按无效果忽略，不抛异常。
 */

import {
  type StoreDecorationEffect,
  type StoreDecorationEffectKind,
  type StoreLayoutDefinition,
  type StoreLayoutSnapshot,
  type StoreModuleCatalogEntry,
  type StoreModuleInstance,
  type StoreRect,
} from "./StoreLayoutTypes";
import { getStoreModuleRect } from "./StoreLayoutRules";

/** 室内局部 buff 的三种 kind（顺序即 contributions 的 kind 排序）。 */
export const STORE_INTERIOR_EFFECT_KINDS = [
  "local_price_multiplier",
  "local_purchase_weight",
  "local_patience_bonus",
] as const;
export type StoreInteriorEffectKind = (typeof STORE_INTERIOR_EFFECT_KINDS)[number];

/** 店外店铺级 buff 的三种 kind（顺序即 contributions 的 kind 排序）。 */
export const STORE_EXTERIOR_EFFECT_KINDS = [
  "shop_attraction",
  "footfall_weight",
  "first_purchase_intent",
] as const;
export type StoreExteriorEffectKind = (typeof STORE_EXTERIOR_EFFECT_KINDS)[number];

/** 运行时字符串是否室内效果 kind（UI/集成可用）。 */
export function isStoreInteriorEffectKind(kind: string): kind is StoreInteriorEffectKind {
  return (STORE_INTERIOR_EFFECT_KINDS as readonly string[]).includes(kind);
}

/** 运行时字符串是否店外效果 kind（UI/集成可用）。 */
export function isStoreExteriorEffectKind(kind: string): kind is StoreExteriorEffectKind {
  return (STORE_EXTERIOR_EFFECT_KINDS as readonly string[]).includes(kind);
}

/** 单条被选中（去重后）的增益来源。valueBps 恒为原始值；capped 标记其所属合计是否被上限裁剪。 */
export interface StoreLayoutEffectContribution {
  readonly kind: StoreDecorationEffectKind;
  /** 被选中实例的 id（同 catalogId 多实例时按并列规则选一个）。 */
  readonly sourceInstanceId: string;
  readonly sourceCatalogId: string;
  readonly sourceDisplayName: string;
  readonly targetTags: readonly string[];
  /** 选中效果目录里的原始 valueBps（未按上限裁剪；同一 kind 的贡献相加后统一封顶）。 */
  readonly valueBps: number;
  readonly capBps: number;
  readonly radiusCells: number;
  /** true = 该贡献所属 kind 的原始合计超过上限、被裁剪（原始合计 > 上限）；恰好等于上限时为 false。 */
  readonly capped: boolean;
}

export interface StoreInteriorEffectResult {
  /** 0..cap（默认 0..1500）；价格倍率 = (10000 + priceBonusBps) / 10000。 */
  readonly priceBonusBps: number;
  /** 购买权重加值 bps（(10000 + bonus) / 10000），封顶于该 kind 目录最小 capBps（默认 2000）。 */
  readonly purchaseWeightBonusBps: number;
  /** 耐心加值 bps（默认封顶 2000）。 */
  readonly patienceBonusBps: number;
  /** 每个 catalogId × kind 一条被选中的原始贡献；按 kind 顺序 → catalogId → instanceId 排序。 */
  readonly contributions: readonly StoreLayoutEffectContribution[];
}

export interface StoreExteriorEffectResult {
  /** 玩法使用的封顶合并吸引力：min(shop_attraction + footfall_weight 原始合计, 参与贡献最小 capBps)。 */
  readonly attractionBonusBps: number;
  /** footfall_weight 去重后的原始合计（仅供展示，未单独封顶，可能 > attractionBonusBps）。 */
  readonly footfallWeightBonusBps: number;
  /** shop_attraction 去重后的原始合计（仅供展示，未单独封顶）。 */
  readonly shopAttractionBonusBps: number;
  /** 首购意愿封顶值：min(first_purchase_intent 原始合计, 参与贡献最小 capBps)，默认 cap 500。 */
  readonly firstPurchaseIntentBonusBps: number;
  /** 每个 catalogId × kind 一条被选中的原始贡献；按 kind 顺序 → catalogId → instanceId 排序。 */
  readonly contributions: readonly StoreLayoutEffectContribution[];
}

/** describeInterior：单条室内效果的展示元数据 + 当前在半径内的货架。 */
export interface StoreInteriorEffectSourceEffect {
  readonly kind: StoreInteriorEffectKind;
  readonly targetTags: readonly string[];
  readonly radiusCells: number;
  readonly valueBps: number;
  readonly capBps: number;
  /** 当前半径内（含贴边/重叠）的货架实例 id，按 id 码元升序；无则 []。 */
  readonly inRangeShelfInstanceIds: readonly string[];
  /** 上述货架对应的 shelfContainerId，去重并按码元升序；无则 []。 */
  readonly inRangeShelfContainerIds: readonly string[];
}

/** describeInterior：一个带室内效果的室内装饰实例（按 instanceId 升序返回）。 */
export interface StoreInteriorEffectSource {
  readonly instanceId: string;
  readonly catalogId: string;
  readonly displayName: string;
  /** 装饰目录的内容标签 entry.tags（不是效果 targetTags）。 */
  readonly tags: readonly string[];
  /** 目录中的室内 kind 效果（保持目录顺序），每条附带半径内的货架 id。 */
  readonly effects: readonly StoreInteriorEffectSourceEffect[];
}

interface SelectedEffect<K extends StoreDecorationEffectKind> {
  readonly kind: K;
  readonly instanceId: string;
  readonly catalogId: string;
  readonly displayName: string;
  readonly effectIndex: number;
  readonly targetTags: readonly string[];
  readonly valueBps: number;
  readonly capBps: number;
  readonly radiusCells: number;
}

interface InteriorShelf {
  readonly instanceId: string;
  readonly containerId: string;
  readonly rect: StoreRect;
}

function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function zeroInteriorResult(): StoreInteriorEffectResult {
  return { priceBonusBps: 0, purchaseWeightBonusBps: 0, patienceBonusBps: 0, contributions: [] };
}

function readStringTags(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((tag): tag is string => typeof tag === "string") : [];
}

function readEntryEffects(entry: StoreModuleCatalogEntry): readonly StoreDecorationEffect[] {
  return Array.isArray(entry.effects) ? entry.effects : [];
}

/** 畸形数值（NaN/非正 valueBps/负 radius 等）按无效效果忽略；合法目录校验要求正安全整数。 */
function isUsableEffect(effect: StoreDecorationEffect): boolean {
  return (
    Number.isFinite(effect.valueBps) &&
    effect.valueBps > 0 &&
    Number.isFinite(effect.capBps) &&
    effect.capBps >= 0 &&
    Number.isFinite(effect.radiusCells) &&
    effect.radiusCells >= 0
  );
}

function hasIntersectingTag(effectTags: readonly string[], itemTags: readonly string[]): boolean {
  if (effectTags.length === 0 || itemTags.length === 0) return false;
  const itemTagSet = new Set(itemTags);
  return effectTags.some((tag) => itemTagSet.has(tag));
}

/**
 * 两轴对齐矩形的最小欧氏距离平方（px²）：边到边最近距离；重叠/贴边/角接触 = 0。
 * 坐标为整数时结果为精确整数，便于用 `<= radiusPx * radiusPx` 判断闭区间半径。
 */
function squaredDistanceBetweenRects(a: StoreRect, b: StoreRect): number {
  const dx = Math.max(0, a.x - (b.x + b.width), b.x - (a.x + a.width));
  const dy = Math.max(0, a.y - (b.y + b.height), b.y - (a.y + a.height));
  return dx * dx + dy * dy;
}

/** 闭区间半径判定：距离 <= radiusPx 命中（含恰好贴边/等于半径）；负半径/NaN 恒不命中。 */
function isRectWithinRadiusPx(a: StoreRect, b: StoreRect, radiusPx: number): boolean {
  if (!Number.isFinite(radiusPx) || radiusPx < 0) return false;
  return squaredDistanceBetweenRects(a, b) <= radiusPx * radiusPx;
}

/**
 * 候选是否优于已选：valueBps 大者优先；并列时实例 id 码元升序；再并列时目录 effects 下标升序。
 * 与快照顺序无关，保证确定性。
 */
function isBetterSelection<K extends StoreDecorationEffectKind>(candidate: SelectedEffect<K>, current: SelectedEffect<K>): boolean {
  if (candidate.valueBps !== current.valueBps) return candidate.valueBps > current.valueBps;
  const byInstanceId = compareCodeUnits(candidate.instanceId, current.instanceId);
  if (byInstanceId !== 0) return byInstanceId < 0;
  return candidate.effectIndex < current.effectIndex;
}

function toContribution(candidate: SelectedEffect<StoreDecorationEffectKind>, capped: boolean): StoreLayoutEffectContribution {
  return {
    kind: candidate.kind,
    sourceInstanceId: candidate.instanceId,
    sourceCatalogId: candidate.catalogId,
    sourceDisplayName: candidate.displayName,
    targetTags: [...candidate.targetTags],
    valueBps: candidate.valueBps,
    capBps: candidate.capBps,
    radiusCells: candidate.radiusCells,
    capped,
  };
}

function byKindCatalogAndInstance<K extends StoreDecorationEffectKind>(
  kindOrder: readonly K[],
): (a: SelectedEffect<K>, b: SelectedEffect<K>) => number {
  return (a, b) => {
    const kindDelta = kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind);
    if (kindDelta !== 0) return kindDelta;
    const catalogDelta = compareCodeUnits(a.catalogId, b.catalogId);
    if (catalogDelta !== 0) return catalogDelta;
    const instanceDelta = compareCodeUnits(a.instanceId, b.instanceId);
    if (instanceDelta !== 0) return instanceDelta;
    return a.effectIndex - b.effectIndex;
  };
}

/**
 * 纯函数式装饰增益解析器：构造时索引 definition 的目录与室内上限；每次解析只读 snapshot。
 * 实例可按 definition 共享；不持有可变业务状态。
 */
export class StoreLayoutEffects {
  private readonly definition: StoreLayoutDefinition;
  private readonly catalogById: ReadonlyMap<string, StoreModuleCatalogEntry>;
  private readonly interiorCapsBps: Readonly<Record<StoreInteriorEffectKind, number>>;

  public constructor(definition: StoreLayoutDefinition) {
    this.definition = definition;
    const catalogById = new Map<string, StoreModuleCatalogEntry>();
    const caps = new Map<StoreInteriorEffectKind, number>();
    for (const entry of definition.modules) {
      if (!catalogById.has(entry.id)) catalogById.set(entry.id, entry);
      if (entry.kind !== "decoration" || entry.area !== "interior" || entry.spaceId !== "shop_floor") continue;
      for (const effect of readEntryEffects(entry)) {
        if (!isStoreInteriorEffectKind(effect.kind) || !isUsableEffect(effect)) continue;
        const current = caps.get(effect.kind);
        caps.set(effect.kind, current === undefined ? effect.capBps : Math.min(current, effect.capBps));
      }
    }
    this.catalogById = catalogById;
    this.interiorCapsBps = {
      local_price_multiplier: caps.get("local_price_multiplier") ?? 0,
      local_purchase_weight: caps.get("local_purchase_weight") ?? 0,
      local_patience_bonus: caps.get("local_patience_bonus") ?? 0,
    };
  }

  /**
   * 室内局部增益：给定货架容器 containerId 与商品标签 itemTags，返回作用于该 offer 的
   * 价格 / 购买权重 / 耐心加值（bps，已按 kind 封顶）及被选中的原始来源贡献。
   */
  public resolveInteriorForOffer(
    snapshot: StoreLayoutSnapshot,
    query: { readonly containerId: string; readonly itemTags: readonly string[] },
  ): StoreInteriorEffectResult {
    const containerId = query.containerId;
    if (typeof containerId !== "string" || containerId === "") return zeroInteriorResult();
    const itemTags = readStringTags(query.itemTags);
    const instances: readonly StoreModuleInstance[] = Array.isArray(snapshot.instances) ? snapshot.instances : [];

    // (b) 快照中持有该 containerId 的室内货架（可能多个；任一在半径内即命中）。
    const shelfRects: StoreRect[] = [];
    for (const instance of instances) {
      if (instance.area !== "interior" || instance.spaceId !== "shop_floor") continue;
      const entry = this.catalogById.get(instance.catalogId);
      if (entry === undefined || entry.kind !== "shelf" || entry.area !== "interior" || entry.spaceId !== "shop_floor") continue;
      if (entry.shelfContainerId !== containerId) continue;
      shelfRects.push(getStoreModuleRect(entry, instance, this.definition));
    }
    if (shelfRects.length === 0) return zeroInteriorResult();

    const selectedByKind = new Map<StoreInteriorEffectKind, Map<string, SelectedEffect<StoreInteriorEffectKind>>>();
    for (const instance of instances) {
      if (instance.area !== "interior" || instance.spaceId !== "shop_floor") continue;
      const entry = this.catalogById.get(instance.catalogId);
      if (entry === undefined || entry.kind !== "decoration" || entry.area !== "interior" || entry.spaceId !== "shop_floor") continue;
      const effects = readEntryEffects(entry);
      const decoRect = getStoreModuleRect(entry, instance, this.definition);
      for (let effectIndex = 0; effectIndex < effects.length; effectIndex += 1) {
        const effect = effects[effectIndex]!;
        if (!isStoreInteriorEffectKind(effect.kind)) continue;
        if (!isUsableEffect(effect)) continue;
        const targetTags = readStringTags(effect.targetTags);
        // (a) 效果目标标签必须与商品标签有交集。
        if (!hasIntersectingTag(targetTags, itemTags)) continue;
        // (b) 装饰 rect 与货架 rect 的边到边欧氏距离 <= radiusCells * gridSize（闭区间）。
        const radiusPx = effect.radiusCells * this.definition.gridSize;
        const isInRange = shelfRects.some((shelfRect) => isRectWithinRadiusPx(decoRect, shelfRect, radiusPx));
        if (!isInRange) continue;
        const candidate: SelectedEffect<StoreInteriorEffectKind> = {
          kind: effect.kind,
          instanceId: instance.id,
          catalogId: instance.catalogId,
          displayName: entry.displayName,
          effectIndex,
          targetTags,
          valueBps: effect.valueBps,
          capBps: effect.capBps,
          radiusCells: effect.radiusCells,
        };
        let byCatalog = selectedByKind.get(effect.kind);
        if (byCatalog === undefined) {
          byCatalog = new Map<string, SelectedEffect<StoreInteriorEffectKind>>();
          selectedByKind.set(effect.kind, byCatalog);
        }
        const current = byCatalog.get(instance.catalogId);
        if (current === undefined || isBetterSelection(candidate, current)) byCatalog.set(instance.catalogId, candidate);
      }
    }

    const rawByKind: Record<StoreInteriorEffectKind, number> = {
      local_price_multiplier: 0,
      local_purchase_weight: 0,
      local_patience_bonus: 0,
    };
    const candidates: SelectedEffect<StoreInteriorEffectKind>[] = [];
    for (const kind of STORE_INTERIOR_EFFECT_KINDS) {
      const byCatalog = selectedByKind.get(kind);
      if (byCatalog === undefined) continue;
      for (const candidate of byCatalog.values()) {
        candidates.push(candidate);
        rawByKind[kind] += candidate.valueBps;
      }
    }

    const effectiveByKind: Record<StoreInteriorEffectKind, number> = {
      local_price_multiplier: 0,
      local_purchase_weight: 0,
      local_patience_bonus: 0,
    };
    const cappedByKind: Record<StoreInteriorEffectKind, boolean> = {
      local_price_multiplier: false,
      local_purchase_weight: false,
      local_patience_bonus: false,
    };
    for (const kind of STORE_INTERIOR_EFFECT_KINDS) {
      const capBps = this.interiorCapsBps[kind];
      const rawBps = rawByKind[kind];
      effectiveByKind[kind] = Math.max(0, Math.min(rawBps, capBps));
      cappedByKind[kind] = rawBps > capBps;
    }

    candidates.sort(byKindCatalogAndInstance(STORE_INTERIOR_EFFECT_KINDS));
    return {
      priceBonusBps: effectiveByKind.local_price_multiplier,
      purchaseWeightBonusBps: effectiveByKind.local_purchase_weight,
      patienceBonusBps: effectiveByKind.local_patience_bonus,
      contributions: candidates.map((candidate) => toContribution(candidate, cappedByKind[candidate.kind])),
    };
  }

  /**
   * 店外店铺级吸引力：跨快照所有 exterior 装饰（facade + frontage）聚合；同 catalogId 去重、
   * 不同 catalogId 相加、吸引力合并封顶；详见文件头。空/未知目录安全返回全 0。
   */
  public resolveExterior(snapshot: StoreLayoutSnapshot): StoreExteriorEffectResult {
    const instances: readonly StoreModuleInstance[] = Array.isArray(snapshot.instances) ? snapshot.instances : [];
    const selectedByKind = new Map<StoreExteriorEffectKind, Map<string, SelectedEffect<StoreExteriorEffectKind>>>();
    for (const instance of instances) {
      if (instance.area !== "exterior") continue;
      if (instance.spaceId !== "shop_facade" && instance.spaceId !== "shop_frontage") continue;
      const entry = this.catalogById.get(instance.catalogId);
      if (entry === undefined || entry.kind !== "decoration" || entry.area !== "exterior") continue;
      const effects = readEntryEffects(entry);
      for (let effectIndex = 0; effectIndex < effects.length; effectIndex += 1) {
        const effect = effects[effectIndex]!;
        if (!isStoreExteriorEffectKind(effect.kind)) continue;
        if (!isUsableEffect(effect)) continue;
        const candidate: SelectedEffect<StoreExteriorEffectKind> = {
          kind: effect.kind,
          instanceId: instance.id,
          catalogId: instance.catalogId,
          displayName: entry.displayName,
          effectIndex,
          targetTags: readStringTags(effect.targetTags),
          valueBps: effect.valueBps,
          capBps: effect.capBps,
          radiusCells: effect.radiusCells,
        };
        let byCatalog = selectedByKind.get(effect.kind);
        if (byCatalog === undefined) {
          byCatalog = new Map<string, SelectedEffect<StoreExteriorEffectKind>>();
          selectedByKind.set(effect.kind, byCatalog);
        }
        const current = byCatalog.get(instance.catalogId);
        if (current === undefined || isBetterSelection(candidate, current)) byCatalog.set(instance.catalogId, candidate);
      }
    }

    let footfallWeightBonusBps = 0;
    let shopAttractionBonusBps = 0;
    let attractionRawBps = 0;
    let attractionCapBps = 0;
    let hasAttraction = false;
    let firstPurchaseRawBps = 0;
    let firstPurchaseCapBps = 0;
    let hasFirstPurchase = false;
    const candidates: SelectedEffect<StoreExteriorEffectKind>[] = [];
    for (const kind of STORE_EXTERIOR_EFFECT_KINDS) {
      const byCatalog = selectedByKind.get(kind);
      if (byCatalog === undefined) continue;
      for (const candidate of byCatalog.values()) {
        candidates.push(candidate);
        if (kind === "shop_attraction") {
          shopAttractionBonusBps += candidate.valueBps;
          attractionRawBps += candidate.valueBps;
          attractionCapBps = hasAttraction ? Math.min(attractionCapBps, candidate.capBps) : candidate.capBps;
          hasAttraction = true;
        } else if (kind === "footfall_weight") {
          footfallWeightBonusBps += candidate.valueBps;
          attractionRawBps += candidate.valueBps;
          attractionCapBps = hasAttraction ? Math.min(attractionCapBps, candidate.capBps) : candidate.capBps;
          hasAttraction = true;
        } else {
          firstPurchaseRawBps += candidate.valueBps;
          firstPurchaseCapBps = hasFirstPurchase ? Math.min(firstPurchaseCapBps, candidate.capBps) : candidate.capBps;
          hasFirstPurchase = true;
        }
      }
    }

    const attractionBonusBps = hasAttraction ? Math.max(0, Math.min(attractionRawBps, attractionCapBps)) : 0;
    const firstPurchaseIntentBonusBps = hasFirstPurchase ? Math.max(0, Math.min(firstPurchaseRawBps, firstPurchaseCapBps)) : 0;
    const attractionCapped = hasAttraction && attractionRawBps > attractionCapBps;
    const firstPurchaseCapped = hasFirstPurchase && firstPurchaseRawBps > firstPurchaseCapBps;

    candidates.sort(byKindCatalogAndInstance(STORE_EXTERIOR_EFFECT_KINDS));
    return {
      attractionBonusBps,
      footfallWeightBonusBps,
      shopAttractionBonusBps,
      firstPurchaseIntentBonusBps,
      contributions: candidates.map((candidate) =>
        toContribution(candidate, candidate.kind === "first_purchase_intent" ? firstPurchaseCapped : attractionCapped),
      ),
    };
  }

  /**
   * UI 辅助：返回快照中所有带室内效果（三种室内 kind 之一）的室内装饰实例，按 instanceId 升序；
   * 每条效果附带当前半径内（闭区间，基于货架 footprint 矩形）的货架实例 id 与容器 id。
   */
  public describeInterior(snapshot: StoreLayoutSnapshot): readonly StoreInteriorEffectSource[] {
    const instances: readonly StoreModuleInstance[] = Array.isArray(snapshot.instances) ? snapshot.instances : [];
    const shelves: InteriorShelf[] = [];
    for (const instance of instances) {
      if (instance.area !== "interior" || instance.spaceId !== "shop_floor") continue;
      const entry = this.catalogById.get(instance.catalogId);
      if (entry === undefined || entry.kind !== "shelf" || entry.area !== "interior" || entry.spaceId !== "shop_floor") continue;
      if (typeof entry.shelfContainerId !== "string" || entry.shelfContainerId === "") continue;
      shelves.push({
        instanceId: instance.id,
        containerId: entry.shelfContainerId,
        rect: getStoreModuleRect(entry, instance, this.definition),
      });
    }
    shelves.sort((a, b) => compareCodeUnits(a.instanceId, b.instanceId));

    const sources: StoreInteriorEffectSource[] = [];
    for (const instance of instances) {
      if (instance.area !== "interior" || instance.spaceId !== "shop_floor") continue;
      const entry = this.catalogById.get(instance.catalogId);
      if (entry === undefined || entry.kind !== "decoration" || entry.area !== "interior" || entry.spaceId !== "shop_floor") continue;
      const effects = readEntryEffects(entry);
      const decoRect = getStoreModuleRect(entry, instance, this.definition);
      const describedEffects: StoreInteriorEffectSourceEffect[] = [];
      for (const effect of effects) {
        if (!isStoreInteriorEffectKind(effect.kind) || !isUsableEffect(effect)) continue;
        const radiusPx = effect.radiusCells * this.definition.gridSize;
        const inRange = shelves.filter((shelf) => isRectWithinRadiusPx(decoRect, shelf.rect, radiusPx));
        const containerIds = Array.from(new Set(inRange.map((shelf) => shelf.containerId))).sort(compareCodeUnits);
        describedEffects.push({
          kind: effect.kind,
          targetTags: readStringTags(effect.targetTags),
          radiusCells: effect.radiusCells,
          valueBps: effect.valueBps,
          capBps: effect.capBps,
          inRangeShelfInstanceIds: inRange.map((shelf) => shelf.instanceId),
          inRangeShelfContainerIds: containerIds,
        });
      }
      if (describedEffects.length === 0) continue;
      sources.push({
        instanceId: instance.id,
        catalogId: instance.catalogId,
        displayName: entry.displayName,
        tags: readStringTags(entry.tags),
        effects: describedEffects,
      });
    }
    sources.sort((a, b) => compareCodeUnits(a.instanceId, b.instanceId));
    return sources;
  }
}
