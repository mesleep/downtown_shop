我看完了 trace、顾客 contact sheet 和收银进度证据。结论很明确：

顾客主要问题不是硬瞬移，而是路径目标耗尽后等待下一个 625ms tick，造成拐角处约 83ms 静止。

玩家位置已经稳定，但 192px/s 下固定 7.5fps 步态会有轻微滑步，应改成按实际位移推进步态。

收银条的阶梯问题完全来自表现层目标每 625ms 更新一次，不需要改 CheckoutService。

事件生成器已经存在，但缺少游戏内可发现入口。

商店装修应先建立“布局数据与合法放置闭环”，再接导航和区域增益，不能一次性把所有系统混在一起。

TASK-009J：顾客连续移动与步态同步
优先级：P0

移动修正
保留领域 625ms tick，不改顾客决策、碰撞和订单。

新增表现层 route buffer：

领域输出当前路径/下一路径点
        ↓
CustomerPresentationRouteBuffer
        ↓
CustomerWorldView 按真实 dt 匀速消费路径
实现规则：

预取当前完整 route 或至少下一个 waypoint。

顾客沿路径点连续移动，不等待下一次领域 tick。

每帧按真实 dt 消费移动距离。

顾客抵达当前 waypoint 时立即切换下一个 waypoint。

只有出生、传送、场景切换或大幅纠偏才允许 snap。

暂停时冻结。

逻辑位置与表现位置偏差超过阈值时，用短时 catch-up，不直接硬跳。

建议接口：

type CustomerPresentationRoute = {
  points: readonly Vec2[];
  revision: number;
};
如果当前领域没有暴露完整路径，可以由现有路径结果生成只读 presentation snapshot，不新增顾客决策逻辑。

步态改为位移驱动
不要继续使用纯时间帧率：

phase += distanceMoved / walkCycleDistance;
frame = Math.floor(phase * 4) % 4;
建议初始 tuning：

player walkCycleDistance:   64px
customer walkCycleDistance: 56px
效果约为：

玩家 192px/s：约 12fps 的四帧循环。

顾客 102.4px/s：约 7.3fps 的四帧循环。

停止时立即回 idle。

实际没有移动时不推进 walk phase。

转向保留 phase，不闪回第一帧。

当前粗像素半透明边不是主要原因。先不重新生成角色，只有确认存在边缘闪烁或黑边时再做 alpha 清理。

验收：

顾客拐角处不得出现连续 3 帧以上静止。

直线和拐角均保持连续移动。

玩家和顾客停止后不继续迈步。

同一路段不出现明显脚底滑行。

领域 tick、碰撞、订单和存档测试保持不变。

H5 录制至少包含直行、拐角、停步、转向四段。

TASK-009K：顾客意图查看
优先级：P0

点击顾客身体或头顶图标，都打开同一张意图卡。

交互
命中热区至少 44×44。

点击顾客：选中并显示意图。

点击头顶图标：同样显示意图。

再次点击同一顾客：关闭。

点击另一顾客：切换卡片。

点击空白、Esc：关闭。

不暂停模拟。

不触发收银、货架或场景交互。

顾客点击优先级高于底层世界交互。

第一次可显示一次轻提示：“点击顾客查看当前意图”。

意图文案
状态	标题	说明
walking_to_browse	正在去逛逛	下一步：看看附近货架
browsing	正在浏览商品	下一步：挑选想买的东西
walking_to_shelf	正在去选购	下一步：到货架前挑选
selecting	正在挑选商品	下一步：确认购买并去结账
waiting_for_queue	正在等候收银	下一步：等待轮到自己结账
walking_to_queue	正在去排队	下一步：前往收银队伍
queued	排队等待收银	下一步：完成付款后离店
leaving	购物完成	下一步：走出商店
有订单时追加：

想买：饮料 ×2
预计金额：¥4.20
没有订单时不显示空行。

卡片规格
世界锚点：顾客头顶右上方。

宽度：196px。

高度：72–96px，按内容自适应。

标题字号：18px。

说明字号：14px。

使用 INK_PANEL + GOLD_STROKE。

图标保留 24×24。

超出屏幕边缘时自动翻转或 clamp 到安全区域。

compact 下缩到约 180×76。

建议文件：

CustomerIntentCard.ts
CustomerIntentView.ts
CustomerHitTarget.ts
TASK-009L：连续收银进度
优先级：P0

你的方向正确：保持 CheckoutService.progressBps 权威，但表现层使用真实帧时间计算连续进度。

不建议修改 CheckoutService 或存档结构。

计算
effectiveMinute =
  currentMinute + fractionalMilliseconds / realMillisecondsPerGameMinute;

continuousProgress =
  clamp(
    (effectiveMinute - startedAtMinute) /
    (completesAtMinute - startedAtMinute),
    0,
    1,
  );
规则：

暂停时 fractional time 不推进。

totalMinutes <= 0 时直接完成。

完成帧强制 1.0。

跨日按统一游戏分钟计算。

读档进入已有收银时，初始化到当前进度，不重播完成特效。

若表现进度与 progressBps 差异异常大，以领域值纠偏，但不允许每 tick 重新阶梯跳变。

如果 GameBootstrap 的 fractional clock 不方便直接注入，增加只读：

PresentationClock.getFractionalGameMinute()
而不是给 CheckoutService 增加表现字段。

验收曲线
逻辑进度每帧连续增长。

不再出现约 0.3 秒完全静止的平台。

逻辑 displayedProgress 的相邻帧不得长时间为零。

视觉像素条允许因 112px 宽度出现 2–4 帧才增加 1px，这是量化现象，不算阶梯。

80% 以上切换金色。

完成后保持满条约 180ms，再收起。

玩家收银和员工收银共用同一组件。

取消、暂停、完成、读档和跨场景测试保持通过。

建议文件：

CheckoutProgressView.ts
PresentationClock.ts
TASK-009M：找回事件生成器
优先级：P0

当前最小可发现方案：

在开发模式开始菜单增加“事件工坊”按钮。

HUD 的“调试”菜单中也增加入口。

点击后打开：

http://127.0.0.1:7459/
如果浏览器拦截新窗口，显示可复制 URL。

README 顶部增加启动命令和入口说明。

增加一键启动脚本，例如：

npm run event-studio
微信小游戏或非 H5 构建中隐藏入口，不尝试打开 localhost。

本任务只解决“找不到”。不要把事件效果升级和装修系统混在一起。

TASK-010D：事件工坊契约同步
优先级：P1

后续将 Studio 与运行时改为共享效果白名单：

shared/event-contract/
优先补：

weather_override

当前 TASK-010C 已存在的天气、季节和经营效果

schema 版本号

导入时拒绝未知效果

Studio 导出与运行时读取的同一份契约

装修增益暂不直接放进事件 Studio。装饰是布局内容，不应被事件编辑器随意改写。

商店自定义总体拆分
建议采用 QQ 餐厅式的交互模式：

进入装修
→ 从模块库选择货架/装饰
→ 拖动、吸附、旋转
→ 实时校验
→ 确认提交或取消回滚
→ 重建导航与区域增益
但首版只允许移动货架和装饰。

固定不动：

入口

收银台

库存区

墙体和地图边界

这样可以先确保系统稳定，后续再考虑扩建和搬动核心设施。

TASK-011A：StoreLayout Core
优先级：P0，装修系统基础

数据模型
使用 16px 网格，避免浮点存档：

type StoreModuleInstance = {
  id: string;
  catalogId: string;
  kind: "shelf" | "decoration";
  gridX: number;
  gridY: number;
  rotation: 0 | 90 | 180 | 270;
  level: number;
};
目录定义负责：

footprint

sprite

可否旋转

商品类别

交互点

装饰标签

区域增益定义

草稿与正式布局分离：

StoreLayoutDraft      // 装修中，不存档
StoreLayoutCommitted  // 确认后进入存档
存档 v4
旧 v3 存档迁移：

从当前烘焙场景生成默认货架布局。

保留原经营数据、库存、订单和顾客状态。

没有布局数据时使用默认布局。

迁移函数必须幂等。

布局非法时回退到默认布局并记录诊断。

不随机生成任何模块。

当前 baked shelf 位置应整理成一份 default-store-layout.json，作为旧档迁移和新档初始布局的唯一来源。

验收：

v3 → v4 可重复迁移。

默认新局布局与当前场景一致。

布局字段不污染经营状态。

现有 94 文件/588 测试继续通过。

TASK-011B：装修模式 MVP
优先级：P0

首版功能：

进入/退出装修。

模块库。

点击选择。

鼠标和触屏拖动。

16px 网格吸附。

旋转。

删除。

撤销当前操作。

确认提交。

取消回滚。

网格显示。

占地预览。

增益范围预览。

装修期间：

暂停顾客、员工、收银和时间推进。

活跃收银时禁止进入装修并提示原因。

只有确认后才更新正式布局。

取消时完全恢复进入装修前状态。

不保存草稿。

TASK-011C：布局导航与合法性
优先级：P0

确认布局前必须验证：

入口可到达所有可售货架。

所有货架交互点可到达。

货架可到达收银队列。

队列可到达收银台。

收银台可到达出口。

玩家能到达库存区和收银台。

模块不与墙、门、库存区、收银台重叠。

通道至少保留角色所需宽度。

货架交互点不能被其他模块堵住。

非法状态使用红色占地格和明确原因：

无法放置：挡住入口
无法放置：货架交互点不可到达
无法放置：收银队列被堵住
导航重建必须确定性：

固定模块 ID 排序。

固定方向优先级。

不引入新的随机源。

同一布局每次生成相同路径。

TASK-011D：装饰区域增益
优先级：P1

不要硬编码“酒”这个单品名，使用商品标签：

targetTags: ["beverage", "alcohol"]
装饰效果建议统一为：

type DecorationEffect = {
  kind:
    | "local_price_multiplier"
    | "local_purchase_weight"
    | "local_patience_bonus";
  targetTags: string[];
  radiusCells: number;
  valueBps: number;
  capBps: number;
};
首批示例：

漂亮装饰
→ 半径 4 格
→ 饮料/酒水售价 +5%
→ 顾客购买权重 +10%
叠加规则：

同一 catalogId 的重复装饰只取最高值。

不同装饰类型可以叠加。

每种效果有全局上限。

价格增益建议先限制在 TUNING 配置的 +15% 以内。

区域增益只作用于范围内货架/商品。

事件、天气、季节、装饰使用统一 modifier 管线，禁止各系统重复乘算。

UI 必须显示增益来源，例如：

饮料售价 +5%
来源：暖灯 ×1
范围：4 格
建议顺序：

基础价格
→ 天气/季节/事件全局修正
→ 装饰区域修正
→ 最终上限裁剪
客户购买权重也走相同的来源记录，便于调试和验收。

TASK-011E：美术和内容
优先级：P1

必须补的资源：

资源	建议规格
干净商店底图	960×704 coarse，不含可移动货架和装饰
固定设施层	收银台、入口、库存区、墙体
货架模块	至少 3 种，16px 网格对齐
装饰模块	绿植、暖灯、花架、招牌、地毯、饮料陈列
模块图标	24×24 或 32×32
选中高亮	程序化金色描边
占地遮罩	程序化，不必逐件绘制
增益范围圈	程序化半透明圆形/网格
第一版不需要大量装饰。建议先做：

3 种货架
6 种装饰
2 种增益类型
所有新资源默认走 coarse 风格，原 detailed 资源保留回退。

正式执行顺序
1. TASK-009J 顾客连续移动与步态同步       P0
2. TASK-009K 顾客意图点击查看              P0
3. TASK-009L 连续收银进度                  P0
4. TASK-009M 事件工坊可发现入口            P0
5. TASK-011A StoreLayout Core + 存档 v4    P0
6. TASK-011B 装修模式 MVP                  P0
7. TASK-011C 布局导航与合法性              P0
8. TASK-010D 事件工坊契约同步              P1
9. TASK-011D 装饰区域增益                  P1
10. TASK-011E 模块化美术内容               P1
当前最先做的是 009J → 009K → 009L → 009M。这四项完成后，进入 011A，先把布局数据、迁移和合法性基础打稳，再开始做自由摆放界面。


