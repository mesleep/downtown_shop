# TASK-014A — 音频基础设施 v1（P0，IMPLEMENTED_PENDING_REVIEW）

> 架构师 ChatGPT 6.2 Sol 极高，2026-12-25 01:45（本地时间）回复立项；用户 01:39：“告诉 gpt，让 gpt 帮你适当做一些简单的音效，还有音乐。”详见 [证据 README](../evidence/UI-FOLLOWUP-4-2026-12-25-audio/README.md)。

## 范围与禁止
- 首版只需：1 首共用主 BGM + 8 个核心 SFX + HUD 一键静音 + H5/微信首次手势解锁；音频是**纯表现层订阅者**，不改存档/经济/事件/随机/布局。
- 不新增独立大设置弹窗；`enabled/musicVolume/sfxVolume` 写 localStorage key `xiaocheng_audio_settings_v1`，不进统一存档（data schema 仍 v5 / layout v2）。
- 缺资源、加载失败、自动播放拒绝、localStorage 不可用均**静默回退**（`console.warn`/debug 字段），不阻塞游戏、不抛业务异常。
- 不引入 ffmpeg/lame 等新依赖；离线转换使用已有 Python + numpy + stdlib wave（`art-source/audio-v1/build_runtime_audio.py`）。

## 实现（`assets/scripts/audio/`）
- `AudioManifest.ts`（纯）：`AUDIO_BGM`、`AUDIO_SFX_DEFINITIONS`（8）、`AUDIO_EVENT_DEFINITIONS`（8 事件 → SFX + 优先级/冷却）、`AUDIO_SFX_MAX_CONCURRENT=6`、`AUDIO_SFX_POOL_SIZE=8`、`resolveAudioEvent()`。
- `AudioSettings.ts`（纯）：默认 `{enabled:true, musicVolume:0.40, sfxVolume:0.70}`；`parseAudioSettings` 对损坏 JSON/缺字段/非布尔/非有限值回退或裁剪 0..1；`serializeAudioSettings` 只输出三字段；`AudioSettingsPort`/`createAudioSettingsPort` 适配 localStorage；写失败返回 false 不抛。
- `SfxVoicePolicy.ts`（纯）：8 槽固定池但最多 6 活跃；每 SFX 冷却；池满时只有新事件优先级**严格大于**当前最低优先级槽才抢占，同优先级不互抢，关键事件不会静默丢失（受同优先级上限约束，真实触发序列远低于该上限）；过期槽自动释放。
- `AudioManager.ts`（Cocos 依赖，仅由 GameBootstrap 引用；纯逻辑已抽到前三个模块单测）：
  - `PersistentAudioRoot` 作为**Scene 根子节点**并 `director.addPersistRootNode(root)`；下挂 `BgmSource` + `SfxSource_0..7` 共 9 个 AudioSource，跨场景不销毁/不重建、不重复创建；BGM `loop=true`、SFX `loop=false`。
  - `attach()` 幂等：`resources.load(path, AudioClip, cb)` 加载 9 clip（失败重试 2 次后记录 missing，不抛）；注册 `window` 捕获阶段 `pointerdown/touchstart/keydown` 手势解锁、`document.visibilitychange`、`Game.EVENT_HIDE/SHOW` 的 `setAppHidden`。
  - BGM：首次手势同步 `unlock()` → `tryStartBgm()`；页面隐藏/后台暂停；仅 `bgmStartCount` 统计首次启动/重试（切场景/暂停恢复靠 `bgmResumeCount` 区分，不误算重启）；`play()` 经 Cocos web 播放器从暂停位置继续。加锁/拒绝时保持 pending，下一次手势重试（`bgmRetryCount`）。
  - SFX：`playEvent(event)` 经事件映射 + `SfxVoicePolicy` 选择槽，`stop/clip/loop=false/volume=sfxVolume*volumeScale/play`；`ui.error` 来自 `ui.blocked`；关键事件高优先级。
  - 运行状态 `getDebugState()` 只读暴露：loaded/ready/unlocked/enabled/bgmActualPlaying/currentTime/startCount/resumeCount/pauseCount/retryCount/lastEvent/recentEvents/sfxSourceStates/missingClipPaths 等，供 H5 证据读取，不写业务。
  - 与 `GameBootstrap` 接线：`audioManager` 成员只在场景生命周期引用；`onDestroy` 仅清引用；`update` 同步 `session.isPaused()`；HUD 声音开关/全事件见 TASK-014C。

## 验收与结果
- 新增纯单测 `tests/unit/audio/{AudioManifest,AudioSettings,SfxVoicePolicy}.test.ts` + 资源 QA/接线 `tests/integration/audio/AudioAssetQa.test.ts`：清单唯一/8 事件映射/优先级、默认与损坏设置/裁剪/持久化/写失败、冷却/并发 6/抢占/同优先级/过期/非法输入、运行时 WAV 规格/总大小/接缝/源保存/接线静态核对。
- 全量 `vitest`：**109 文件 / 725 项全过**（此前 105/706 + 新增 4 文件/19 项）；`tsc -p tsconfig.core.json --noEmit` 0；`validate:content` 3/3。
- H5（Creator 3.8.8 预览/Chrome，1280×720 与 1280×559 设备视口）：`audio-run.json` `ok:true`、`errors:[]`；详见证据 README。未在微信真机/开发者工具验证。

## 限制 / 后续（TASK-014D/E P1）
- 未做独立细调音量 UI（仅 HUD 总开关 + 常量默认/API `setMusicVolume/setSfxVolume`）。
- 无微信真机、无真耳听感/设备外放响度校准；以文件级 QA + AudioSource 实际 playing/currentTime + H5 状态为证。
- 多段 BGM 变奏/环境声、步态/天气音效未做。
