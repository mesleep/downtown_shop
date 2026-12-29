/**
 * TASK-010B — pure world visual environment description (presentation-only).
 *
 * Reads the authoritative calendar (season/day) and authoritative weather state (when available),
 * and resolves deterministic tint / ambient-light / weather-overlay / particle + patch settings.
 * Never advances time, never consumes RNG, never writes save or gameplay state. The renderer
 * (`EnvironmentVisualView`) only paints these values; missing art falls back to Graphics tints.
 */
export const ENVIRONMENT_SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type EnvironmentSeason = (typeof ENVIRONMENT_SEASONS)[number];
export const ENVIRONMENT_WEATHER_KINDS = ["sunny", "cloudy", "light_rain", "heavy_rain", "high_heat", "snow"] as const;
export type EnvironmentWeatherKind = (typeof ENVIRONMENT_WEATHER_KINDS)[number];
export const ENVIRONMENT_DAY_PHASES = ["dawn", "day", "dusk", "night"] as const;
export type EnvironmentDayPhase = (typeof ENVIRONMENT_DAY_PHASES)[number];
export type EnvironmentParticleKind = "petal" | "pollen" | "leaf" | "snow" | "rain";

export interface EnvironmentRgba {
  readonly r: number; readonly g: number; readonly b: number; readonly a: number;
}

export interface EnvironmentParticleSpec {
  readonly kind: EnvironmentParticleKind;
  readonly count: number;
  /** vertical fall/drift speed in px per second (presentation only) */
  readonly speed: number;
}

export interface EnvironmentOverlaySpec {
  readonly id: string;
  readonly color: EnvironmentRgba;
}

/** Reusable patch budget per world region (indoor shop sparse; streets denser) per TASK-010B art guidance. */
export function environmentPatchBudget(regionId?: string | null): number {
  if (regionId === "scene_shop") return 4;
  if (regionId === "scene_market") return 6;
  if (regionId === "scene_old_street") return 8;
  return 6;
}

export interface EnvironmentResolveInput {
  /** Authoritative season ID from GameCalendar (`spring|summer|autumn|winter`); unknown → spring. */
  readonly seasonId: string;
  /** Authoritative minute of day 0..1439. */
  readonly minuteOfDay: number;
  /** Authoritative weather kind from the weather runtime; null before weather is available. */
  readonly weatherKind?: string | null;
}

export interface EnvironmentVisualState {
  readonly season: EnvironmentSeason;
  readonly seasonIndex: 0 | 1 | 2 | 3;
  readonly weather: EnvironmentWeatherKind | null;
  readonly dayPhase: EnvironmentDayPhase;
  /** Sprite tint multiplier (255 = unchanged): subtle seasonal palette shift. */
  readonly sceneTint: EnvironmentRgba;
  /** Ambient time-of-day overlay drawn over the world, below HUD/modals. */
  readonly ambientOverlay: EnvironmentOverlaySpec;
  /** Weather overlay (or alpha 0 when none). */
  readonly weatherOverlay: EnvironmentOverlaySpec;
  /** Reusable seasonal ground patch asset key (`season_<key>_patch`). */
  readonly patchKey: EnvironmentSeason;
  /** Presentation particle kinds + counts (seasonal ambient + weather). */
  readonly particles: readonly EnvironmentParticleSpec[];
  /** True during dusk/night; renderer may boost warm lamps/readability overlay. */
  readonly isDim: boolean;
}

const WHITE: EnvironmentRgba = { r: 255, g: 255, b: 255, a: 255 };
const CLEAR: EnvironmentRgba = { r: 255, g: 255, b: 255, a: 0 };

const SEASON_INDEX: Readonly<Record<EnvironmentSeason, 0 | 1 | 2 | 3>> = {
  spring: 0, summer: 1, autumn: 2, winter: 3,
};
const SEASON_TINT: Readonly<Record<EnvironmentSeason, EnvironmentRgba>> = {
  spring: { r: 239, g: 250, b: 228, a: 255 }, // fresh tender green warmth
  summer: { r: 250, g: 249, b: 223, a: 255 }, // bright lush sunlight
  autumn: { r: 250, g: 237, b: 216, a: 255 }, // warm amber dry air
  winter: { r: 230, g: 242, b: 252, a: 255 }, // cool blue daylight
};
const SEASON_PATCH: Readonly<Record<EnvironmentSeason, EnvironmentSeason>> = {
  spring: "spring", summer: "summer", autumn: "autumn", winter: "winter",
};
const SEASON_PARTICLES: Readonly<Record<EnvironmentSeason, readonly EnvironmentParticleSpec[]>> = {
  spring: [{ kind: "petal", count: 6, speed: 18 }],
  summer: [{ kind: "pollen", count: 8, speed: 9 }],
  autumn: [{ kind: "leaf", count: 6, speed: 24 }],
  winter: [{ kind: "snow", count: 7, speed: 22 }],
};

const AMBIENT_OVERLAYS: Readonly<Record<EnvironmentDayPhase, EnvironmentOverlaySpec>> = {
  dawn: { id: "dawn", color: { r: 255, g: 196, b: 142, a: 30 } },
  day: { id: "day", color: CLEAR },
  dusk: { id: "dusk", color: { r: 255, g: 142, b: 82, a: 44 } },
  night: { id: "night", color: { r: 16, g: 28, b: 66, a: 112 } },
};

const WEATHER_VISUALS: Readonly<Record<EnvironmentWeatherKind, { overlay: EnvironmentOverlaySpec; particles: readonly EnvironmentParticleSpec[] }>> = {
  sunny: { overlay: { id: "sunny", color: CLEAR }, particles: [] },
  cloudy: { overlay: { id: "cloudy", color: { r: 118, g: 124, b: 128, a: 24 } }, particles: [] },
  light_rain: {
    overlay: { id: "light_rain", color: { r: 100, g: 132, b: 164, a: 30 } },
    particles: [{ kind: "rain", count: 14, speed: 170 }],
  },
  heavy_rain: {
    overlay: { id: "heavy_rain", color: { r: 54, g: 74, b: 108, a: 66 } },
    particles: [{ kind: "rain", count: 30, speed: 230 }],
  },
  high_heat: {
    overlay: { id: "high_heat", color: { r: 255, g: 166, b: 72, a: 32 } },
    particles: [],
  },
  snow: {
    overlay: { id: "snow", color: { r: 208, g: 228, b: 255, a: 42 } },
    particles: [{ kind: "snow", count: 20, speed: 30 }],
  },
};

/** Map an arbitrary day index to the 28-day season cycle (aligned with GameCalendar). */
export function environmentSeasonForDayIndex(dayIndex: number, daysPerSeason = 28): EnvironmentSeason {
  const safeDay = Number.isFinite(dayIndex) ? Math.max(0, Math.floor(dayIndex)) : 0;
  const span = Number.isFinite(daysPerSeason) && daysPerSeason > 0 ? Math.floor(daysPerSeason) : 28;
  const seasonIndex = Math.floor(safeDay / span) % ENVIRONMENT_SEASONS.length;
  return ENVIRONMENT_SEASONS[seasonIndex] ?? "spring";
}

/** Phase boundaries (minutes of day): dawn 05:00–07:00, day 07:00–17:00, dusk 17:00–19:00, night 19:00–05:00. */
export function environmentDayPhase(minuteOfDay: number): EnvironmentDayPhase {
  const safe = Number.isFinite(minuteOfDay) ? ((Math.floor(minuteOfDay) % 1440) + 1440) % 1440 : 480;
  if (safe >= 300 && safe < 420) return "dawn";
  if (safe >= 420 && safe < 1020) return "day";
  if (safe >= 1020 && safe < 1140) return "dusk";
  return "night";
}

function normalizedSeason(seasonId: string): EnvironmentSeason {
  return (ENVIRONMENT_SEASONS as readonly string[]).includes(seasonId) ? seasonId as EnvironmentSeason : "spring";
}

function normalizedWeather(weatherKind: string | null | undefined): EnvironmentWeatherKind | null {
  if (typeof weatherKind !== "string") return null;
  return (ENVIRONMENT_WEATHER_KINDS as readonly string[]).includes(weatherKind) ? weatherKind as EnvironmentWeatherKind : null;
}

function mergeParticles(seasonal: readonly EnvironmentParticleSpec[], weather: readonly EnvironmentParticleSpec[]): EnvironmentParticleSpec[] {
  const byKind = new Map<EnvironmentParticleKind, EnvironmentParticleSpec>();
  for (const p of [...seasonal, ...weather]) {
    const existing = byKind.get(p.kind);
    byKind.set(p.kind, existing === undefined
      ? { kind: p.kind, count: p.count, speed: p.speed }
      : { kind: p.kind, count: existing.count + p.count, speed: Math.max(existing.speed, p.speed) });
  }
  return Array.from(byKind.values());
}

/** Deterministic resolver: same inputs → identical description; no clocks/random inside. */
export function resolveWorldEnvironment(input: EnvironmentResolveInput): EnvironmentVisualState {
  const season = normalizedSeason(input.seasonId);
  const weather = normalizedWeather(input.weatherKind);
  const dayPhase = environmentDayPhase(input.minuteOfDay);
  const ambient = AMBIENT_OVERLAYS[dayPhase];
  const weatherVisual = weather === null ? null : WEATHER_VISUALS[weather];
  return {
    season,
    seasonIndex: SEASON_INDEX[season],
    weather,
    dayPhase,
    sceneTint: SEASON_TINT[season] ?? WHITE,
    ambientOverlay: ambient,
    weatherOverlay: weatherVisual?.overlay ?? { id: "none", color: CLEAR },
    patchKey: SEASON_PATCH[season],
    particles: mergeParticles(SEASON_PARTICLES[season], weatherVisual?.particles ?? []),
    isDim: dayPhase === "dusk" || dayPhase === "night",
  };
}

/** Stable deterministic pseudo-random 0..1 for cosmetic particle placement (NOT gameplay RNG). */
export function environmentParticleUnit(seed: number, index: number): number {
  let h = (Math.imul((seed | 0) + 0x9e3779b9, 0x85ebca6b) ^ Math.imul((index | 0) + 0x165667b1, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12; h = Math.imul(h, 0x297a2d39) >>> 0; h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
