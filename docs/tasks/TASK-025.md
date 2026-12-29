# TASK-025 · 店铺网格与家具经营 · 待其他 Agent 实施

## $(date '+%F %T %Z') 事前记录 · 本轮仅交接与正常推送
用户授权只写方案。基线为 024 的已验证 H5，配置和 DefaultStoreLayout 已有 16px 网格、室内 960×704、老街自店前坪及固定墙面槽位。需要让玩家能精确布置并让经营真实使用同一布局。先核对现有编辑、寻路、容量和存档，再写本文件和 openspec/changes/shop-grid-layout/ 的 proposal、design、delta spec、tasks 草案。只追加 ROADMAP 入口和初始化目标摘要。未发现 openspec CLI 或目录，接手者按官方已有项目指南初始化、核验草案后方可实施。本轮不安装、不改游戏、配置、美术或存档，不启动 025 服务。
验收为实际路径和参数有出处、场景可复测、文档相互链接。保留 020–024 旧服务。提交前核对现有 origin/main、已领先历史和候选差异，排除私密数据、本地配置、缓存及大型证据。仅正常快进推送并核对 SHA，出现分歧即停止。回退只撤本轮文档增量，不重置历史。

## 交给下一位开发者
变更标识 shop-grid-layout。以下为官方 spec-driven 结构的手写草案。机器上未找到 openspec 命令，未初始化、未运行 CLI 校验、未实施、未归档。优先阅读 [024 实测](TASK-024.md) 与 [项目流程](../DEVELOPMENT-WORKFLOW.md)。保留手写草案副本和当前 git 状态，参照 [官方项目](https://github.com/Fission-AI/OpenSpec) 对既有仓库接入。先核对当前版本、帮助和所需集成，安装须遵守项目授权。避免初始化覆盖 AGENTS 或生成同名变更。核对工具识别的 schema、已有规格及变更状态，再按当前版本验证（如 openspec status --change shop-grid-layout 与 openspec validate shop-grid-layout --strict）。若已有等价能力，把相应 ADDED 调整为完整 MODIFIED，保留历史行为。未验证不得打勾。

1. [proposal](../../openspec/changes/shop-grid-layout/proposal.md) 界定目的和非目标。
2. [design](../../openspec/changes/shop-grid-layout/design.md) 给出真实基线、坐标算例、接口、迁移和回退。
3. [delta spec](../../openspec/changes/shop-grid-layout/specs/shop-grid-layout/spec.md) 是可观察的验收契约。
4. [tasks](../../openspec/changes/shop-grid-layout/tasks.md) 按依赖拆解。先做默认布局不变和可达性，再做编辑与经营。执行前在此补真实时间、复现截图、拟改文件差异。执行后逐项附日志、预期与实际，并记录 verify 与 archive 地址。

旧版保留 18020–18025 及 7459，024 正式试玩使用 18024，18025 已被人物包预览占用。新端口建议 18026，先查监听，不可占用已运行服务。预览路径建议 /town-shop-025/，现在没有创建。浏览器使用隔离资料，禁读玩家真实档。不得将本次设计草案视为经济或美术最终批准。

## $(date '+%F %T %Z') · 交接检查
已完成本任务索引、proposal、design、delta spec 与未勾选的 tasks。核对了 024 配置及相关源码，变更草案可从上述四个链接定位。当前项目 Vitest 123 文件、878 项通过，仅用于核对 024 基线和仓库文档摘要，不能作为 025 行为证据。025 尚未实现，OpenSpec CLI 未安装或运行。完整本机验收页仅留开发 Mac，仓库保留 [024 对照图](../evidence/TASK-024/小城有间店-024人物剧情对照.png) 和两份隔离剧情 JSON。拟推送目标为现有 origin/main，检查时本地领先 45 个已有提交，包含历史美术和视频。保留原历史，不追加本机缓存或整批验收文件。
