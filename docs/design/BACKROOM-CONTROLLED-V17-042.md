# 042 · v17受控后场核心接线（实施前）

当前已发布 v16 保持原入口/存档；创建仅显式 `backroom-layout-v1`（装备成长之后）新局候选，outer schema17、固定独立save key，旧版本既不迁移也不默认切换。暂不修改 GameBootstrap/UI/已运行服务。依据纯原型及任务设计，本轮固定8×7前4后3、门列4、实体16px墙/y352，前场真实三个合法小售卖架（保留实例/容器）和固定收银/入口；后场安装基础40+小架40+大架80，真实容量160。原型实际合法几何 immutable 纯派生，不让玩家随意移动隔断/仓架/改比例；提供独立纯候选合法性校验，未来正式审批流程和容量事务另做。v17不开放尚未验证双路的热食/餐位，不能假装完整042/空店/休息接线。开局保留既有solo start、scheduled/endurance/checkout growth；新配置 overlay 仓容量160由三个已装实际仓架派生，旧等级仓+60置0避免幽灵容量，货架等级规则原样，旧v11–v16不变。新开局真实Ledger不凭空收设备钱，同一InventoryContainer与原采购/搬运/交易；只给免费起始真实基础设施。

- 使用已实证 BackroomGeometryPrototype，定义中标记新模式、固定几何/fixture与独立后场mask；物理definition供玩家碰撞、员工和仓库access，customer route只在工厂派生中加mask。禁止顾客整个后场，无真实物理墙处的mask只限制顾客路线，不阻塞玩家。实际开局完整可达、员工/玩家从入口真实门和后场取货。
- v17外层必须新增固定marker（精确字段/值/布局几何锚），严格读取，保存validator校验实际布局/库存。旧schema带marker或v17缺marker/错配拒绝；v16及旧版本/内容指纹保持。旧默认布局无这个marker，新器具不入旧档。核心导出新slot独立key，根之后决定UI激活。
- 受控版本的墙/仓架不进入普通可拖放目录，安装已固定。若前场改布局，必须先通过共用原型validateBackroomPrototype的真实双路及容量预检，候选非法拒绝不扣费/不损失。当前阶段可保守冻结室内和扩建改动（避免新位置/热食及员工/顾客在途交接风险），仅纯候选校验与错误提示透明；禁止假装边界可任意编辑。若后续原子结算完备再开布局功能。
- 真实核心验收：新显式v17、旧v16相同、真实warehouse 160+采购及A0后场装箱→实际路径到架→摆放2min→库存转移、背包无重复、实际顾客从不出后场、员工实际仓点可走并能真实工作、保存恢复含活动搬运/ledger，超容量、改门堵及更改marker拒绝。使用真实现有运行时、模拟游戏时钟/真实WorldNavigation输入，不改正式应用/存档。若共享变更风险超可控范围，立即停并交具体尚缺实施项。

## 已实现与实证（2026-12-30，独立候选 branch）

- `GameRuntime.createNewFromConfig(...,"equipment-growth-v1","backroom-layout-v1")` 以及同样末尾参数的 getOrLoad 只显式启动新模式。由 `withBackroomLayoutConfig` 从已有正式 food/equipment 配置构造独立 registry；模板 `buildControlledBackroomDefinition` 通过原型真实双图验证生成固定室内，保存独立内容版本后缀。前4/后3固定，合法三前场小售卖架，保持原实例/容器ID（新局新货架容量和品类读取真实小架定义，不能装不符品类；绝不变更旧档），固定现实仓储三个已安装件40+40+80=160。新模式原等级仓库奖金0，容量不再叠加幽灵60，旧v16仓容量200及旧增长规则原样。
- `StoreLayoutRuntimeFactory.buildStoreDynamicRoute` v17使用仅顾客视图rear mask和原 DynamicCustomerRoute 加真实边扫掠验证；物理 StoreLayoutService 仅用真实墙门及仓架，原玩家/employee物理、A0、导航和收银使用这一份实际定义，不创建第二份库存或交易。后场固定储位真实交互坐标(200,486)，16px实际reach格(200,472)。未添加假货物搬运/虚假生产。
- 正式运行时v17固定室内格、仓架、边界及扩建状态，普通layout编辑只能提交外观变更。Runtime和直接Service提交、rollback、restore均守住固定实物，非法候选无扣费/无状态改动。原 `validateBackroomPrototype` 与 `deriveBackroomPartition` 可独立校验将来可调比例/仓布局、容量和路径（并非当前可编辑/付款的功能）。热食/用餐设施安装因本轮固定室内而暂不可用，未篡改旧v16及其完整餐区能力；后续双角色FoodSpace、仓储变更原子结算与持久化须接上再解锁。根后续UI应明确「当前后场原型，固定室内/仓架，仅外观编辑」，不要给用户热食/餐区已经接通的错觉。
- save外层17带 `backroom:{schemaVersion:1,mode:"backroom-layout-v1",zoning:{boundaryRow:4,doorCol:4,publicUses:[]},racks:[...]}`，严格匹配固定几何，错标/缺标/降级16拒绝。底层layout仍v4合法既有格式，因固定候选无需提前宣称完整可编辑v5。真实stock/economy/ledger和劳动save必须严格回环。新独立 `BACKROOM_MAIN_KEY=town_shop.save.backroom-layout.main.v1`、`BACKROOM_BACKUP_KEY=town_shop.save.backroom-layout.backup.v1` 加入真实 SaveSlotStore 的严格版本/配对判定；旧主备key无需变更，v17不能落旧slot、v16不能落新slot。现Bootstrap/UI不传模式/不选新存档键，必须由根后续显式新预览选择，不能覆盖当前用户的v16入口或档位。

### 实际验证

`npm run test:core -- --maxWorkers=2 tests/integration/save/BackroomV17Runtime.test.ts` 4/4，约0.49秒；完整core 160文件1075测试通过、4个显式 opt-in 旧审计跳过（24.23秒）；`npm run typecheck:core` 通过。实际GameRuntime与真实WorldNavigation键控方向/连续sweep，不读取或改用户档，不部署新版本。

1. 新局v17容量160，旧显式v16仍仓200且无marker；各自export→restore→export完全相等；真实SaveSlotStore以独立内存存储保存两个版本，交叉slot写入和混配主备拒绝，旧v16槽原内容完全保持。缺失/伪造marker、降级16、篡改解锁区拒绝。
2. 实际玩家从前场尝试隔空仓加载被拒，走WorldNavigation合法路径穿80px门，真实到(200,472)仓取货格；购买4辣条后装箱2min，carry阶段save/restore不改货和意向；实际走至前架(280,104)，装卸2min完成4件真实唯一transfer，仓4→0，架0→4，采购账本不重复/无直接注入。接原收银位置，通过原玩家真实enterCheckout/FIFO/账本；随后400游戏分钟实际15到店、2成交、12缺货（只采购4件的刻意小fixture）、1仍在店，所有真实顾客脚位皆y<352。收银实际交易数与唯一真实销售ledger条数一致，最终再完整保存恢复。玩家位置移动通过实际 WorldNavigation 碰撞而非设置坐标；测试中不将辅助路径运动delta累计作为真实游戏时钟路程，不能作为039或041实际往返时间样本。
3. 真实Roster招聘、分配restock，购买6瓶水。员工真实进后场、到正确货架完整转移、携货中读档不重复，仓6→0、架0→6，再完整保存恢复。
4. 原采购事务请求161件超160容量直接原子拒绝，钱包/存货及账本均相等；实际north_bay装修申请即便草稿合法也拒绝正式确认，不扣费、不改变已提交布局；取消草稿后保存恢复完全一致。

本轮仅受控核心闭环。后仓美术/视觉遮挡、实际H5移动/编辑菜单标识、真实市场往返、可调比例/仓设施的原子容量和资金结算、正式热食/就餐与休息槽、可拆空商业场景仍未实测/未接入。没有替换正在玩的v16、本地用户档或资源文件。
