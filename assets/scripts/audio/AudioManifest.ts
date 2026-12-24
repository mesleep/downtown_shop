/**
 * TASK-014A/B — 首版音频清单与事件映射（纯数据/纯 TS，不 import cc/DOM）。
 *
 * 首版目标（架构师 6.2 Sol 极高 2026-12-25 01:45 回复）：
 * - 1 首共用主 BGM（开始菜单/杂货店/老街/农贸市场；切场景不重启）+ 8 个核心 SFX；
 * - 音频只作为表现层订阅者：不参与随机、不写玩法/存档、不改变经济/顾客/事件状态；
 * - 全部音频为 ChatGPT 音频生成工具按用户要求生成的原创素材；离线后处理见 art-source/audio-v1/。
 */
export const AUDIO_SETTINGS_STORAGE_KEY = "xiaocheng_audio_settings_v1";

export const AUDIO_BGM = {
  id: "bgm_town_shop",
  displayName: "小镇商店主题",
  resourcePath: "audio/bgm/bgm_town_shop_v1",
  loop: true,
} as const;

export type AudioEventName =
  | "ui.click"
  | "ui.confirm"
  | "ui.cancel"
  | "door.enter"
  | "checkout.complete"
  | "purchase.complete"
  | "restock.complete"
  | "ui.blocked";

export type AudioSfxId =
  | "ui_click"
  | "ui_confirm"
  | "ui_cancel"
  | "door_enter"
  | "cash_coin"
  | "purchase_done"
  | "restock_done"
  | "ui_error";

export interface AudioSfxDefinition {
  readonly id: AudioSfxId;
  readonly displayName: string;
  readonly resourcePath: string;
  /** 并发抢占优先级（越大越重要，关键音效不被普通 UI 点击挤掉）。 */
  readonly priority: number;
  /** 同一 SFX 两次触发的最小间隔毫秒（防止高速连点叠音）。 */
  readonly cooldownMs: number;
  /** 在全局 sfxVolume 之上的单音相对音量（0..1）。 */
  readonly volumeScale: number;
  /** 规范化后的时长（毫秒，用于占用池槽与冷却；约等于 WAV 时长）。 */
  readonly durationMs: number;
}

export const AUDIO_SFX_DEFINITIONS: Readonly<Record<AudioSfxId, AudioSfxDefinition>> = {
  ui_click: { id: "ui_click", displayName: "轻木点击", resourcePath: "audio/sfx/sfx_ui_click_v1", priority: 1, cooldownMs: 80, volumeScale: 0.75, durationMs: 200 },
  ui_confirm: { id: "ui_confirm", displayName: "确认上行音", resourcePath: "audio/sfx/sfx_ui_confirm_v1", priority: 3, cooldownMs: 120, volumeScale: 0.9, durationMs: 300 },
  ui_cancel: { id: "ui_cancel", displayName: "取消下行音", resourcePath: "audio/sfx/sfx_ui_cancel_v1", priority: 2, cooldownMs: 100, volumeScale: 0.8, durationMs: 300 },
  door_enter: { id: "door_enter", displayName: "真实门门铃/门闩", resourcePath: "audio/sfx/sfx_door_enter_v1", priority: 4, cooldownMs: 500, volumeScale: 0.9, durationMs: 620 },
  cash_coin: { id: "cash_coin", displayName: "收款金币", resourcePath: "audio/sfx/sfx_cash_coin_v1", priority: 6, cooldownMs: 250, volumeScale: 1.0, durationMs: 800 },
  purchase_done: { id: "purchase_done", displayName: "采购盖章完成", resourcePath: "audio/sfx/sfx_purchase_done_v1", priority: 5, cooldownMs: 200, volumeScale: 0.95, durationMs: 450 },
  restock_done: { id: "restock_done", displayName: "补货上架完成", resourcePath: "audio/sfx/sfx_restock_done_v1", priority: 5, cooldownMs: 250, volumeScale: 0.95, durationMs: 500 },
  ui_error: { id: "ui_error", displayName: "阻止/错误闷响", resourcePath: "audio/sfx/sfx_ui_error_v1", priority: 2, cooldownMs: 300, volumeScale: 0.9, durationMs: 300 },
};

export interface AudioEventDefinition {
  readonly event: AudioEventName;
  readonly sfxId: AudioSfxId;
  readonly priority: number;
  readonly cooldownMs: number;
}

/** 表现层事件 → 音效映射（冷却与优先级在清单处单一来源，SfxVoicePolicy 统一执行）。 */
export const AUDIO_EVENT_DEFINITIONS: Readonly<Record<AudioEventName, AudioEventDefinition>> = {
  "ui.click": { event: "ui.click", sfxId: "ui_click", priority: 1, cooldownMs: 80 },
  "ui.confirm": { event: "ui.confirm", sfxId: "ui_confirm", priority: 3, cooldownMs: 120 },
  "ui.cancel": { event: "ui.cancel", sfxId: "ui_cancel", priority: 2, cooldownMs: 100 },
  "door.enter": { event: "door.enter", sfxId: "door_enter", priority: 4, cooldownMs: 500 },
  "checkout.complete": { event: "checkout.complete", sfxId: "cash_coin", priority: 6, cooldownMs: 250 },
  "purchase.complete": { event: "purchase.complete", sfxId: "purchase_done", priority: 5, cooldownMs: 200 },
  "restock.complete": { event: "restock.complete", sfxId: "restock_done", priority: 5, cooldownMs: 250 },
  "ui.blocked": { event: "ui.blocked", sfxId: "ui_error", priority: 2, cooldownMs: 300 },
};

export const AUDIO_EVENT_NAMES: readonly AudioEventName[] = Object.freeze([
  "ui.click", "ui.confirm", "ui.cancel", "door.enter",
  "checkout.complete", "purchase.complete", "restock.complete", "ui.blocked",
]);

/** 并发池固定 8 个 AudioSource；同时最多 6 个活跃 SFX（GPT 规格）。 */
export const AUDIO_SFX_POOL_SIZE = 8;
export const AUDIO_SFX_MAX_CONCURRENT = 6;

export function resolveAudioEvent(event: AudioEventName): AudioEventDefinition {
  return AUDIO_EVENT_DEFINITIONS[event];
}
