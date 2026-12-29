## 1. 接入和基线
- [x] 1.1 读 TASK-025 与 AGENTS，记录版本、工作树、授权边界、官方 OpenSpec 接入与验证结果。备份草案，复核 schema 与已有 spec，更新变更 ID 链接。
- [x] 1.2 从 024 隔离新档复现原装修、门、三架交互、顾客队列与收银，记录实际玩家 AABB、员工站位、预留和默认路径。冻结旧配置夹具与合成档，禁止读取玩家档。
## 2. 几何与通行
- [x] 2.1 按 design 扩展布局定义、校验和镜像，先在 StoreLayoutDefaults、StoreLayout 测试默认等价、负坐标、边界、旋转、服务面、前坪和槽位。
- [x] 2.2 对接 StoreAccessibility、DynamicCustomerRoute、StoreLayoutRuntimeFactory，测试每种封堵、扫掠、对角角点、队位与员工接近。新增候选区必须先跑连通性。
- [x] 2.3 整合预检与事务提交，测试忙碌保护、版本冲突、失败回滚、缓存失效与切场重建。
## 3. 编辑与经营
- [x] 3.1 扩展现有编辑器。实现吸附、反馈、旋转、撤销、取消与确认。先室内，再自店前坪及墙面。记录桌面、触屏命中与渲染对照。
- [x] 3.2 复用三容器实现规格替换及品类和容量限制。核对成本、预留、售价、自动补货、收银。隔离验证一次区域解锁、资金不足和重复提交。
- [x] 3.3 实施显式读档兼容和迁移，检查恢复顺序、资源缺失与损坏保护。对照 024 剧情、装修、天气和库存。
## 4. 验收与归档
- [x] 4.1 运行项目核心与完整类型检查、内容校验、Vitest 全量及工具回归，使用实际 Cocos 3.8.8 构建独立快照，核对端口不冲突。
- [x] 4.2 按 delta spec 逐项走真实 H5，留 docs/evidence/TASK-025 的正常比例前后图、录屏、种子、候选格与原因、路径轨迹、库存账目和存档差异。区分 UI 实走、注入和微信真机。
- [x] 4.3 verify 对照每条需求、测试与证据，更新 TASK、数据契约、设计、项目状态与 ROADMAP。未通过列阻塞，不先 archive。验收满足后按官方流程合并规格并归档，记录链接。


## 5. 实施结果索引（2026-12-29）
- 5.1 默认布局/可达性/迁移/容量与费用：`tests/unit/layout/GridSpace.test.ts`、`tests/unit/layout/ShopGridLayout025.test.ts` 与更新后的既有 123 文件测试，最终 125 文件 / 895 项全绿。
- 5.2 真实 H5：`docs/evidence/TASK-025/README.md`、`verify-025.cjs`、`verify-exterior-025.cjs`、`*-result.json`；桌面 19/19、触屏 19/19、老街 9/9；本地录像 `grid-edit-desktop.webm` 已 git-ignore，未提交。
- 5.3 本次归档：`openspec validate shop-grid-layout --strict` 通过后 `openspec archive shop-grid-layout --yes`，增量合入 `openspec/specs/shop-grid-layout/spec.md`。
