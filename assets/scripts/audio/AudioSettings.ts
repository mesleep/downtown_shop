/**
 * TASK-014A — 本地音频设置（只写 localStorage，不进游戏存档/指纹/经营状态；纯 TS，可脱离 cc 单测）。
 * - 默认 enabled=true；musicVolume/sfxVolume 归一化 0..1。
 * - 未知字段/非有限值/损坏 JSON 均回退默认/裁剪；写失败不抛到游戏流程。
 */
import { AUDIO_SETTINGS_STORAGE_KEY } from "./AudioManifest";

export interface AudioSettings {
  readonly enabled: boolean;
  readonly musicVolume: number;
  readonly sfxVolume: number;
}

/**
 * 默认音量说明（实测 GPT 源音频后定）：
 * - BGM 运行版已 +4dB/22.05k 单声道，RMS 约 -17.2dBFS；musicVolume=0.40 → 有效 RMS 约 -25dBFS（安静背景，能听见）。
 * - SFX 峰值约 -7dBFS；sfxVolume=0.70 → 有效峰值约 -10dBFS（明显但不炸）。
 * 与架构初稿示例 0.20/0.55 不同：那是未测量 BGM v2 前的建议；这里以 H5 默认确实可听到为准，HUD 可一键静音。
 */
export const DEFAULT_AUDIO_SETTINGS: AudioSettings = Object.freeze({ enabled: true, musicVolume: 0.40, sfxVolume: 0.70 });

export interface AudioSettingsPort {
  read(): string | null;
  write(raw: string): void;
}

function clamp01(value: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

export function sanitizeAudioSettings(raw: unknown): AudioSettings {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { ...DEFAULT_AUDIO_SETTINGS };
  const record = raw as Record<string, unknown>;
  return {
    enabled: typeof record["enabled"] === "boolean" ? record["enabled"] : DEFAULT_AUDIO_SETTINGS.enabled,
    musicVolume: clamp01(record["musicVolume"] as number, DEFAULT_AUDIO_SETTINGS.musicVolume),
    sfxVolume: clamp01(record["sfxVolume"] as number, DEFAULT_AUDIO_SETTINGS.sfxVolume),
  };
}

export function parseAudioSettings(raw: string | null): AudioSettings {
  if (typeof raw !== "string" || raw.length === 0) return { ...DEFAULT_AUDIO_SETTINGS };
  try {
    return sanitizeAudioSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_AUDIO_SETTINGS };
  }
}

export function serializeAudioSettings(settings: AudioSettings): string {
  const clean = sanitizeAudioSettings(settings);
  return JSON.stringify({ enabled: clean.enabled, musicVolume: clean.musicVolume, sfxVolume: clean.sfxVolume });
}

export function loadAudioSettings(port: AudioSettingsPort | null): AudioSettings {
  if (port === null) return { ...DEFAULT_AUDIO_SETTINGS };
  try {
    return parseAudioSettings(port.read());
  } catch {
    return { ...DEFAULT_AUDIO_SETTINGS };
  }
}

/** @returns 是否写入成功；失败静默（不阻塞游戏）。 */
export function saveAudioSettings(port: AudioSettingsPort | null, settings: AudioSettings): boolean {
  if (port === null) return false;
  try {
    port.write(serializeAudioSettings(settings));
    return true;
  } catch {
    return false;
  }
}

export function applyAudioSettingsPatch(settings: AudioSettings, patch: Partial<AudioSettings>): AudioSettings {
  return sanitizeAudioSettings({ ...settings, ...patch });
}

/** 浏览器 localStorage 适配（GameBootstrap/AudioManager 注入；纯模块不依赖 window）。 */
export function createAudioSettingsPort(storage: Pick<Storage, "getItem" | "setItem"> | null | undefined): AudioSettingsPort | null {
  if (storage === null || storage === undefined || typeof storage.getItem !== "function" || typeof storage.setItem !== "function") return null;
  return {
    read: () => storage.getItem(AUDIO_SETTINGS_STORAGE_KEY),
    write: (raw) => storage.setItem(AUDIO_SETTINGS_STORAGE_KEY, raw),
  };
}
