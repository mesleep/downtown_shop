# TASK-046-A2 独立委派采购表现层
基线 88015f4。先读 EMPLOYEE-PROCUREMENT-046、既有 ShopUiController / ShopCartPanel / ModalController / EmployeeManagementView。原市场采购草稿绑定实际市场 modal，不能复用有副作用的原 controller；复用商品图标、滚动、按钮与容量条等现有原语，纯本地草稿与明确 core port。

## 目标和范围（事前）
- 新 EmployeeProcurementView 单独弹窗：选员工/供应商，带商品图标、实际报价、仓/架合计及数量 +/-1/5 的滚动列表；已选清单过滤保留草稿；预算上限（自动按草稿或用户明确调整）独立清晰显示，仓容量和资金实际数值，往返报价和预计时间由核心提供，不自己估造。派单按钮只有实际报价允许才可按，确认前不建单。
- 已有订单页：实际 phase/员工/供应商、数量、预算、预计支出、实付和实际到货，按实际状态画阶段点，不把预计完成百分比当真实进度。可取消仅由真实 core port 决定；状态失败显示实际原因。关闭再进入只读真实订单。
- 钱与仓位尚未预留、回仓才付款、不自动上架的短提示必须常驻，避免误导。状态更新由根调用 refresh 或打开重新读；无壁钟推进或后台订单，UI 不保存草稿。
- 复用统一 ModalController 和 ShopUiPrimitives，范围仅独立组件与纯 helper/types、纯布局/状态单测。根负责 GameBootstrap / EmployeeManagementView / runtime 实际端口与新入口，不能声称独立组件已在正式 H5 可玩。需真实 Creator 3.8.8 资源 meta + TS、独立纯 tests，最终后续由根接入并桌面+横屏实际验收。
- 回退删除新增独立模块即可，旧存档/市场 modal/经济代码不动。

## 实际独立实现与初验
新 `EmployeeProcurementPanelModel.ts` 定义纯 UI 端口、独立草稿/预算、稳定 requestId 和真实阶段呈现；`EmployeeProcurementView.ts` 复用现有 Cocos 原语实现商品图标、列表滚动、数量快捷 +/-1/5、员工/供应商选取、已选筛选、实际报价和仓量/资金、往返与班次、预算调整、明确到仓付款、真实订单历史与取消反馈。`EmployeeProcurementActions` 由根真实 runtime adapter 提供；新弹窗不自身改变暂停或时间。独立测试3/3，core/full TypeScript 通过，实际 Creator 导入生成两份 .meta（正式 build 仍待完成）；尚未接 runtime 或实测 H5，不宣称可玩。根接入时确认所有 quote reason 已翻译为玩家可读中文，实际订单取消/失败原因以及员工真实区域状态并非 UI 推断。

## 增量设计（刷新，修改前）
根要求运行中每游戏分钟调用订单刷新。`refreshOrdersIfChanged()` 只订单页比较实际订单签名（阶段、取消、失败、实付/入库以及剩余/经过时间分5分钟桶），只有差异才重建；保留滚动 offset。弹窗根捕获触点开始/终止，在手指/鼠标按住任意控件期间不重建，下一分钟可补刷新；手动刷新按钮也可重新取真实订单。草稿页绝不自动重绘，确认仍实时验报价。刷新不修改业务/计时、不自动采购。新增纯签名单测，实际H5待根集成。

刷新实际完成：`refreshOrdersIfChanged` 只在订单页且无活跃触点时进行，纯签名4/4（含实际终态及账单变化、5分钟效果），core/full TS通过。原资源文件的真实 Creator .meta 不改。未联调正式订单入口。

### 最终截图复核后的文字小修（实施前）
触屏采购图实际出现“仓0 架12”“仓空200”，与用户较早明确反馈的库存口径不直观有冲突。将采购清单的紧凑简称换为“仓库 0 · 货架 12”，右侧保留容量条并写“仓库余量”而非“仓空”；不改变数据、布局结构、库存或时间。重新构建、复验触屏可读性。
