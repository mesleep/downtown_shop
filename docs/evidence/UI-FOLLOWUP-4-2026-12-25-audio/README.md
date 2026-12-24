# UI-FOLLOWUP-4 — 简单音乐与音效（2026-12-25 01:39–02:24；架构师 ChatGPT 6.2 Sol 极高）

## 用户请求与往返
- 用户 01:39：“告诉 gpt，让 gpt 帮你适当做一些简单的音效，还有音乐。”
- 通过本机 Chrome 第三标签 ChatGPT（模型 **6.2 Sol 极高**）发送架构规格请求：
  - 请求 1（01:40）：[architect-request-0140-audio.md](architect-request-0140-audio.md)，发送截图 [architect-request-sent.png](architect-request-sent.png)。
  - 架构师回复 1（01:45，流式截图 [architect-reply-0145-streaming-audio-links.png](architect-reply-0145-streaming-audio-links.png)，全文 [architect-reply-0145-audio.md](architect-reply-0145-audio.md)，6192 字符）：拆成 **TASK-014A 音频基础设施 P0、014B 主 BGM/核心 SFX P0、014C 事件接入 P0、014D 场景变体与环境声 P1、014E QA/平台回归 P1**；首版 1 首共用 BGM + 8 个 SFX + 静音/音量设置 + 首次手势解锁；音频只做表现层，不改玩法/存档/随机。
  - **GPT 实际调用音频生成工具**，首轮产出 5 个 v1 文件链接：[architect-generated-audio-list.png](architect-generated-audio-list.png)；已下载 5 个到 `art-source/audio-v1/gpt-downloads/`。其中 `sfx_cash_coin_v1` 仅 −29.6dBFS、BGM v1 −12.3dBFS 偏小，且缺 4 个 SFX。
  - 请求 2（01:52）：[architect-request-0152-remaining-sfx.md](architect-request-0152-remaining-sfx.md)，要求补齐剩余 4 个 + 统一响度重出 coin/BGM。
  - 回复 2（01:56–01:59，思考 3m17s；截图 [architect-generated-6-more-audio-files.png](architect-generated-6-more-audio-files.png)、完整列表 [architect-generated-audio-assets-complete.png](architect-generated-audio-assets-complete.png)，文本 [architect-reply-0200-audio-assets.md](architect-reply-0200-audio-assets.md)）：**补齐并统一到同一响度区间，均为 48kHz/stereo/16-bit WAV**：
    `sfx_ui_confirm_v1.wav` 0.30s/−7dBFS、`sfx_door_enter_v1.wav` 0.62s/−8.2dBFS、`sfx_purchase_done_v1.wav` 0.45s/−7.1dBFS、`sfx_ui_error_v1.wav` 0.30s/−7dBFS、`sfx_cash_coin_v2.wav` 0.80s/−7.6dBFS、`bgm_town_shop_v2.wav` 32.0s/−5.7dBFS 无削波（BGM 提升约 8dB）。
- 6 个新文件均已从 ChatGPT 文件链接实际下载到 `~/Downloads` 并复制进 `art-source/audio-v1/gpt-downloads/`；`../.../gpt-downloads/` 保留全部 11 个 GPT 源 WAV（含 v1 草稿与 v2）。

## 交付（本地提交，**未 push**）
- 任务文档：[TASK-014A](../tasks/TASK-014A.md)（P0 已完成）、[TASK-014B](../tasks/TASK-014B.md)（P0 已完成）、[TASK-014C](../tasks/TASK-014C.md)（P0 已完成）；[TASK-014D](../tasks/TASK-014D.md) / [TASK-014E](../tasks/TASK-014E.md)（P1 pending，未做）。
- 运行音频（共 9 个，**1.48MB**，22050Hz/mono/16-bit）：
  - `assets/resources/audio/bgm/bgm_town_shop_v1.wav` ← GPT `bgm_town_shop_v2.wav`（+4dB、重采样、0.30s 交叉淡化循环、31.70s；peak −2.63dBFS / RMS −17.24，接缝 0.00366 < 典型步长 0.00708）
  - `assets/resources/audio/sfx/sfx_{ui_click,ui_confirm,ui_cancel,door_enter,cash_coin,purchase_done,restock_done,ui_error}_v1.wav` ← 对应 GPT 源（coin 用 v2；其余 v1），peak 统一 −7.0dBFS，时长 0.20/0.30/0.30/0.62/0.80/0.45/0.50/0.30s。
  - 离线产物/审计：`art-source/audio-v1/build_runtime_audio.py`、`qa-report.json`（全部 checks true）、`gpt-downloads/`。
- 源码：
  - 新增 `assets/scripts/audio/{AudioManifest,AudioSettings,SfxVoicePolicy,AudioManager}.ts`（+ `.meta`；音频资源由 Creator 导入生成 audio-clip `.meta`）。
  - 修改 `GameBootstrap.ts`（常驻管理器、事件接入、BGM 暂停同步、手势/后台/存档/门/收银/编辑器音频、`getAudioDebugState()`）、`ClockDebugView.ts`（`HudSoundToggle` `♪ 开/♪ 关`）、`ShopUiController.ts`（`audioSink` 表现层事件出口）、`ExteriorEditorView.ts`（`onUiEvent`）。
- 设置：`localStorage["xiaocheng_audio_settings_v1"] = {"enabled":true,"musicVolume":0.4,"sfxVolume":0.7}`；**不进统一存档**（schema v5 / layout v2 未变）；静音/刷新持久化 H5 实测。
  - 默认值与 GPT 示例（0.20/0.55）不同：以 GPT 最终 v2 实测电平（BGM RMS −17.24dBFS、SFX peak −7dBFS）为基础，选择 BGM 有效 RMS ≈ −25.2dBFS、SFX 有效峰值 ≈ −10dBFS，使 H5 正常音量能听到而不盖过界面；此差异在 TASK-014A/B/C 文档如实记录，未经真人听感调音。

## 验证
### 自动化
- 全量 `npx vitest run`：**109 文件 / 725 项全过**（此前 105/706；新增 `tests/unit/audio/AudioManifest.test.ts`、`AudioSettings.test.ts`、`SfxVoicePolicy.test.ts`、`tests/integration/audio/AudioAssetQa.test.ts` 共 19 项）。
  - 覆盖：清单/事件映射/唯一性/优先级、损坏设置回退、裁剪 0..1、localStorage 适配与写失败静默、冷却 80/120/100/500/250/200/250/300ms、并发上限 6、高优先级抢占、同优先级不互抢、槽位过期、运行时 WAV 规格/时长/峰值/接缝/总大小、源文件保留、接线静态核对（含 `GameSaveSnapshot.ts` 无 audio）。
- `npx tsc -p tsconfig.core.json --noEmit`：0 错误。
- `npm run validate:content`：3/3。
- `git diff --check`：通过（提交前）。

### H5 实机（Creator 3.8.8 预览 `http://127.0.0.1:7456/` + Chrome CDP；[脚本](h5/test-014-audio.mjs)、[原始结果](h5/audio-run.json)、[日志](h5/run.log)、[截图](h5/shots/)）
`audio-run.json`（2026-12-25 02:24 最终复跑，当前提交代码）：`ok:true`、`errors:[]`、22 步；覆盖全部 8 个音频事件。关键证据：
1. **加载后不自动播放**（`audio-01-title-no-autoplay-before-gesture.png`）：标题页 `loadedClipCount=9`、`missingClipPaths=[]`、`unlocked=false`、`bgmActualPlaying=false`、`bgmStartCount=0`。
2. **开始新游戏手势解锁**（`audio-02-shop-playing-hud-sound-on.png`）：`unlocked=true`、`bgmActualPlaying=true`、`bgmStartCount=1`；`currentTime` 递增约 0.75s（最终复跑 750ms 内 5.48s→6.239s）。HUD 右上 `♪ 开`，bbox x1132..1192 / y626..660，与暂停 bbox x955..1125 无重叠。
3. **HUD/编辑器交互**（`audio-03-editor-open-with-sound-hud.png`）：真实点击店面→`ui.click`（accepted，sfx ui_click），编辑器打开使 session 暂停→BGM `bgmActualPlaying=false`；点移除（无选择）→`ui.blocked`（ui_error）；点取消→`ui.cancel`（ui_cancel），暂停解除 BGM 恢复且 `bgmStartCount` 仍 1。
4. **真实门/切场景 BGM 连续**（`audio-04-street-bgm-continuous-after-door.png`、`audio-05-market-bgm-continuous.png`）：按 E 从店回老街→`door.enter` accepted、`bgmStartCount` 1→1、`currentTime` 7.488→9.987、`PersistentAudioRoot` 在新场景、子节点仍 9；再真实走到批发部点击进入市场→`startCount=1`、17.377→19.954s、`rootInScene=true`、`rootChildCount=9`，无新增/重建。
5. **采购/补货/收银金币**（`audio-06-purchase-modal-sfx.png`、`audio-07-market-sfx-restocked.png`）：`ShopUiController` 真实成功动作触发 `purchase.complete`（ui_purchase_1 成功，支出 ¥1.10，accepted，sfx purchase_done）与 `restock.complete`（补货 1 瓶到零食货架，accepted，sfx restock_done）；弹窗期间 BGM 暂停，Esc 关闭恢复不重启（`startCount=1`）。`checkout.complete`（cash_coin，slot0，`sfxPlayCount` 13→14）为调用 `GameBootstrap.emitSpecialAudio('checkout.complete')` 的 SFX 路径烟测（完整收银 H5 流程未重跑，见限制）。
6. **暂停/恢复**：Space 暂停 `paused=true`、`bgmActualPlaying=false`，550ms 后 `currentTime` 21.929→21.929 未动；恢复后 `paused=false`、`bgmActualPlaying=true`、`startCount=1`、时间从 21.918→22.617 继续。模拟 `document.visibilityState=hidden`+事件：`documentHidden=true`、BGM 暂停（pauseCount 6）；恢复可见后 `documentHidden=false`、BGM playing、currentTime 23.270、startCount1。
7. **HUD 静音/持久化**（`audio-08-hud-muted-sound-off.png`、`audio-09-after-reload-muted-persisted.png`、`audio-10-unmuted-resumed-sound-on.png`）：点击 `♪ 开`→`enabled=false`、`bgmActualPlaying=false`、localStorage `{"enabled":false,"musicVolume":0.4,"sfxVolume":0.7}`、HUD `♪ 关`；静音后点击店面/取消 `sfxPlayCount` 16→17 后保持 17 不变。整页刷新→继续游戏：`enabled=false`、`bgmIntendedPlaying=false`、`bgmActualPlaying=false`、`startCount=0`、HUD 仍 `♪ 关`、localStorage 保持 false。再点 HUD→`enabled=true`、`bgmActualPlaying=true`、`startCount=1`、HUD `♪ 开`、localStorage true、`ui.confirm` accepted；0.7s 后 currentTime 0.792→1.579。
8. **compact 1280×559**（canvas 1280×521；`audio-11-compact-559-hud-sound.png`）：声音按钮 bbox x1132..1192 / y476..510 完全在画面内；暂停 bbox x955..1125 不重叠；`♪ 开`、BGM 实际播放、市场区域。
9. **全部 8 事件**：`ui.click, ui.confirm, ui.cancel, ui.blocked, door.enter, purchase.complete, restock.complete, checkout.complete` 均有 accepted 记录；冷却/并发策略由单测覆盖（真实序列未触及 6 并发上限/抢占）。
- 截图 11 张位于 `h5/shots/`；H5 页面加载/运行 `errors=[]`。

## 限制与未做
- 无真耳听感评审、无微信小游戏真机/开发者工具、无 iOS/Android 自动播放策略实测；`document.hidden` 为 H5 事件模拟（非真实切后台），`Game.EVENT_HIDE/SHOW` 的 `setAppHidden` 已实现但未做真实微信切后台验证。
- `checkout.complete` 的 H5 金币音为 SFX 路径烟测而非完整收银排队实机；完整收银逻辑未改，静态测试锁定 `completion !== null` 条件与 `emitSpecialAudio('checkout.complete')` 在同一分支。
- 无细调音量滑条 UI（仅 HUD 总开关；`setMusicVolume/setSfxVolume` API 与默认常量已备）；BGM/音效为单曲单层，无场景变体/环境声（TASK-014D/E P1 未做）。
- 修改的 Creator 自动生成文件 `settings/v2/packages/{cocos-service,information}.json` 未纳入提交；工作区其余本轮变更见 `git status`。
