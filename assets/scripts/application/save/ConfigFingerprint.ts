import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";

const FNV1A_64_OFFSET_BASIS = 0xcbf29ce484222325n;
const FNV1A_64_PRIME = 0x100000001b3n;
const UINT64_MASK = 0xffffffffffffffffn;

/** Getters always folded into the fingerprint even if prototype reflection is unavailable. */
const REQUIRED_CONFIG_GETTERS = [
  "getManifest",
  "getContentVersion",
  "getBalance",
  "getCategories",
  "getItems",
  "getSuppliers",
  "getEquipment",
  "getShopLevels",
  "getShops",
  "getRegions",
  "getCustomerArchetypes",
  "getCustomerSpawnRules",
  "getCustomerRoutes",
  "getCheckoutRules",
  "getEmployees",
  "getFinanceRules",
  "getGrowthRules",
] as const;

/**
 * Non-data / registry-returning getters that must not enter the hash payload.
 * TASK-011A: the layout definition (default-store-layout.json) and its loader diagnostics are
 * deliberately excluded so that pre-v4 saves — whose fingerprint predates the layout resource —
 * still pass the fingerprint check and can be migrated v3→v4 (layout defaulted deterministically).
 * Layout/catalog drift is handled by layout validation fallback + diagnostics instead; this mirrors
 * the weather rules resource, which is also outside the content fingerprint.
 */
const EXCLUDED_CONFIG_GETTERS = new Set(["getRegionRegistry", "getStoreLayout", "getStoreLayoutDiagnostics"]);

function forEachUtf8Byte(text: string, visit: (byte: number) => void): void {
  for (let index = 0; index < text.length; index += 1) {
    let codePoint = text.charCodeAt(index);
    if (codePoint >= 0xd800 && codePoint <= 0xdbff && index + 1 < text.length) {
      const low = text.charCodeAt(index + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        codePoint = 0x10000 + ((codePoint - 0xd800) << 10) + (low - 0xdc00);
        index += 1;
      }
    }
    if (codePoint < 0x80) {
      visit(codePoint);
    } else if (codePoint < 0x800) {
      visit(0xc0 | (codePoint >> 6));
      visit(0x80 | (codePoint & 0x3f));
    } else if (codePoint < 0x10000) {
      visit(0xe0 | (codePoint >> 12));
      visit(0x80 | ((codePoint >> 6) & 0x3f));
      visit(0x80 | (codePoint & 0x3f));
    } else {
      visit(0xf0 | (codePoint >> 18));
      visit(0x80 | ((codePoint >> 12) & 0x3f));
      visit(0x80 | ((codePoint >> 6) & 0x3f));
      visit(0x80 | (codePoint & 0x3f));
    }
  }
}

/**
 * 64-bit FNV-1a over UTF-8 bytes, pure TypeScript/BigInt (no crypto, no DOM, no Node API).
 * Output is 16 lowercase hex characters; deterministic across platforms.
 */
export function fnv1a64Hex(input: string): string {
  let hash = FNV1A_64_OFFSET_BASIS;
  forEachUtf8Byte(input, (byte) => {
    hash ^= BigInt(byte);
    hash = (hash * FNV1A_64_PRIME) & UINT64_MASK;
  });
  return hash.toString(16).padStart(16, "0");
}

/**
 * Stable JSON: object keys sorted (UTF-16 code-unit order), array order preserved,
 * undefined object members omitted like JSON.stringify. Cycles fail loudly.
 */
export function canonicalJson(value: unknown): string {
  const active = new Set<object>();
  const encode = (input: unknown): string => {
    if (input === null) return "null";
    const kind = typeof input;
    if (kind === "string") return JSON.stringify(input);
    if (kind === "number") return Number.isFinite(input as number) ? JSON.stringify(input) : "null";
    if (kind === "boolean") return input === true ? "true" : "false";
    if (kind === "bigint") return JSON.stringify((input as bigint).toString());
    if (kind === "undefined" || kind === "function" || kind === "symbol") return "null";
    if (Array.isArray(input)) {
      active.add(input);
      try {
        return `[${input.map((item) => encode(item)).join(",")}]`;
      } finally {
        active.delete(input);
      }
    }
    const record = input as Record<string, unknown>;
    if (active.has(record)) throw new Error("CANONICAL_JSON_CYCLE");
    active.add(record);
    try {
      const keys = Object.keys(record)
        .filter((key) => record[key] !== undefined)
        .sort();
      return `{${keys.map((key) => `${JSON.stringify(key)}:${encode(record[key])}`).join(",")}}`;
    } finally {
      active.delete(record);
    }
  };
  return encode(value);
}

function collectZeroArgumentGetters(config: GameConfigRegistry): string[] {
  const names = new Set<string>(REQUIRED_CONFIG_GETTERS);
  const prototype = Object.getPrototypeOf(config) as object | null;
  if (prototype !== null) {
    for (const name of Object.getOwnPropertyNames(prototype)) {
      if (!/^get[A-Z]/.test(name) || EXCLUDED_CONFIG_GETTERS.has(name) || names.has(name)) continue;
      const descriptor = Object.getOwnPropertyDescriptor(prototype, name);
      const candidate = descriptor?.value as unknown;
      if (typeof candidate === "function" && candidate.length === 0) names.add(name);
    }
  }
  return Array.from(names).filter((name) => !EXCLUDED_CONFIG_GETTERS.has(name)).sort();
}

/**
 * Everything the registry exposes that can influence restored state:
 * manifest/contentVersion, balance, categories, items, suppliers, equipment,
 * shop levels, shops, regions, customer archetypes/routes/spawn rules (including
 * consultation fields), checkout rules, employees, finance and growth rules.
 * Any extra zero-argument `get*` getter on the registry is folded in too, so a
 * future config section affects the fingerprint without silently drifting.
 */
export function collectConfigFingerprintData(config: GameConfigRegistry): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const name of collectZeroArgumentGetters(config)) {
    const getter = (config as unknown as Record<string, unknown>)[name];
    if (typeof getter !== "function") continue;
    data[name] = (getter as () => unknown).call(config);
  }
  return data;
}

/** Deterministic content+config fingerprint string, e.g. `fnv1a64:0123456789abcdef`. */
export function computeConfigFingerprint(config: GameConfigRegistry): string {
  const canonical = canonicalJson(collectConfigFingerprintData(config));
  return `fnv1a64:${fnv1a64Hex(canonical)}`;
}
