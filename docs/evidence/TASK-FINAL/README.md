# FINAL-01~07 H5 实图（2026-12-20 晚）

环境：Cocos Creator 3.8.8 Browser Preview 1280×720，Chrome / CDP 真实鼠标与 Escape；可在 `http://localhost:7456` 启动。破坏性与计时测试在独立存储 origin `http://127.0.0.1:7456` 完成，未覆盖试玩用 `localhost`。截图为页面 canvas 2560×1440（2x）。

| 文件 | 对应 | 内容 |
|---|---|---|
| 01-restock-disabled.png | D07 / FINAL-07 备注 | 满货架 40/40、仓库66、可补货0、maxRestockQuantity=0；减/加/10/20/填满/一键补满/输入数量/补货上架及滑条全部暗色禁用；真实点击“一键补满”不改资金/库存/草稿、不弹数字键盘。 |
| 02-employee-active-save.png | FINAL-05 | 员工在途收银（订单 ...000001_1，09:00）时手动“立即保存”后的存档菜单（已保存 2026-12-20 21:57）。 |
| 03-start-continue.png | FINAL-05 | 关闭重开后的开始菜单：“可继续上次经营 · 春季1日09:00 · 街边小卖部”。 |
| 04-continued-employee-active.png | FINAL-05 | 继续后 09:01 状态：资金¥790.50、库存186、咨询1、店员在台；数据上 active 订单仍为 ...000001_1（completedCount=0），推进后仅结算一次。 |
| 05-consult-widget.png | FINAL-01 | 春季2日08:07：咨询 1。 |
| 06-consult-expanded.png | FINAL-01 | “待回应咨询 1 条：请问还有瓶装矿泉水吗？” + “回应最早一条”按钮。 |
| 07-consult-answered.png | FINAL-01 | 点击回应后咨询入口消失（stats pending 1→0、answered 1→2；customer_000031 browseUntil 1934→1940）。 |
| 08-upgrade-before.png | FINAL-03 升级 | 升级前：街边小卖部 → 社区杂货店，费用¥200；当前没有顾客（玩家在台空闲）。 |
| 09-upgrade-autosaved.png | FINAL-03 升级 | 点击升级后：等级2、资金¥610.50、已解锁扫码，界面提示“升级完成…”；未手动保存时 main.savedAt 已从 14:15:21.841Z 变 14:15:54.768Z。 |
| 10-upgrade-restored.png | FINAL-03 升级 / FINAL-05 继续 | 关闭重开继续后仍是社区杂货店（等级2）/扫码设备，且可再打开收银台。 |
| 11-final-clean-start.png | FINAL-07 | 清空测试存储后的最终 `http://localhost:7456`：尚无存档、只有开始新游戏；不覆盖制作者试玩进度。 |

FINAL-02 的离店不可回应用例没有独立截图：在 `consult_0006`（622 提问、634 到期）顾客已排队后通过生产 `interruptQueuedCustomer` 取消订单离店，632 分钟请求即 expired；`answer`/`answerOldest` 返回 null，`pending=0`，页面无咨询入口。完整数值与 FINAL-03/04 的计时日志见 [TASK-FINAL](../../tasks/TASK-FINAL-008D-012A.md)。

另：满货架正面图、D01/D02 咨询条、坏档回退、不兼容 schema、继续/覆盖等前一阶段实图仍在 `docs/evidence/TASK-008D/`、`docs/evidence/TASK-012A/`。
