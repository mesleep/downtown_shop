# TASK-046-A2 独立委派采购表现层
基线 88015f4。先读 EMPLOYEE-PROCUREMENT-046、既有 ShopUiController / ShopCartPanel / ModalController / EmployeeManagementView。原市场采购草稿绑定实际市场 modal，不能复用有副作用的原 controller；复用商品图标、滚动、按钮与容量条等现有原语，纯本地草稿与明确 core port。

## 目标和范围（事前）
- 新 EmployeeProcurementView 单独弹窗：选员工/供应商，带商品图标、实际报价、仓/架合计及数量 +/-1/5 的滚动列表；已选清单过滤保留草稿；预算上限（自动按草稿或用户明确调整）独立清晰显示，仓容量和资金实际数值，往返报价和预计时间由核心提供，不自己估造。派单按钮只有实际报价允许才可按，确认前不建单。
- 已有订单页：实际 phase/员工/供应商、数量、预算、预计支出、实付和实际到货，按实际状态画阶段点，不把预计完成百分比当真实进度。可取消仅由真实 core port 决定；状态失败显示实际原因。关闭再进入只读真实订单。
- 钱与仓位尚未预留、回仓才付款、不自动上架的短提示必须常驻，避免误导。状态更新由根调用 refresh 或打开重新读；无壁钟推进或后台订单，UI 不保存草稿。
- 复用统一 ModalController 和 ShopUiPrimitives，范围仅独立组件与纯 helper/types、纯布局/状态单测。根负责 GameBootstrap / EmployeeManagementView / runtime 实际端口与新入口，不能声称独立组件已在正式 H5 可玩。需真实 Creator 3.8.8 资源 meta + TS、独立纯 tests，最终后续由根接入并桌面+横屏实际验收。
- 回退删除新增独立模块即可，旧存档/市场 modal/经济代码不动。
