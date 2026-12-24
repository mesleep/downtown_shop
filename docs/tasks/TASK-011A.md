# TASK-011A StoreLayout Core + 存档 v4（P0，架构师 23:30 任务；已完成）

- **来源/规格**：`docs/evidence/UI-FOLLOWUP-2-2026-12-24/architect-reply-2330.md`；用户商店高度自定义/模块化布置、装饰区域增益（参考 QQ 餐厅）的 P0 基础；先做布局数据/合法放置/旧档迁移，再接 UI/导航/增益/美术。
- **状态**：IMPLEMENTED（00:15 完成；代码冻结；测试全绿；尚未接 011B/C/D/E 与 GameBootstrap 呈现）。
- **交付**：
  - domain：`assets/scripts/domain/layout/{StoreLayoutTypes,StoreLayoutRules,StoreLayout,DefaultStoreLayout}.ts`（16px 网格；3 货架目录+6 装饰目录+固定区域；草稿 add/move/rotate/delete/undo/commit/cancel；结构/边界/重叠/引用/耦合校验）。
  - 资源：`assets/resources/configs/default-store-layout.json`（默认 3 货架 grid(9,26)/(30,26)/(47,26) 对应烘焙位置；固定墙/入口/收银台/库存区；不在 manifest collections，由 LoadGameConfig 额外读取；失败回退内置镜像并记录诊断）。
  - application：`StoreLayoutService.ts`（新局/严格恢复/带诊断回退；草稿/提交/取消/回滚；validatePlacement）。
  - 存档 **v4**：`GameSaveSnapshot` + layout section（仅 committed，7 整数/实例，无草稿/UI）；`GameSaveMigrations` v1→v2→v3→v4 链（v3→v4 默认布局确定性/幂等；缺/非法 layout 回退默认+诊断，不拒绝整档）；validator/fixture/指纹（layout 目录/默认值被指纹排除；旧 v3 指纹仍兼容）/runtime restore/save 服务。
  - 运行入口：`GameRuntime.storeLayout`、`getStoreLayoutSnapshot()`、`getStoreLayoutDiagnostics()`、`getStoreLayout()`（config registry）。
- **测试**：+4 文件 +46 项（`tests/unit/layout/StoreLayoutDefaults.test.ts` 8、`StoreLayout.test.ts` 16、`StoreLayoutService.test.ts` 9、`tests/integration/save/StoreLayoutSaveV4.test.ts` 13）；全量 102 文件/658 项、typecheck0、validate 3/3。
- **未接线/后续**：011B 装修模式 UI/拖动/旋转/撤销/确认取消；011C 动态导航与可达性校验；011D 装饰区域增益真实应用与 UI 来源；011E 无货架干净底图/模块化精灵/装饰/图标；GameBootstrap 尚未消费 `loaded.layoutDiagnostics`/呈现布局；当前玩法仍使用烘焙场景。详见证据 README 与架构师回复。
