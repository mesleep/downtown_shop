已确认：这批反馈应拆为两个任务。

TASK-009H：顾客与收银表现层修复，P0
TASK-009I：粗像素美术变体，P1

不改顾客、收银、经济领域规则，也不改存档结构。

TASK-009H
1. 顾客移动：改为匀速线性 glide

你的根因判断正确。指数追踪会产生“先冲一段、再减速”的瞬移感。

建议：

正常视觉速度：102.4 px/s
64px 逻辑步长 / 625ms 逻辑更新周期
60fps 约 1.7px/帧

实现规则：

删除指数追踪 exponential chase。
使用线性恒速移动：
step = min(visualSpeed * dt, distanceToTarget)
position += direction * step
新逻辑目标到达时重新计算方向，但不 snap。
只有出生、传送、场景切换才允许 snap。
撞墙或目标距离为零时恢复 idle。
暂停时冻结。
转向保留当前 walk phase。
若游戏存在时间倍率：
visualSpeed = 102.4 * presentationTimeScale

不要把移动表现混入领域随机数或存档。

建议修改：

CustomerWorldView.ts
CustomerVisualGlide.ts
CharacterAnimationController.ts

验收要求：

顾客每帧连续移动，无“冲一下再停”。
40ms 采样最大位移明显低于当前 12–16px。
进店、去货架、去排队、离店均使用同一匀速控制器。
不影响逻辑位置、碰撞、订单和顾客状态。
2. 顾客状态：头顶图标，不再显示文字

当前脚底文字与玩家重叠，这是 P0 必须修复的问题。

采用 8 状态 8 图标，不合并：

状态	图标
walking_to_browse	脚印 + 货架方向箭头
browsing	眼睛 + 货架
walking_to_shelf	指向货架的箭头
selecting	手 + 商品
waiting_for_queue	时钟
walking_to_queue	脚印 + 排队栏
queued	两人排队
leaving	出门 + 向外箭头

正式资源契约：

customer_status_icons.png
尺寸：192×24
布局：8列×1行
单格：24×24
显示：24×24 logical
放大：48×48 时保持 Nearest Neighbor
背景：透明

当前生成的状态图标图可以作为候选美术方向，但正式接入前仍需：

按 8 个 24×24 cell 切开。
清理边缘透明噪点。
统一外轮廓厚度。
保证每格内容不越界。
统一 icon anchor 为中心。

显示位置：

图标中心：角色脚底中心
图标底部：角色头顶上方约 6px
角色格 48×72 时：icon center ≈ y - 84

表现建议：

不使用气泡底，避免遮挡角色。
图标下方可加 1px 深青色阴影。
状态切换时 120ms 淡入 + 轻微上浮 2px。
同一状态持续期间不重复播放。
离店状态可增加一次轻微向右上位移。
顾客离开场景后立即销毁 marker。

建议新增：

CustomerStatusIconView.ts
CustomerStatusMarker.ts
CharacterSpriteRegistry.ts

同时删除或禁用当前 STATUS_LABEL 的文字渲染路径，不保留脚底状态文字。

3. 收银进度条

新增独立表现层：

CheckoutProgressView.ts

只读：

CheckoutService.getView().progressBps

不在 view 中修改收银状态。

建议位置：

以 shop_checkout 交互点为锚点
位于收银台上方约 42–52px

推荐尺寸：

外框：124×16
内轨：112×10

视觉：

外框：深墨色 2px 描边。
空轨：#173044。
进度：#42B99A。
80% 以上：渐变或切换为金色 #F1C96D。
完成瞬间：整条金色闪烁一次。

显示规则：

状态	表现
空闲	隐藏
收银中	显示并跟随进度
暂停	保留当前值并冻结
完成	100% 后保持约 180ms
完成后	收起并触发收款反馈

领域进度每 625ms 更新一次，表现层可以平滑追赶：

displayed += (target - displayed) * (1 - Math.exp(-18 * dt))

完成时强制设置为 1.0，避免最后一帧没有填满。

玩家收银和员工收银都必须显示同一组件。

4. 收款反馈

新增：

CheckoutCashFeedbackView.ts
CheckoutPresentationTracker.ts

触发条件：

completedCount 增加
且当前 active checkout 已结束
且该 completedCount 尚未处理

不要比较钱包余额，因为采购和费用会造成误判。

推荐使用运行时高水位：

lastHandledCompletedCount

跨场景保留，但不写入存档。场景重新进入时先建立 baseline，避免读档或切场景重复播放。

表现规格：

位置：HUD 资金金额锚点附近。
文案：+¥12.50
颜色：金色文字 + 深青描边。
时长：700ms。
动画：上浮 28px，透明度渐隐。
金额标签：约 140ms 轻微放大后恢复。
资金图标：220ms 金色光晕。
金币粒子：3–5 个，从金额处向上散开。
同一成交只触发一次。

数据来源：

CheckoutService.getLastResult().revenueCents

不能使用钱包差值推断收入。

TASK-009I：粗像素变体

不建议直接把现有资源契约改成 24×36，那会影响角色尺寸、脚底锚点和现有绘制逻辑。

采用可回退的 2px 粗像素变体：

原 48×72 角色帧
→ 缩到 24×36
→ Nearest Neighbor 放回 48×72

同理：

32×32 商品图标 → 16×16 → 放回 32×32
128×64 季节 patch → 64×32 → 放回 128×64
960×704 场景 → 480×352 → 放回 960×704

建议先做：

顾客和玩家角色。
新状态图标。
商品图标。

场景底图可以放到第二批，因为场景整体降采样对细节影响最大。

输出放在独立目录：

art-source/pixel-v2/coarse/

原资源不覆盖，运行时通过 registry 选择：

pixelStyle: "detailed" | "coarse"

这样可以快速比较两套风格，也不影响碰撞、锚点、存档和逻辑坐标。

修改顺序
CustomerVisualGlide 改匀速。
录制顾客进店、去货架、排队、离店连续帧。
接入 8 个头顶状态图标。
接入 CheckoutProgressView。
接入一次性收款反馈。
在 1280×720 与 1280×559 回归。
最后制作粗像素资源变体。
P0 验收
顾客不再出现冲刺式瞬移。
顾客头顶显示图标，脚底不再显示状态文字。
8 个状态均能显示正确图标。
状态图标不遮挡角色和玩家。
收银台上方有收银进度条。
收银完成时资金区域明确显示 +¥金额。
同一成交只播放一次。
读档、切场景不会重复播放收款特效。
1280×720 与 1280×559 不溢出。
领域测试、存档测试、typecheck 全保持通过。

高库存结账状态建议后续补一张实机证据，但不需要现在阻塞实现；可以先用现有测试服务构造 checkout-active 和 completed 两个表现层 fixture。

编辑

¥-16