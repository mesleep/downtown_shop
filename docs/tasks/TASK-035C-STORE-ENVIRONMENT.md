# TASK-035C · 正式装修/环境服务领域及 Cocos 管理视图
2026-12-30 16:08 CST，实施前，基线 a22d6d0。承接 TASK-035/034 真实经营接入。此分支仅实现独立领域、应用、Cocos模块，A负责顾客与布局、根负责正式 runtime/save 接线；独立模块的测试不等于正式游戏验收。
## 数据与接口契约
- 新 section StoreEnvironmentSnapshot schema1：互斥 wallpaperId/floorMaterialId、shelfAttachments[{hostId,kind}]（稳定复合键，每种槽位一项）、wallDecorations[{wallId,slot,kind}]、speaker:null/配置（合法墙宿主、槽位、品质、曲目、音量、开关）。严格字段、已知ID、有限数值、重复/无效宿主/低等级/共享墙位全部拒绝；无 derived 数值、业务时钟、存储。
- StoreEnvironmentService.createNew/restore(raw,layout,economy,effects)，execute(command) 单次验证后提交；exportSnapshot canonical copy；reconcileCommittedLayout() 只清除已提交货架被移除后的挂件（草稿不影响真实）。等级读真实 ShopEconomy.getShopLevel，LV2招牌、LV3灯（目前正式最高LV2，灯仍锁定）；表面档位及墙挂/音响暂无确认成本，不生成收入/伪造支付，当前原型阶段不结费用，落地装饰始终原 StoreLayoutService。设置对真实已提交布局和容量/服务位无改动。
- 墙位来自已提交 definition.fixedRegions kind=wall 和 actual coarse placement bounds、沿墙80px段；按物理内缘坐标布置，跳过入口，不能同一个墙位同时安装音响与挂饰。货架仅实际 interior shelf + containerId，并随宿主移动/旋转或替换。
- offerAttractionBonusBps(containerId,itemId) 仅对实际库存未预留且真实品类允许的货架报价：原 StoreLayoutEffectsService 的 local purchase weight + 宿主挂件(400/600bps TUNING) + 墙挂距(300/400bps,近衰减)，总上限3000bps。additionalOfferAttractionBonusBps 为相对既有购买权重的净增量；根/A只能接一次，不改订单价格、基础零售价、库存或账本。通过 StoreLayoutDemandPolicy 可选 callback 合并有效需求（保留旧行为）。
- observeComfortAt({x,y}) 仅实际处于未锁店内可通行点的样本(表面0..4+已安装且有效可播音响适宜音量覆盖0..3)。A 每位实际顾客持续累积 max observedComfort，存入顾客 schema3，真实成功离场时 applyExperienceScore(base,observedComfort,completed) 一次，不修改失败评分、封顶100、不重复登记顾客或收入。当前资产清单仅项目合法原生原创小镇主题，另外4曲目均不可播、配置可选但无虚假舒适度；实际原生主题通过现有音频唯一播放通道的临时 store override（不写用户全局设置、不另播重叠曲），关闭后恢复全局BGM，资料不足不假称播放，实测留集成。
- StoreEnvironmentPanel 基于 ModalController 实际按钮，选择表面、宿主/墙位、奖励与音响；StoreEnvironmentWorldView 读取实际提交快照，零新增碰撞；ShopIsoArt 可选 palette 参数默认不变，根接入 WorldView 重绘/场景销毁。父线程负责真实入口及端到端验收。
## 验收
真实布局/经济对象测试配置、等级、库存/报价、法定墙位、挂件不改空间、资费/账本不变、独立 save section 严校验、真实点舒适度及关闭/无素材、幂等读写。Core/full tsc、资源/meta、OpenSpec；不能无正式接线而声称已实际游戏交互。
- 核实现状：正式绿植只增加耐心、暖灯只增加饮料价格、地毯/招牌无购买权重。为实现用户确认的附近吸引力，现有目录室内装饰在对应报价未已贡献 purchase_weight 时，追加通用近距250bps（距占地两基础粗格线性衰减；同catalog取最高，跨catalog合计与其它购买权重统一3000上限）。原有效价格/耐心功能不重复增益、不改；只对真实供货兼容报价调权。

## 独立实现/结果 · NEEDS_REVIEW
新增 StoreEnvironment 纯数据/应用、Cocos实际管理面板、店内材质/挂件/墙面/音响图形处理、复用现有BGM临时音量与原 StoreLayoutDemandPolicy 可选净增益。严格真实布局与经济接口；本分支未接入GameRuntime、GameSave、顾客评价或正式按钮，由根协调A后合入。Core 941/941、两项TS检查（完整用已有prototype需要resolveJsonModule）和真实Creator 3.8.8 Web Mobile构建成功；实际新正式入口未开放、未主观验收或听感验证。根具体接线 API 与真实检查详见 [证据](../evidence/TASK-035C/README.md)。
- 面板验收前复盘：从其它标签切换进音响页时，应默认选择既有音响合法墙位，避免只改曲目/音量却误移动。修正切页选择；正式UI点击待根验收。
