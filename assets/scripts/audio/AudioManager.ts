import { AudioClip, AudioSource, Node, director, resources } from "cc";
import {
  AUDIO_BGM,
  AUDIO_EVENT_DEFINITIONS,
  AUDIO_EVENT_NAMES,
  AUDIO_SFX_DEFINITIONS,
  AUDIO_SFX_MAX_CONCURRENT,
  AUDIO_SFX_POOL_SIZE,
  AUDIO_SETTINGS_STORAGE_KEY,
  type AudioEventName,
  type AudioSfxId,
} from "./AudioManifest";
import {
  DEFAULT_AUDIO_SETTINGS,
  applyAudioSettingsPatch,
  createAudioSettingsPort,
  loadAudioSettings,
  saveAudioSettings,
  sanitizeAudioSettings,
  type AudioSettings,
} from "./AudioSettings";
import { SfxVoicePolicy } from "./SfxVoicePolicy";

const ROOT_NODE_NAME = "PersistentAudioRoot";
const BGM_NODE_NAME = "BgmSource";
const SFX_NODE_PREFIX = "SfxSource_";

interface AudioSourceInternals {
  playing?: boolean;
  state?: number;
  currentTime?: number;
  duration?: number;
}

interface AudioEventLogEntry {
  readonly event: AudioEventName;
  readonly sfxId: AudioSfxId;
  readonly accepted: boolean;
  readonly reason: string;
  readonly atMs: number;
  readonly slot: number | null;
}

export interface AudioDebugState {
  readonly ready: boolean;
  readonly unlocked: boolean;
  readonly enabled: boolean;
  readonly musicVolume: number;
  readonly sfxVolume: number;
  readonly bgmIntendedPlaying: boolean;
  readonly bgmActualPlaying: boolean;
  readonly bgmCurrentTime: number;
  readonly bgmSourceState: number | null;
  readonly bgmStartCount: number;
  readonly bgmResumeCount: number;
  readonly bgmPauseCount: number;
  readonly bgmRetryCount: number;
  readonly bgmUnlockAttempts: number;
  readonly bgmLastError: string | null;
  readonly sfxPlayCount: number;
  readonly activeSfx: number;
  readonly lastEvent: AudioEventLogEntry | null;
  readonly recentEvents: readonly AudioEventLogEntry[];
  readonly loadedClipCount: number;
  readonly missingClipPaths: readonly string[];
  readonly runtimePaused: boolean;
  readonly appHidden: boolean;
  readonly documentHidden: boolean;
  readonly persistentRoot: string | null;
  readonly settingsStorageKey: string;
  readonly sfxSourceStates: readonly { slot: number; playing: boolean; clip: string | null }[];
}

/**
 * TASK-014A/B/C — 统一音频管理器（Cocos AudioSource；只做表现层，不写玩法/存档/随机）。
 *
 * - 常驻节点：PersistentAudioRoot 位于 Scene 根并 director.addPersistRootNode → 切场景不销毁，
 *   主 BGM 跨 scene_shop / scene_old_street / scene_market 持续播放、不重启、不重置位置；
 * - H5/微信首次用户手势解锁：window pointerdown/touchstart/keydown 捕获阶段同步调用 unlock/play，
 *   若资源尚未加载完或浏览器拒绝则保持 pending，下一次手势重试；失败静默不阻塞游戏；
 * - BGM 1 个 AudioSource + 8 个池化 SFX AudioSource（同时最多 6 个活跃；冷却/优先级见 SfxVoicePolicy）；
 * - 设置（enabled/musicVolume/sfxVolume）写 localStorage key xiaocheng_audio_settings_v1，不进存档；
 * - 页面隐藏/游戏暂停（手动暂停、经营弹窗、店面改造、存档菜单等统一由 session.isPaused 驱动）暂停 BGM；
 * - 资源缺失/播放异常只记录 debug/lastError，不抛出到业务逻辑；不消费任何游戏随机数。
 */
export class AudioManager {
  private static shared: AudioManager | null = null;

  public static getShared(): AudioManager {
    if (AudioManager.shared === null) AudioManager.shared = new AudioManager();
    return AudioManager.shared;
  }

  /** 仅测试/热重载辅助：不销毁常驻节点；仅清静态单例引用。 */
  public static resetSharedReferenceForTests(): void {
    AudioManager.shared = null;
  }

  private root: Node | null = null;
  private bgmSource: AudioSource | null = null;
  /** Temporary in-store speaker volume factor; never persisted or alters global user settings. */
  private storeMusicFactor: number | null = null;
  private readonly sfxSources: AudioSource[] = [];
  private readonly clips = new Map<string, AudioClip>();
  private readonly missingClipPaths: string[] = [];
  private readonly policy = new SfxVoicePolicy(AUDIO_SFX_MAX_CONCURRENT, AUDIO_SFX_POOL_SIZE);
  private readonly settingsPort = (() => {
    try {
      return typeof window !== "undefined" && typeof window.localStorage !== "undefined"
        ? createAudioSettingsPort(window.localStorage)
        : null;
    } catch {
      return null;
    }
  })();

  private settings: AudioSettings = { ...DEFAULT_AUDIO_SETTINGS };
  private attached = false;
  private domListenersAttached = false;
  private loadStarted = false;
  private ready = false;
  private unlocked = false;
  private bgmIntendedPlaying = false;
  private bgmStartCount = 0;
  private bgmResumeCount = 0;
  private bgmPauseCount = 0;
  private bgmStartedOnce = false;
  private bgmRetryCount = 0;
  private bgmUnlockAttempts = 0;
  private bgmLastError: string | null = null;
  private sfxPlayCount = 0;
  private runtimePaused = false;
  private appHidden = false;
  private documentHidden = false;
  private readonly eventLog: AudioEventLogEntry[] = [];

  private constructor() {
    this.settings = loadAudioSettings(this.settingsPort);
    if (typeof document !== "undefined") this.documentHidden = document.visibilityState === "hidden";
  }

  // ---------------------------------------------------------------------------
  // Lifecycle & DOM unlock
  // ---------------------------------------------------------------------------

  /** Idempotent: create/reuse persistent root, start preload, attach gesture/visibility listeners. */
  public attach(): void {
    this.attached = true;
    this.ensureRoot();
    this.attachDomListeners();
    if (!this.loadStarted) {
      this.loadStarted = true;
      void this.loadClips();
    }
    this.tryStartBgm();
  }

  private ensureRoot(): void {
    if (this.root !== null && this.root.isValid) return;
    const scene = director.getScene();
    if (scene === null) return;
    const root = new Node(ROOT_NODE_NAME);
    scene.addChild(root);
    try {
      director.addPersistRootNode(root);
    } catch (error: unknown) {
      this.bgmLastError = String(error);
    }
    this.root = root;
    const bgmNode = new Node(BGM_NODE_NAME);
    bgmNode.parent = root;
    const bgm = bgmNode.addComponent(AudioSource);
    bgm.playOnAwake = false;
    bgm.loop = true;
    bgm.volume = this.effectiveMusicVolume();
    this.bgmSource = bgm;
    for (let i = 0; i < AUDIO_SFX_POOL_SIZE; i += 1) {
      const node = new Node(`${SFX_NODE_PREFIX}${i}`);
      node.parent = root;
      const source = node.addComponent(AudioSource);
      source.playOnAwake = false;
      source.loop = false;
      source.volume = this.settings.sfxVolume;
      this.sfxSources.push(source);
    }
  }

  private attachDomListeners(): void {
    if (this.domListenersAttached || typeof window === "undefined") return;
    this.domListenersAttached = true;
    window.addEventListener("pointerdown", this.handleGesture, true);
    window.addEventListener("touchstart", this.handleGesture, { capture: true, passive: true });
    window.addEventListener("keydown", this.handleGesture, true);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.handleVisibilityChange);
    }
  }

  private readonly handleGesture = (): void => {
    this.unlock();
  };

  private readonly handleVisibilityChange = (): void => {
    if (typeof document === "undefined") return;
    this.documentHidden = document.visibilityState === "hidden";
    this.tryStartBgm();
  };

  public isUnlocked(): boolean {
    return this.unlocked;
  }

  /** 必须由用户手势（pointerdown/touchstart/keydown/click）同步调用：解锁并尝试启动 BGM。 */
  public unlock(): void {
    this.bgmUnlockAttempts += 1;
    const wasUnlocked = this.unlocked;
    this.unlocked = true;
    const wasIntended = this.bgmIntendedPlaying;
    this.tryStartBgm();
    // 上一次 play 可能被浏览器自动播放策略/加载时序拒绝：确保本次手势真正再次调用 play。
    if (wasIntended && this.bgmSource !== null && this.shouldBgmPlay() && !this.actualPlaying(this.bgmSource)) {
      this.startBgmNow("retry");
      if (!wasUnlocked) this.bgmLastError = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Clip loading (silent failure; never blocks gameplay)
  // ---------------------------------------------------------------------------

  private loadClip(path: string, attempt = 0): Promise<AudioClip | null> {
    return new Promise((resolve) => {
      resources.load(path, AudioClip, (error, asset) => {
        if ((error === null || error === undefined) && asset !== null && asset !== undefined) {
          resolve(asset);
          return;
        }
        if (attempt < 2) {
          setTimeout(() => { void this.loadClip(path, attempt + 1).then(resolve); }, 220);
          return;
        }
        resolve(null);
      });
    });
  }

  private async loadClips(): Promise<void> {
    const paths = [AUDIO_BGM.resourcePath, ...Object.values(AUDIO_SFX_DEFINITIONS).map((def) => def.resourcePath)];
    const loaded = await Promise.all(paths.map(async (path) => ({ path, clip: await this.loadClip(path) })));
    for (const entry of loaded) {
      if (entry.clip !== null) this.clips.set(entry.path, entry.clip);
      else {
        this.missingClipPaths.push(entry.path);
        console.warn(`[Audio] 音频资源缺失，静默跳过：${entry.path}`);
      }
    }
    this.ready = true;
    this.tryStartBgm();
  }

  // ---------------------------------------------------------------------------
  // Settings (localStorage only)
  // ---------------------------------------------------------------------------

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  private persistSettings(): void {
    saveAudioSettings(this.settingsPort, this.settings);
  }

  public setEnabled(enabled: boolean): boolean {
    this.settings = applyAudioSettingsPatch(this.settings, { enabled });
    this.persistSettings();
    this.tryStartBgm();
    return this.settings.enabled;
  }

  public setMusicVolume(volume: number): void {
    this.settings = applyAudioSettingsPatch(this.settings, { musicVolume: volume });
    this.persistSettings();
    if (this.bgmSource !== null) this.bgmSource.volume = this.effectiveMusicVolume();
  }

  /** Only the documented existing project theme is playable. Reuse its BGM channel, never start a duplicate. */
  public setStoreMusicOverride(factor: number | null): void {
    const value = factor === null || !Number.isFinite(factor) ? null : Math.max(0, Math.min(1, factor));
    if (value === this.storeMusicFactor) return;
    this.storeMusicFactor = value;
    if (this.bgmSource !== null) this.bgmSource.volume = this.effectiveMusicVolume();
  }

  public getStoreMusicOverride(): number | null { return this.storeMusicFactor; }
  private effectiveMusicVolume(): number { return this.settings.musicVolume * (this.storeMusicFactor ?? 1); }

  public setSfxVolume(volume: number): void {
    this.settings = applyAudioSettingsPatch(this.settings, { sfxVolume: volume });
    this.persistSettings();
  }

  public reloadSettingsFromStorage(): void {
    this.settings = loadAudioSettings(this.settingsPort);
    this.tryStartBgm();
  }

  // ---------------------------------------------------------------------------
  // BGM
  // ---------------------------------------------------------------------------

  /** 由 GameBootstrap 每帧/刷新同步：session.isPaused()（手动暂停、经营弹窗、改造/存档菜单等）。 */
  public setRuntimePaused(paused: boolean): void {
    if (this.runtimePaused === paused) return;
    this.runtimePaused = paused;
    this.tryStartBgm();
  }

  /** 由 GameBootstrap 的 Game.EVENT_HIDE/SHOW 调用（微信/小游戏可能没有 DOM visibility）。 */
  public setAppHidden(hidden: boolean): void {
    if (this.appHidden === hidden) return;
    this.appHidden = hidden;
    this.tryStartBgm();
  }

  private shouldBgmPlay(): boolean {
    return this.settings.enabled && this.unlocked && this.ready && this.root !== null
      && !this.runtimePaused && !this.appHidden && !this.documentHidden
      && this.bgmSource !== null && this.clips.has(AUDIO_BGM.resourcePath);
  }

  private actualPlaying(source: AudioSource): boolean {
    const internals = source as unknown as AudioSourceInternals;
    return internals.playing === true;
  }

  /**
   * @param mode initial=首次启动; resume=暂停后恢复（Cocos web AudioSource.play 从暂停位置继续，不算重启）;
   *             retry=上次被自动播放策略拒绝后的手势重试。
   */
  private startBgmNow(mode: "initial" | "resume" | "retry" = "initial"): void {
    const source = this.bgmSource;
    const clip = this.clips.get(AUDIO_BGM.resourcePath);
    if (source === null || clip === undefined) return;
    try {
      source.clip = clip;
      source.loop = AUDIO_BGM.loop;
      source.volume = this.effectiveMusicVolume();
      source.play();
      this.bgmIntendedPlaying = true;
      if (mode === "resume" && this.bgmStartedOnce) this.bgmResumeCount += 1;
      else this.bgmStartCount += 1;
      if (mode === "retry") this.bgmRetryCount += 1;
      this.bgmStartedOnce = true;
      this.bgmLastError = null;
    } catch (error: unknown) {
      this.bgmIntendedPlaying = false;
      this.bgmLastError = error instanceof Error ? error.message : String(error);
      console.warn("[Audio] BGM 播放失败（静默继续）", error);
    }
  }

  private tryStartBgm(): void {
    const source = this.bgmSource;
    if (source === null) return;
    if (this.shouldBgmPlay()) {
      source.volume = this.effectiveMusicVolume();
      if (!this.bgmIntendedPlaying) this.startBgmNow(this.bgmStartedOnce ? "resume" : "initial");
      return;
    }
    if (this.bgmIntendedPlaying) {
      try { source.pause(); } catch { /* ignore */ }
      this.bgmIntendedPlaying = false;
      this.bgmPauseCount += 1;
    }
  }

  // ---------------------------------------------------------------------------
  // SFX events
  // ---------------------------------------------------------------------------

  /** 表现层订阅入口：事件 → 资源映射/冷却/优先级/并发池统一在此。返回是否真正播放。 */
  public playEvent(event: AudioEventName, nowMs: number = Date.now()): boolean {
    if (!this.settings.enabled || !this.unlocked || !this.ready) return false;
    const eventDef = AUDIO_EVENT_DEFINITIONS[event];
    if (eventDef === undefined) return false;
    const sfxDef = AUDIO_SFX_DEFINITIONS[eventDef.sfxId];
    const clip = this.clips.get(sfxDef.resourcePath);
    if (clip === undefined) return false;
    const plan = this.policy.plan({
      sfxId: sfxDef.id,
      priority: eventDef.priority,
      cooldownMs: eventDef.cooldownMs,
      durationMs: sfxDef.durationMs,
      nowMs,
    });
    this.recordEvent({ event, sfxId: sfxDef.id, accepted: plan.accepted, reason: plan.reason, atMs: nowMs, slot: plan.slotIndex });
    if (!plan.accepted || plan.slotIndex === null) return false;
    const source = this.sfxSources[plan.slotIndex];
    if (source === undefined) return false;
    try {
      source.stop();
      source.clip = clip;
      source.loop = false;
      source.volume = sanitizeAudioSettings({ ...this.settings, sfxVolume: this.settings.sfxVolume * sfxDef.volumeScale }).sfxVolume;
      source.play();
      this.sfxPlayCount += 1;
      return true;
    } catch (error: unknown) {
      console.warn(`[Audio] SFX 播放失败（静默跳过）：${event}`, error);
      return false;
    }
  }

  public playSfx(sfxId: AudioSfxId, nowMs: number = Date.now()): boolean {
    const event = AUDIO_EVENT_NAMES.find((name) => AUDIO_EVENT_DEFINITIONS[name].sfxId === sfxId);
    return event === undefined ? false : this.playEvent(event, nowMs);
  }

  private recordEvent(entry: AudioEventLogEntry): void {
    this.eventLog.push(entry);
    if (this.eventLog.length > 40) this.eventLog.shift();
  }

  // ---------------------------------------------------------------------------
  // Read-only debug / H5 evidence
  // ---------------------------------------------------------------------------

  public getDebugState(): AudioDebugState {
    const bgm = this.bgmSource;
    const bgmInternals = bgm as unknown as AudioSourceInternals | null;
    const last = this.eventLog.length > 0 ? this.eventLog[this.eventLog.length - 1]! : null;
    return {
      ready: this.ready,
      unlocked: this.unlocked,
      enabled: this.settings.enabled,
      musicVolume: this.settings.musicVolume,
      sfxVolume: this.settings.sfxVolume,
      bgmIntendedPlaying: this.bgmIntendedPlaying,
      bgmActualPlaying: bgm === null ? false : this.actualPlaying(bgm),
      bgmCurrentTime: bgmInternals?.currentTime ?? 0,
      bgmSourceState: bgmInternals?.state ?? null,
      bgmStartCount: this.bgmStartCount,
      bgmResumeCount: this.bgmResumeCount,
      bgmPauseCount: this.bgmPauseCount,
      bgmRetryCount: this.bgmRetryCount,
      bgmUnlockAttempts: this.bgmUnlockAttempts,
      bgmLastError: this.bgmLastError,
      sfxPlayCount: this.sfxPlayCount,
      activeSfx: this.policy.activeCount(Date.now()),
      lastEvent: last,
      recentEvents: this.eventLog.slice(-12),
      loadedClipCount: this.clips.size,
      missingClipPaths: [...this.missingClipPaths],
      runtimePaused: this.runtimePaused,
      appHidden: this.appHidden,
      documentHidden: this.documentHidden,
      persistentRoot: this.root !== null && this.root.isValid ? this.root.name : null,
      settingsStorageKey: AUDIO_SETTINGS_STORAGE_KEY,
      sfxSourceStates: this.sfxSources.map((source, index) => ({
        slot: index,
        playing: this.actualPlaying(source),
        clip: source.clip === null ? null : (source.clip.name ?? null),
      })),
    };
  }
}

/** 便捷单例入口（GameBootstrap / tests 使用）。 */
export function getSharedAudioManager(): AudioManager {
  return AudioManager.getShared();
}
