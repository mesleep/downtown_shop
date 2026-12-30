# TASK-035C/036 · 正式管理入口与表现接线
2026-12-30 16:22 CST，先记录设计。基线 f36ac43，领域环境、雇佣、真实双员工已合并；root独立实现v10 Runtime/Save，禁止本分支修改domain/application/runtime/save。
- GameBootstrap 两个新局/载入工厂调用追加 management-v1 模式；旧档读出的 optional services 缺少时完全走既有逻辑。
- 营业管理（店内）新增员工管理、环境装修/音响两个明确入口；复用各自真实 Cocos面板。独立管理暂停令牌，清输入/镜头拖拽，关闭释放自己的令牌、同步世界并触发既有 autoSaveIfSafe；键盘ESC关闭，面板期间拒绝开启其它营业/存档/编辑器，禁止世界触摸穿透。销毁/重建场景先释放面板和暂停，不在已销毁场景强行刷新或存旧runtime。
- 统一时钟有roster时调用其真实 advanceTo，否则原 employeeAutomation.advanceTo；已有OperatingFinance负责employment发薪推进，不能重复。主员工保留原节点及历史视觉契约；辅助员工按稳定ID创建 EmployeeWorldView(identity)，每帧真实状态，离职销毁/场景销毁，布局提交后复建表现缓存。原快捷主员工调岗通过roster.assign。
- 营业环境素材在真实 syncTownPresentation 后用 StoreEnvironmentWorldView，同一 storeLayout 已提交数据；实际玩家位置/区域用于音响，店外清临时override，面板只调真实服务公开command，缺音源方案不播放，不碰全局设置。
- 验证入口代码、Cocos TS及旧回归；新的字段签名由root随后统一合并验证。本分支不直接改Runtime/Save，不宣称未实际接线后的端到端通过。
