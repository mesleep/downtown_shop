# TASK-014C — 游戏事件接入音频（P0，IMPLEMENTED_PENDING_REVIEW）

> 仅表现层订阅/触发；所有 `playEvent` 失败或静默均不影响经营/UI/存档/随机结果。

## 事件映射与实际接入点
| 音频事件 | SFX | 接入点（真实路径） |
|---|---|---|
| `ui.click` | `ui_click` | HUD 店面/暂停/存档菜单/面板普通操作；`ShopUiController.open*` 成功；`ShopView.onChanged` 通用点击入口（若 45ms 内已有专用事件则跳过避免叠音）；`ExteriorEditorView` 槽位切换/调色板/旋转/添加/移动/撤销；`openInGameSaveMenu`；开始新游戏确认前的新档覆盖提示；`requestManualSave` 首步。 |
| `ui.confirm` | `ui_confirm` | 开始新游戏、继续游戏、手动存档成功、升级商店成功、编辑器确认摆放、HUD 取消静音；`ShopUiController` 仅升级成功处显式发出（购买/补货用各自专用音）。 |
| `ui.cancel` | `ui_cancel` | `ShopUiController.closeModal`、`ExteriorEditorView.cancel`、存档菜单关闭、编辑器/存档取消新游戏、HUD 静音前提示音、取消编辑器/取消确认。 |
| `door.enter` | `door_enter` | `handleInteract` 的 `scene_exit` 分支与 `triggerDoorTransition`（E/点击/触摸真实门）；门冷却 500ms 防连点叠音。 |
| `checkout.complete` | `cash_coin` | `syncCheckoutPresentation` 在 `CheckoutPresentationTracker.observe` 返回 `completion !== null` 时触发一次（与既有收款反馈同一条件/去重；不改收款域逻辑；读档不重播）。 |
| `purchase.complete` | `purchase_done` | `ShopUiController.submitPurchase` 成功（含部分成交成功的既有返回）→ 一次；失败/不可用/空行/异常→`ui.blocked`。 |
| `restock.complete` | `restock_done` | `ShopUiController.restockSelected` 成功 → 一次；数量 0/失败 → `ui.blocked`。 |
| `ui.blocked` → `ui_error` | `ui_error` | `ShopUiController` 阻止分支（供应商不可用、无数量、非法操作/异常）、`ExteriorEditorView` 非法放置/旋转/移除/撤销/确认/取消选择、`openShopInteraction` 未打开、存档被安全门禁拦住/读档失败/开始失败、新游戏开始失败。 |

## 行为细节
- **HUD 声音开关**：`ClockDebugView` 顶部新增 `HudSoundToggle`（`♪ 开` 暖金 / `♪ 关` 灰；60×34；1280 宽下位于 `halfWidth-118`，即 720 视口 bbox x1132..1192，与暂停 bbox x955..1125 不重叠；compact 521 高度 bbox y476..510 在画面内）。点击切换 `AudioManager.setEnabled` 并写 localStorage；静音时暂停 BGM 并阻止一切 SFX（含界面操作音），恢复时在同一手势内启动/恢复 BGM 并播 `ui.confirm`。刷新后保持。
- **暂停/隐藏**：`GameBootstrap.update` 每帧同步 `runtime.session.isPaused()` → BGM 暂停；手动空格暂停时 BGM 冻结、`currentTime` 不变，恢复后从暂停位置继续（`bgmStartCount` 不增加，`bgmResumeCount` 增加）；`Game.EVENT_HIDE` 与 `visibilitychange` 同样暂停/恢复。
- **不改**：经济、顾客、事件、随机、存档 schema（`GameSaveSnapshot.ts` 无 audio 字段）；音频只是其它模块的只读观察者/订阅回调。
- **不绑定**：音频设置不进 `configFingerprint`。

## 验证
- 单元/集成：`AudioAssetQa.test.ts` 接线静态核对；`SfxVoicePolicy.test.ts` 冷却并发；全量 vitest 通过。
- H5（`h5/test-014-audio.mjs`，`ok:true`,`errors:[]`）：真实点击继续/开始、HUD 店面、编辑器移除无选择→`ui.blocked`、取消、真实门 E→`door.enter`、门口点击进市场→`door.enter`、采购/补货控制器真实成功路径→`purchase.complete`/`restock.complete`、按 Esc 关弹窗→`ui.cancel`、HUD 静音/刷新恢复/取消静音→`ui.confirm`、暂停/恢复、document 隐藏/恢复、切换场景 BGM 连续，覆盖全部 8 个音频事件（`all-events-covered`）。
- **限制**：`checkout.complete` 的 H5 证据通过调用 `GameBootstrap.emitSpecialAudio('checkout.complete')` 直接做 SFX 路径烟测（验证事件映射/金币播放），未在本轮重跑完整收银排队到完成的 H5 流程；该分支为与既有 `CheckoutPresentationTracker` 同一 `completion !== null` 条件的一行接入，静态接线测试已锁定；完整收银 H5 由既有 checkout 套件覆盖（本轮未改动其逻辑）。真耳听感/微信真机未做。
