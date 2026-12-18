/** TASK-008B：初步门店成长配置；不要求实现八级商店，不提前做大型超市地图。 */
export interface GrowthRule {
  readonly fromLevel: number; readonly toLevel: number; readonly upgradeCostCents: number;
  readonly requiredCompletedSales: number; readonly warehouseCapacityBonus: number; readonly shelfCapacityBonus: number;
  readonly unlockEquipmentIds: readonly string[];
}
export interface GrowthRulesConfig { readonly schemaVersion: 1; readonly rules: readonly GrowthRule[]; }
export const DEFAULT_GROWTH_RULES: GrowthRulesConfig = Object.freeze({ schemaVersion: 1, rules: Object.freeze([]) });
export function validateGrowthRules(raw: unknown): GrowthRulesConfig {
  const fail = (d: string): never => { throw new Error(`INVALID_GROWTH_RULES:${d}`); };
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) fail("root");
  const data = raw as { schemaVersion?: unknown; rules?: unknown };
  if (data.schemaVersion !== 1 || !Array.isArray(data.rules)) fail("header");
  const rules: GrowthRule[] = []; const froms = new Set<number>();
  for (const value of data.rules as unknown[]) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) fail("rule");
    const r = value as Record<string, unknown>;
    if (![r.fromLevel, r.toLevel, r.upgradeCostCents, r.requiredCompletedSales, r.warehouseCapacityBonus, r.shelfCapacityBonus].every((x) => Number.isSafeInteger(x) && (x as number) >= 0)
      || (r.fromLevel as number) < 1 || (r.toLevel as number) !== (r.fromLevel as number) + 1 || (r.upgradeCostCents as number) <= 0
      || !Array.isArray(r.unlockEquipmentIds) || !(r.unlockEquipmentIds as unknown[]).every((x) => typeof x === "string" && x.trim() !== "")
      || new Set(r.unlockEquipmentIds as string[]).size !== (r.unlockEquipmentIds as string[]).length
      || froms.has(r.fromLevel as number) || (rules.length > 0 && (r.fromLevel as number) !== rules[rules.length - 1]!.toLevel)) fail("ruleFields");
    froms.add(r.fromLevel as number);
    rules.push(Object.freeze({ fromLevel: r.fromLevel as number, toLevel: r.toLevel as number, upgradeCostCents: r.upgradeCostCents as number,
      requiredCompletedSales: r.requiredCompletedSales as number, warehouseCapacityBonus: r.warehouseCapacityBonus as number,
      shelfCapacityBonus: r.shelfCapacityBonus as number, unlockEquipmentIds: Object.freeze([...(r.unlockEquipmentIds as string[])]) }));
  }
  return Object.freeze({ schemaVersion: 1, rules: Object.freeze(rules) });
}
export function capacityBonusesAtLevel(config: GrowthRulesConfig, level: number): { warehouse: number; shelf: number } {
  let warehouse = 0; let shelf = 0;
  for (const rule of config.rules) if (rule.toLevel <= level) { warehouse += rule.warehouseCapacityBonus; shelf += rule.shelfCapacityBonus; }
  return { warehouse, shelf };
}
