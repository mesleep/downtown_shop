# TASK-009 证据索引（2026-12-23，最终实测版）

> 范围：TASK-008E（存档修复）+ TASK-009A（原创像素美术）+ TASK-009B（Event Studio）+ TASK-009C（事件运行时）+ TASK-009D（美术/事件接入）。状态：**IMPLEMENTED_PENDING_REVIEW**（自动化/H5/Codex 阶段评审完成，等待用户统一验收；未 push；未做微信/模拟器/真机）。
> 相关：[TASK-008E](../../tasks/TASK-008E.md)、[TASK-009A](../../tasks/TASK-009A.md)、[TASK-009B](../../tasks/TASK-009B.md)、[TASK-009C](../../tasks/TASK-009C.md)、[TASK-009D](../../tasks/TASK-009D.md)、[事件设计](../../events/EVENT-SYSTEM-DESIGN.md)、[制作指南](../../events/EVENT-AUTHORING-GUIDE.md)、[示例](../../events/EVENT-EXAMPLES.md)、[美术规范](../../art/ART-STYLE-GUIDE.md)、[资产目录](../../art/ASSET-CATALOG.md)、[Codex 评审记录](../../reviews/CODEX-REVIEW-2026-12-23.md)。

## 1. 实测环境与方法

- 引擎：**Cocos Creator 3.8.8 Browser Preview**，`http://localhost:7456`，1280×720 可见设计尺寸；预览客户端为独立 headless Chrome 159（profile `dsh-cdp-preview-final`，南向 `http://127.0.0.1:7456` 独立 localStorage，未触碰制作者默认 `localhost` Chrome 存档）。
- 交互：CDP `Input.dispatchMouseEvent` / `dispatchKeyEvent` 真实鼠标点击/键盘 WASD/E/Escape，不是只调用方法推进 UI；点击目标按真实 Cocos Label 世界包围盒换算 canvas 像素。
- 时间加速仅用于事件演示：页面内按统一服务顺序逐分钟 `session.advanceGameMinutes(1)` → `worldEvents.advanceTo` → `customerSimulation.advanceTo` → `consultationService` → `employeeAutomation` → `checkoutService` → `operatingFinance`，随后帧内 HUD/表现层刷新；**未改 625ms/游戏分钟，未在用户默认 origin 做破坏性测试**。v1 旧档 H5 验证使用 `Page.addScriptToEvaluateOnNewDocument` 在页面脚本前注入 `tests/fixtures/save/v02-alpha-save.json`（仅独立测试 profile）。
- 同时用 CLI 官方构建 `web-desktop` 做过辅助验证（构建产物在忽略目录 `build/web-desktop/`；最终证据来自实时 Preview；构建的 `debug/FPS` 开关与模板画布 1280×960 仅构建配置现象，不改仓库源）。
- 自动化最终口径（2026-12-23 23:12）：`npm run typecheck:core` → 0；`npx vitest run` → **58 文件 310/310**；`npm run validate:content` → **3/3**；Event Studio `node --test tools/event-studio/tests/schema.test.js` → **56/56**；`node tools/event-studio/tests/browser-smoke.mjs` → **27 项 PASS**（工具 README 实测记录，主代理未复跑浏览器冒烟，仅复跑 schema）；美术 `generate_art.py` → `files=36 · checks=258 · failed=0`；`git diff --check` 提交前通过。原有 250 项测试全部保留。

## 2. Event Studio 证据（TASK-009B，独立工具，不依赖游戏）

来源：`tools/event-studio/tests/screenshots/`（`browser-smoke.mjs` 实跑生成；已复制到本目录，与源文件 SHA-256 一致）。

| 本目录文件 | 尺寸 | 内容 |
|---|---|---|
| [event-studio-01-studio-desktop.png](event-studio-01-studio-desktop.png) | 1440×900 | 桌面主界面：事件清单（3 示例、7 分类筛选/计数）、编辑区（基础信息 + 节奏/展示）、实时预览（生效窗口、×1.30、叠加冲突、隔离试跑入口） |
| [event-studio-02-testbench-heat.png](event-studio-02-testbench-heat.png) | 1440×900 | 持续高温隔离试跑：夏季第1日08:00 触发→饮料需求 ×1.30；夏季第4日08:00 结束→恢复基线；时间线/指标 `categoryDemandBps.category_drinks 10000→13000→10000` |
| [event-studio-03-studio-mobile.png](event-studio-03-studio-mobile.png) | 390×844 | 手机单列、草稿自动恢复（`event_night_stall_001`）、无横向溢出 |

浏览器冒烟 27 项已覆盖：三示例试跑、新建随机事件+条件+原型效果、校验错误路径、整包/单事件真实下载与二次校验、导入（文件/文本；冲突副本/覆盖/跳过；错误隔离）、删除/复制/重置/草稿刷新恢复、390×844、0 外网请求/0 控制台错误。详情 `tools/event-studio/tests/browser-smoke.mjs`、[TASK-009B](../../tasks/TASK-009B.md)。

## 3. H5 实测证据（TASK-008E / 009C / 009D）

| 编号 | 场景/验收点 | 实际截图（1280×720） | 实测结论 |
|---|---|---|---|
| H5-01 | 标题/开始界面：`title_bg` 全屏像素街景 + 左侧面板 + 右侧品牌字 | [h5-01-title.png](h5-01-title.png) | 通过：干净局“尚无存档/开始新游戏”可读；深暖木 `panel_bg`+奶油字；背景/品牌字清晰 |
| H5-02 | 像素杂货店内景 + 玩家/员工精灵 + HUD | [h5-02-shop-pixel.png](h5-02-shop-pixel.png) | 通过：3 货架/收银台/库存区/地板/盆栽/吊灯 1:1 对齐；玩家 idle 正面、员工收银精灵；标签深描边可读；HUD `hud_bg`+时钟/资金图标；原 250 回归/导航碰撞未变 |
| H5-03 | 玩家在台空闲保存→刷新→继续→再次保存（原报错核心场景） | [h5-03-player-idle-continued.png](h5-03-player-idle-continued.png) | 通过：真实顾客/学生/排队等精灵显示；`occupiedBy=player, active=null` 存档后重载继续恢复在台空闲；再次“存档→立即保存→确认覆盖”返回 `outcome:"saved", stage:"storage_main", errorCode:"SAVE_OK", backupUpdated:true`；未再显示保存错误 |
| H5-04 | 收银台经营弹窗像素皮肤 + 头部「存档」按钮 | [h5-04-checkout-modal-save-button.png](h5-04-checkout-modal-save-button.png) | 通过：弹窗头部“存档”在“关闭”左侧、可读不重叠；原 UI 数值/标签完整保留 |
| H5-05 | 存档成功菜单（覆盖确认/已保存） | [h5-05-save-success.png](h5-05-save-success.png) | 通过：覆盖确认态/成功后显示 `已保存：2026-12-23 22:48…`；`getLastSaveDiagnostic()` 记录 stage/code/message，备份已更新 |
| H5-06 | 学校运动会事件（真实效果+HUD 横幅） | [h5-06-event-school-sports.png](h5-06-event-school-sports.png) | 通过：春5日08:00 触发，横幅“学校运动会 · 剩11时58分”；运行时值 饮料12500/零食11500/学生权重15000/整体生成10000；到期（20:00）全恢复10000、历史 endedAtMinute=6960与冷却记录正确 |
| H5-07 | 持续高温事件（夏1日08:00） | [h5-07-event-summer-heat.png](h5-07-event-summer-heat.png) | 通过：横幅“持续高温 · 剩2天23时”；饮料类别13000；到期45120恢复10000；冷却至55200；HUD 放大字号后日期/时间/资金/状态清晰 |
| H5-08 | 连续阴雨事件（春8日08:00） | [h5-08-event-rain.png](h5-08-event-rain.png) | 通过：横幅“连续阴雨 · 剩1天23时”；到店生成6500；到期13440恢复10000、冷却至17760 |
| H5-09 | 农贸市场像素场景（真实行走进入） | [h5-09-market-pixel.png](h5-09-market-pixel.png) | 通过：8 摊位（早点/调料/肉/日杂/蔬菜/水果/干货/粮油）+采购点+水渍/砖地/入口地面；玩家精灵/标签/出口提示正常；场景旅行 Shop→OldStreet→Market 时钟连续 |
| H5-10 | 老城街道像素场景（含公告栏/南北建筑/路灯/树/摊位/单车/猫） | [h5-10-oldstreet-pixel.png](h5-10-oldstreet-pixel.png) | 通过：真实行走+E 切场景；公告栏/邮筒/晾衣/布卷/相框/路灯等可读；路灯/水渍透明孔已修为 opaque；镜头滚动/标签提示正常（截图位于老街东侧市场出口附近） |
| H5-11 | V0.2 v1 旧档载入→内存 v2 升级→继续/手动保存 | [h5-11-legacy-v1-migrated.png](h5-11-legacy-v1-migrated.png) | 通过：fixture v1 载入后 `schemaVersion=2`、`worldEvents` 空（lastProcessed=583/seq0/无活动/历史）、不重抽；原 `v02-alpha-save.json` 保持 v1 未被改写；状态继续为春季1日09:43/¥870/库存97/员工在途自动收银中（customer_000003 订单）；手动保存 `saved/storage_main/SAVE_OK` 且备份更新 |
| H5-12 | 旧档/h5 开始菜单存档摘要（继续入口） | [h5-12-legacy-start-menu.png](h5-12-legacy-start-menu.png) | 通过：标题页叠加“小城有间店 · 继续经营”、春季1日09:39/街边小卖部/现实保存时间；按钮“继续游戏/开始新游戏”清晰 |

### H5 实测关键结果摘要

- **正常手动保存/覆盖**：开局自动存档后，HUD“存档→立即保存→确认覆盖旧存档（保留备份）→确认/立即”成功；`getLastSaveDiagnostic()` = `{outcome:"saved", stage:"storage_main", errorCode:"SAVE_OK", backupUpdated:true}`；关闭菜单回游戏状态未变。
- **普通经营弹窗内保存**：真实走到收银台 E 打开收银台弹窗（员工在岗/经营账单等），点击弹窗头部“存档”打开存档菜单→立即保存→确认覆盖→成功（`saved`）；关闭存档菜单后**原收银台弹窗仍打开**、`shopUi.getActiveModal()="checkout"`、未释放原弹窗暂停令牌；再次关闭后游戏恢复正常 Running。
- **玩家在台空闲**：用服务进入 `operator=player, active=null` 状态→HUD 存档/覆盖成功；刷新页面→开始菜单“继续游戏”→恢复在台空闲（`op:"player", active:null`）→再次手动保存成功。旧版永久“保存失败”的卡死路径消失。
- **旧档升级**：v1 fixture 载入复原成功；`worldEvents` 初始化为空且 `lastProcessedMinute=存档时刻`（583），不重放/不抽取；继续后手动保存成功，备份保留。
- **三示例事件**（同一存档连续推进+跨恢复）：
  - 春5日08:00（6240）学校运动会：active `event_school_sports_001`，remaining720；drinks12500/snacks11500/student15000；HUD 横幅出现；手动保存后刷新继续仍 active，剩余673、历史为空、无重复触发，效果仍生效；
  - 到期6960：active空、全倍率10000、history `endedAtMinute:6960`、冷却至14160；
  - 春8日08:00（10560）阴雨：active `event_spring_rain_001`，spawn6500；到期13440恢复10000、冷却17760；
  - 夏1日08:00（40800）高温：active `event_summer_heat_001`，drinks13000；到期45120恢复10000、冷却55200；
  - 三次历史按结束时间顺序保留，后续无重复触发。
- **场景旅行**：真实按键从杂货店 A/S/D/E → 老城街道 → 长按 D 到东侧 E → 农贸市场 → A/E 回老城街道；场景切换、HUD 时间连续，三张像素底图/精灵均正常显示。
- **未在 H5 实点覆盖、由自动化覆盖的阻止场景**：玩家**正在收银**（active!=null）、未结束试营业订单、场景切换中、存档菜单自身打开时自动保存；`SaveSafetyPolicy.test.ts` 12 场景矩阵 + 21 项、`SaveSlotStoreDiagnostics.test.ts` 7 项、`UnifiedSavePlayerIdleCheckout.test.ts` 5 项（含恢复后重开收银台、令牌不落盘、pendingOrderId 阻止）。**这些未伪造为 H5 实点结果。**
- **缺图回退**：代码保留旧灰盒/旧布局回退路径；未做“删除资源文件”的 H5 破坏性回归（列入未验证/技术债）；正常资源全量加载成功（冷启动重试与回调 `error===undefined` 判定已修）。
- **视口**：最终证据 1280×720；未单独做 1400×600 截图（布局沿用既有可见区锚定/HUD 缩放；列入未验证）。移动 390×844 仅 Event Studio 工具验证，游戏 H5 未做手机实机。

## 4. 根因结论（TASK-008E，基于代码+H5）

- 用户投诉“保存时一直显示保存错误”。主代理上一轮复现证实：其默认 Chrome 的 `localhost:7456` 现有 V0.2 存档可继续、立即保存/覆盖保存实际成功；主档/校验/备份链路并未普遍损坏，也未清档。代码审查与 H5 目标场景显示两类系统性 UX 根因：
  1. **安全门禁过粗且提示笼统**：旧 `manualSaveBlockReason` 在 `checkoutService.getOperatorId()==="player"` 时一律阻止（即使 `active=null` 的台内空闲/升级后状态）；`openInGameSaveMenu` 因 `shopUi.isOpen()` 直接拒绝普通经营弹窗；消息统一显示“保存失败：…”，让正常安全限制与真实存储失败无法区分。
  2. **在台空闲状态恢复后卡死**：自动/手动存档可保存 `occupiedBy=player, active=null`，恢复后 `manualSaveBlockReason` 仍阻止玩家手动保存，形成“我已在收银台空闲却永远保存失败”的循环；普通经营弹窗内又无可用存档入口。
- 修复没有放宽一致性/备份/回滚，而是把“允许的安全状态”精确化（在台空闲、普通弹窗、员工在途允许；真正 active 收银、pending、切换中阻止），统一走 `SaveSafetyPolicy`，7 阶段诊断，叠加存档入口/菜单，保证旧档升级不重放。
- **未取得用户原现场 Chrome DevTools/console 或点击序列**；因此不能断言用户具体遇到 1 或 2 哪一次（或两者叠加）。已证实的是：旧实现确会在上述正常场景呈现“保存失败”或不可保存，且修复后的 H5 实测均成功；未修改用户原 localStorage。

## 5. Codex 阶段评审

- 已发送阶段报告 + H5 截图拼图（标题/杂货店/运动会横幅/高温横幅/市场/老街）至会话 `leopard-x.memofun.net/c/6b233650-3f30-83e8-b872-e69bb0128055`；收到回复详见 [docs/reviews/CODEX-REVIEW-2026-12-23.md](../../reviews/CODEX-REVIEW-2026-12-23.md)。
- 结论：方向正确、这是最重要的一次视觉升级和架构扩展；**允许进入最终收尾，不需要推翻现有实现**。已按建议补：独立可重复迁移函数 + 3 测试、重叠不同到期测试、HUD 字号放大、资产目录/事件制作指南/完整示例文档；未采纳随机流独立（登记技术债）；1400×600 与微信/真机未验证。

## 6. 最终命令与结果

- `npm run typecheck:core` → exit 0。
- `npx vitest run` → **58 passed (58) / 310 passed (310)**（原 250 全部保留；新增 60：008E 45 + 009C 运行时/策略/钩子 10 + 迁移 3 + 重叠到期 1 + 早期事件验证 1；以测试文件实际计）。
- `npm run validate:content` → **3/3**。
- Event Studio `node --test tools/event-studio/tests/schema.test.js` → **56/56**；`browser-smoke.mjs` 记录 27 PASS。
- 美术 `generate_art.py` → `files=36 · checks=258 · failed=0`（old_street 为 lead 补全 `scene_old_street_lead.py`，manifest sha 登记；路灯/水渍透明 alpha 孔已修为 opaque）。
- 未运行：微信小游戏/开发者工具、模拟器、真机、推送；无破坏性用户数据测试。
