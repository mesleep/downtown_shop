# TASK-033 实际独立热食原型验收
- desktop-complete.png：真实运行结束的指标与同一到达序列9方案对照完整画面。
- desktop-live.png / touch-live.png：实际运行11游戏分钟，员工正在制作、真实取餐后入座，库存与成交均动态。
- *-interrupt.png：点击在岗员工离岗，真实中断正在制作订单并记录损耗。
- *-comparison.png：对照独立仿真，不改变实时状态。
- browser-results.json：desktop 13/13、touch 13/13，共26/26，无异常，含无员工/无座/缺连带库存各真实结果。
- comparison-results.json：核心运行真实输出参数和结果。
- Node 5项分组核心测试：无员工、幂等订单及中断损耗、相同输入/材料/成本守恒、独占座位与释放/连带品库存、真实满意度及员工速度。
- 重现：Node24下 `node tools/prepared-food-prototype/build.mjs`（自包含HTML）；`node --test tools/prepared-food-prototype/core.test.cjs`；本机有 Playwright Core/Chrome 时 `node tools/prepared-food-prototype/browser-test.cjs`，只验证 file:// 页，不碰正式服务。

满意度统一最近20位真实离店顾客，默认场景24份评价、最近20条均值95.0；无座67.0、连带缺货91.6。所有截图与 JSON 已重新生成。
