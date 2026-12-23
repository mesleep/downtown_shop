# Codex 架构师阶段评审（2026-12-23 23:07）/ 主代理处置

> 过程：23:05 通过制作者提供的 Codex/ChatGPT 会话（`leopard-x.memofun.net/c/6b233650-3f30-83e8-b872-e69bb0128055`）发送阶段文字报告 + H5 像素美术/事件横幅/Event Studio 截图；23:07 收到完整回复。本文件只记录评审与处置，不代替用户最终验收。用户要求“先做一部分截图给 Codex 看并听建议后再继续”，本轮按 Codex 早期范围计划完成实现后执行该阶段评审，并按下列 P0/P1 做最后修订。

## 1. Codex 评审结论

- **总评**：“方向正确，这是项目迄今为止最重要的一次视觉升级和架构扩展”；认可原创像素素材真正进入游戏场景、事件编辑器与运行时分离。**“我的审查意见：允许进入最终收尾，不需要推翻现有实现。”**
- **P0 事件系统/存档兼容**：
  1. v1→v2 需独立、可重复执行的迁移函数；
  2. 无活动事件旧档初始化为空事件状态，不重新随机抽取；
  3. 已触发事件恢复不重复应用效果；
  4. 事件结束准确撤销自身效果，不影响其它仍生效事件；
  5. 配置指纹与结构升级分开判断，新增普通事件不应要求玩家重开；
  6. 叠加规则明确可测（高温×运动会饮料需求）；
  7. 随机事件最好用独立确定性随机流，避免新增事件改变顾客随机序列。
- **P0 像素可读性**：标题/杂货店/市场/老街风格协调；HUD 中文文字偏小、部分地图文字易混；重点检查 1280×720 HUD 清晰、1400×600 完整、遮挡、8 向抖动、弹窗/按钮/图标统一。勿为像素风牺牲可读性。
- **P0 Event Studio 验收**：JSON 往返一致、错误导入不污染现有事件库、改参数后真实顾客/市场行为变化；保留并确认“事件模拟时间轴”（工具已实现隔离试跑时间线）。
- **P1 文档**：补资产目录、事件制作指南、事件完整示例；保留旧档 v1 迁移测试、事件 v2 往返/恢复、三事件叠加/结束、真实分辨率可读性；确认原 250 + 新增全过；本地提交、不 push、暂不微信/真机。
- **下一阶段建议（不在本轮范围）**：世界时间轴/天气四季、动态市场/商品生命周期、NPC 日程/县城社会模拟、人物关系/动态事件、主线剧情；共享 NPC/事件 ID。

## 2. 主代理处置（最终修订）

| Review 项 | 处置 | 证据/位置 |
|---|---|---|
| 独立/可重复迁移函数 | 抽出 `assets/scripts/application/save/GameSaveMigrations.ts::migrateGameSaveV1ToV2`（纯数据、不改入参、v2 幂等、损坏时间安全空状态随后仍由 validator 拒绝）；validator 仅调用该函数 | `tests/unit/save/GameSaveMigrations.test.ts` 3 项；`V02AlphaSaveFixture` H5/v1 升级仍过 |
| 空事件状态、不重抽 | 已有：v1→空 `worldEvents`，`lastProcessedMinute=存档时刻`，无 fired/冷却/历史；不调用调度/随机 | 同上 + `WorldEventRuntime.test.ts` 统一存档恢复 |
| 恢复不重复应用 & 结束撤销自身 | 效果不落盘、只在活动事件集合上实时计算；恢复重建 active 集合、到期只移出到期项 | 新增重叠不同到期测试：A(60min ×1.3)+B(120min ×1.1) 同时 14300 → A 到期 11000 → 全到期 10000；`WorldEventRuntime.test.ts` 5 项 |
| 配置指纹与事件分离 | 事件不进入 `configFingerprint`/`config`；内容包独立加载校验；删除事件时旧 active/history 事件 ID 保留为未知记录不失效 | `eventPackRaw` 与 `configFingerprint` 独立；`WorldEventRuntime` 忽略未知定义效果；文档 §12 |
| 叠加规则 | 乘法（按 bps 四舍五入、上限 1e8）；`supplier_availability` 任一 0 停供；优先级仅排序；测试覆盖 1.3×1.1=1.43、高温×运动会=1.625 | `WorldEventRuntime.test.ts`；EVENT-SYSTEM-DESIGN |
| 随机独立流 | **未改为独立 RNG**：继续复用 Session xorshift32（架构初版允许“明确复用 session RNG”；新增随机检查会移动后续顾客随机序列）。已登记为限制/后续技术债；单随机源保证快照无需重复 RNG，恢复不重抽/固定随机测试通过 | EVENT-SYSTEM-DESIGN §12、TASK-009C 风险；本轮不再扩展 |
| HUD/文字可读性 | 放大 HUD 日期/时间/资金/状态/按钮字号（22/27/20/18/20/18）；标签深墨描边；收银台标签下移避让员工；标题页深色面板保证对比；H5 1280×720 实图核对 | `ClockDebugView.applyLayout`；h5-01..h5-10 |
| 1400×600 检查 | 本轮实测以 Creator Preview 1280×720 与 CLI web build 1280×960/等效缩放为主；未对 1400×600 单独截图（布局代码沿用可见区锚定；列为未验证项） |
| Event Studio 三验收 | JSON 导出→回读校验/下载文件再校验；错误导入不影响现有列表（冲突副本/覆盖/跳过+错误路径）；游戏联动由事件运行时 H5 实测（三事件状态/倍率/横幅/存读档）+ 真实 `CustomerStoreSimulation` 钩子与采购阻断测试覆盖；时间线已有 | `tools/event-studio/tests/browser-smoke.mjs` 27 项、`schema.test.js` 56；`EventSpawnHooks.test.ts`、`SupplierAvailabilityEvent.test.ts` |
| P1 文档 | 新增 `docs/art/ASSET-CATALOG.md`、`docs/events/EVENT-AUTHORING-GUIDE.md`、`docs/events/EVENT-EXAMPLES.md`、本评审记录；已有 `ART-STYLE-GUIDE.md`、`EVENT-SYSTEM-DESIGN.md` | docs 树 |
| 最终检查/提交 | 最终 `typecheck:core` 0、`test:core` **58 文件 310/310**（原 250 保留）、`validate:content` 3/3；本地 commit、不 push；未做微信/模拟器/真机 | 提交记录/最终回复 |
| 下一阶段 | 不自动开工；列为后续规划建议，等待用户验收/指令 | 本文件 §1 |

## 3. 未采纳/限制

- 不改用独立随机流（理由见上；若未来新增大量随机事件并需完全隔离顾客随机序列，再引入 `worldEvents.randomState` 与独立 RNG）。
- Event Studio 与运行时的边界校验差异（条件条数/上下限/间隔/Unicode 长度/视觉 ID 长度）保留；运行时为最终关卡，三示例与常用范围一致；见 EVENT-SYSTEM-DESIGN §12。
- 按钮 4 贴图/8 个非事件图标/6 头像/商品图集已加载但未消费；不改本轮验收范围。
- 1400×600、微信/真机/模拟器未验证。
