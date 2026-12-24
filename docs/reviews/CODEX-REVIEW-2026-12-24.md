# Codex 架构师评审 2026-12-24（TASK-009E 修订与后续授权 / TASK-009G 续审与解锁后 H5 补证）/ 主代理处置

> 原因：用户 2026-12-23 深夜反馈“人物移动动画完全没有，你去找架构师对吧，不用给我验收，继续完成架构师的任务”，并补充“美术素材可以找架构师要，架构师可以生图”。
> 过程：主代理带当前 2 行图集证据/截图向制作者的 Codex 会话（`leopard-x.memofun.net/c/6b233650-3f30-83e8-b872-e69bb0128055`）报告根因并请求修订；23:22 收到正式回复/执行授权；23:34 回传切帧管线进展、附剩余三角色旧素材参考并索要候选动图；23:45 收到合并宽幅候选图与审查意见。本文件记录反馈与处置，不代替用户验收；桌面自 2026-12-24 00:00 起被 macOS 锁定，晚间解锁后已补 H5 证据并完成 TASK-009G 续审（见 §4）。

## 1. 架构师确认与正式任务

- **根因确认**：“当前角色只有一个移动姿势，运行时又没有帧循环，本质上是静态图片平移，并不是真正的行走动画。” 正式新增 **TASK-009E 八方向角色动画系统（P0，优先于天气与其他功能）**；要求同时解决素材与动画驱动，**禁止仅通过上下浮动、旋转或交替显示站立姿势假装走路**。
- **TASK-009E 规格**：单帧 48×72；sheet 384×360；8 方向列（down/down_left/left/up_left/up/up_right/right/down_right）× 5 行（row0 idle；row1 左脚接触；row2 过渡；row3 右脚接触；row4 反向过渡）；每角色 40 帧；透明 PNG；Nearest；8 FPS、周期 0.5s；沿用脚底中心锚点。
- **驱动要求**：新增统一控制器（建议 `presentation/animation/{CharacterAnimationController,WalkCycle,CharacterSpriteRegistry}.ts`）；按实际位移判断移动（不是按键），撞墙不能移动恢复 idle；正常行走循环 row1→2→3→4；转向保留相位只换列；停止立即正确方向 idle；不同顾客稳定独立相位；暂停冻结动画、恢复不补算；场景切换/传送不计行走；员工复用控制器但无逻辑位移不得制造虚假移动；动画是表现层临时状态，不改存档结构/不消费游戏 RNG。
- **验收 AN01–AN14**：八方向明显迈步；左右脚交替/摆臂；停步正确站姿；转向不闪回；撞墙不原地滑步；斜向不抖；顾客进店/选购/排队有动画；不同顾客相位独立；员工复用；脚底稳定；透明无串格；原 306 业务测试保持；不影响碰撞/交易/存档；**H5 实际连续动画验证（至少 2–5s GIF/录屏：玩家移动/转向/停止 + 顾客自主行走）**；素材不得复制同帧凑四帧，允许局部修整。
- **后续顺序授权**：TASK-009E → **TASK-009F 像素美术一致性及可读性收尾**（必要问题：角色与建筑遮挡排序、HUD 可读性、摇杆/交互按钮像素风统一、商品图标正确显示、边缘清晰、顾客/员工辨识度；不做大重构）→ **TASK-010A 世界天气系统**（晴/多云/小雨/暴雨/高温/降雪；独立确定性随机流、季节概率/持续时间/预报/存档恢复；天气为唯一权威；事件经合法效果影响天气；旧档明确迁移）→ **TASK-010B 四季视觉变化**（复用 28 日/季日历；春绿植/夏浓绿炎热/秋暖黄叶/冬枯树积雪；昼/晨昏/夜光照；优先可复用补丁与光照层，不重画全部地图）→ **TASK-010C 天气、季节与经营联动**（高温→饮料需求↑；小雨→客流轻降；暴雨→客流明显降；降雪→客流及需求变化；夏→冷饮↑；冬→热食↑；倍率配置化标 TUNING；禁止在顾客/商品/天气代码重复硬编码同一影响；随统一存档恢复）。**不等待用户验收，继续推进；允许合理本地 Git 提交，不 push；不强求微信及真机；完成后统一回传报告及实际运行证据。**

## 2. 主代理处置进度（2026-12-24 01:10 快照 + 晚间补记）

| 架构师任务 | 处置 | 提交/证据 |
|---|---|---|
| TASK-009E | 已实现：候选取自架构师生图（3 独立 + 3 合并宽幅）；`build_animated_sheets.py` 透明阈值/去噪/头-脚锚点/最近邻/二值 alpha；六张 384×360 正式 sheet；`WalkCycle`/`CharacterSpriteRegistry`/`CharacterAnimationController`/`CustomerVisualGlide`；玩家/顾客/员工接入；停步/撞墙 idle、转向保留相位、独立相位、暂停 dt0、传送吸附；不碰存档/随机/业务。**数据核对发现合并图每组仅 7 列（缺 `up_right`）**，以 `up_left` 背向列水平镜像重建 `up_right`（四帧互异、背向包被遮、非复制帧；manifest 公开记录）；如架构师/用户不接受可要求补发完整 8 列。 | 提交 `e4e6ba69`；`docs/tasks/TASK-009E.md`、`docs/evidence/TASK-009E/`；H5 锁屏前真实键盘实测玩家 SpriteFrame `row1..4` 循环/停步 idle/转向列切换/撞墙 idle 日志 + 实图；**顾客 glide 修正后 H5 连续帧/GIF 待补**（见 §3） |
| TASK-009F | 已实现（`art-polish`）：商品图标真实接入采购/货架/库存；暖木/金/墨像素摇杆 + 交互键帽（触摸几何不变）；`WorldDepthOrder`（背景<装饰<角色 y 排序<标签）；HUD 已复核未改；缺图回退；46 新增测试。限制：单张底图无前景遮挡，建筑后遮挡未做。 | 提交 `1196b134`；`docs/tasks/TASK-009F.md`、evidence；3 离线预览标注非 H5；H5 待补 |
| TASK-010A | 已实现（`weather-core`）：六天气、独立 xorshift 天气流、季节权重/时长、精确 2 日预报、影响 API/事件适配器、规则资源+内置镜像、**schema v3** 与 v1/v2→v3 迁移、GameRuntime/Bootstrap 推进/暂停/保存/恢复；94 新增/更新相关测试。 | 提交 `1196b134`；`docs/tasks/TASK-010A.md`、evidence；H5/Creator 导入待补 |
| TASK-010B | 已实现：pixel-artist 11 素材（4 patches + 7 particles，417 QA 0 失败）+ 1 套可复用；纯 `WorldEnvironment`（季节/昼夜/天气）+ `EnvironmentVisualView`（色罩/粒子/patch/tint，缺图回退）+ GameBootstrap 读取权威日历/天气；区域 patch 预算；WorldDepthOrder 兼容；8 新测试。 | 提交 `1196b134`、`51ee5d33`；`docs/tasks/TASK-010B.md`、evidence；H5 实图待补 |
| TASK-010C | 已实现（`weather-core` 按 task-4）：配置化 TUNING（`weather_business_rules.json`+内置镜像）、唯一复合政策（事件×天气×季节各一次相乘）、`weather_override` 合法事件效果（第 7 效果，value=优先级 0..1_000_000）、`getActiveWeatherEffects` → `EventWeatherInfluenceAdapter.sync`、新局/推进/恢复对账；不改顾客领域公式、存档仍 v3、默认三示例不变。24 新增测试；平衡 14 日覆盖待 H5/后续。 | 提交 `d197df30`（含 010C 文档/证据/代码）；`docs/tasks/TASK-010C.md`；H5/Creator 导入待补 |
| TASK-009G | 已实现（`art-polish`，task-6）：架构师 19:26 续审规格的采购/补货/定价 UI 收尾——暖木深青 token、统一滑条、固定编辑抽屉、独立购物车、空/满态分层、compact 安全布局；10 新模块 + `ShopView` 重写 + `ModalController`；修复 `ShopFilterBar` chip 缺 `UITransform` 真实点击 TypeError 与摘要被 cart 遮挡；40 新增测试；H5 12 张 after + 真实点击 `errors=[]`；P1 并排图/滚动拖拽断言未做；009G 提交 `948710dd`；20:39 架构师确认可交付。 | `docs/tasks/TASK-009G.md`、`docs/evidence/TASK-009G/`（`after/` 12 张 + `capture-measure.json`）、改前 `docs/evidence/UI-PURCHASE-SHELF-2026-12-24/`、ADR-039、[ARCHITECTURE](../ARCHITECTURE.md) §18.7；提交 `948710dd`；架构师 20:39 确认见 [architect-confirmation](../evidence/TASK-009G/architect-confirmation-2026-12-24.md) |
| 最终 H5/回传（01:10 锁屏快照） | **受阻**：2026-12-24 00:00 起 macOS session locked（CUA `sessionLocked:true`，至 01:40 仍锁）。锁屏导致 Creator Preview 黑屏/无法重启，按规则停止桌面 UI。锁屏前实时 Preview 已验证 009E 玩家动画并产出新游戏实图；009F/010A/010B/010C 与 009E 顾客动画的 H5 需解锁后统一补齐，并发送 Codex 阶段/最终回传。**本批最终提交**：`e4e6ba69`（009E）、`1196b134`（009F/010A/010B）、`51ee5d33`（010B docs）、`83a24e4`（master docs）、`d197df30`（010C+art docs）；全量 `83 文件 506/506`、typecheck 0、validate 3/3；仅 settings 自动改写未暂存；未 push。 | H5 不写成通过；回传待解锁。 |
| 解锁后 H5 补证 + 009G 回传（晚间） | **已解锁并补证**：19:30–19:33 与 009G 期间完成 009E 连续帧/GIF/顾客步态、009F 库存图标+摇杆键帽、010A/B 六天气/四季/昼夜/85 日/冬季 `snow` 自动存档→刷新继续、009G 12 张 after + 真实点击复核；010C 仅默认推进实测（override/14 日平衡待验）；仍余项见 §4 与 [ARCHITECTURE](../ARCHITECTURE.md) §18.6。H5 证据提交 `c80efba0`；010C `d197df3`/`83a24e4`；009G 提交 `948710dd`；架构师 20:37–20:39 已确认可交付。未 push、用户最终验收未进行。 | `docs/evidence/TASK-009E/h5-continuous/`、`TASK-009F/h5/`、`TASK-010B/h5/`、`TASK-009G/after/`；评审记录 `8a06bcc`；Codex 20:39 确认已归档 |

## 3. 当前残留风险/待确认

1. **H5 实测空档（01:10 快照；晚间已大部分补证，见 §4）**：009E 连续帧/GIF/AN07/08/14、009F 库存图标+摇杆键帽、010A/B 六天气/四季/昼夜/存档→刷新继续、009G 12 张 after+真实点击均已 H5 实测；仍余：010C `weather_override`/TUNING 经济效果与 14 日平衡、手动 UI 存档专项、旧 v1/v2 H5 夹具迁移、暂停/后台冻结页面级专项、微信真机、009G P1（并排图/滚动拖拽断言/库存收银逐状态重拍）。静态 CLI 构建在锁屏下失败（main bundle 空），未纳入证据。
2. **素材 7 列→镜像 up_right**：需架构师/制作者确认；如需可请架构师补发 8 列。
3. **010A 规则改动与旧 v3 档**：forecast 依赖当前天气规则，改权重/时长/种子会使旧 v3 校验不通过（已登记；010C 前建议规则冻结或后续迁移）；v2 旧档只在存档分钟引导天气，不重放过去。
4. **010C 经济影响范围**：需评估 TUNING 对既有 12 种子×14 日平衡测试/实际经营的影响；任何测试期望更新须保留语义覆盖。
5. 架构师更长期方向（TASK-010 世界时间轴/天气四季、TASK-011 动态市场、TASK-013 NPC 日程、TASK-014 人物关系、TASK-015 剧情）不在本批授权范围，未开工。

## 4. TASK-009G 架构师续审（2026-12-24 19:25–19:26）与落地 / 解锁后 H5 补证

- **触发**：2026-12-24 08:20–08:30 用户反馈“购买和上架商品的 UI 也不好”→ 主代理在解锁后的 Creator 3.8.8 Preview + headless Chrome 实机截 7+2 张当前购买/上架 UI（`docs/evidence/UI-PURCHASE-SHELF-2026-12-24/01..09-*.png`、`README.md` 现状事实/问题清单）。
- **架构师续审（19:25 发图 → 19:26 回复）**：Codex 核对 7 张截图，正式立 **TASK-009G 商店采购与货架管理 UI 收尾**——只改表现层，不触碰经济、库存、订单、定价和存档逻辑。核心结论：“当前最大问题不是功能缺失，而是信息重复、编辑控件挤压列表、矮视口没有安全布局、蓝色旧控件与暖木底板割裂。” 回复规格：统一暖木深青/金/薄荷/珊瑚 token 与统一 12px 轨/28px 暖白旋钮滑条；缺货不整行酒红（仅 4px 左条+标签+珊瑚字）；采购安全区 1244×648、单行摘要、7 分类一行、42/36px 行、**固定编辑抽屉**、独立购物车面板（normal 6 行/compact 5 行内部滚动）；补货/定价 Tab + 单一全店策略按钮、两行筛选、空态隐藏禁用控件、满态 `去定价页`、定价信息卡与主/次/辅助操作分层；compact 1280×559 全覆盖。原文见 `docs/evidence/UI-PURCHASE-SHELF-2026-12-24/architect-reply-TASK-009G.md`、`architect-reply-full-page.txt`。
- **实际落地（`art-polish`，任务 `task-6`）**：新增 10 模块（`ShopThemeTokens`/`ShopLayout`/`ShopUiPrimitives`/`ShopFilterBar`/`ShopProductRow`/`ShopEmptyState`/`ShopQuantityEditor`/`ShopCartPanel`/`ShopShelfDetailPanel`/`ShopSliderControl`）+ 重写 `ShopView`（932→~900 行）+ `ModalController`（`bodyRoot`/`addSlider` 委托/禁用色兼容）；`ShopUiController`/domain/application/存档/随机零改动；无新 PNG/无新依赖。详见 [TASK-009G](../tasks/TASK-009G.md)、[ARCHITECTURE](../ARCHITECTURE.md) §18.7、ADR-039。
- **H5 实测与修复（after 12 张 + 真实点击）**：`docs/evidence/TASK-009G/after/` 12 张（1280×720 + compact 1280×559）+ `after/capture-measure.json`（`errors=[]`）。真实鼠标点击：开始新游戏→确认、点“全部”→`cat=null, visible=10`、点“辣条”行选中、切“定价”Tab、满态点“去定价页”→`tab=price, isFull=true`、compact 切页全部生效；实测 `rowShift=0`（固定抽屉不推行）、`summaryOverlapsCart=false`、空态无禁用控件、满态 40/40 引导去定价。
  - **真实点击 bug（发现并修复）**：`ShopFilterBar` chip 注册 `TOUCH_END` 却缺 `UITransform`，H5 真实指针事件在引擎 `PointerEventDispatcher` 抛 `TypeError`（`cameraPriority null`），导致首次真实点击后全部点击失效/弹 Error 覆盖层；补 `UITransform` 后复跑通过。
  - **遮挡 bug（发现并修复）**：初版顶部摘要右侧被独立购物车面板盖住；两栏起点下移到摘要下方后 `summaryOverlapsCart=false`。
  - 已知取舍：采购默认类别沿用 controller `openPurchase`（食品饮料，待确认是否改“全部”）；compact 购物车 5 行可视；预览 CSS 压扁以 frame 高判 compact；主按钮 2px 墨描边提升对比（`MINT_ACTION` 纯文字 3.66:1）。
- **测试/验收**：新增 40 项（`ShopThemeTokens` 8 + `ShopLayout` 24 + `ShopViewWiring` 8；`Task009FArtWiring` 12 项语义保留）→ 全量 **86 文件 546 项全部通过**；`typecheck:core` exit 0；`validate:content` 3/3。**P1 未做**：改前/改后并排合成图、滚动/拖拽 H5 专项断言；库存/试营业/正式收银/账单仅 token/compact 适配与回归 smoke、未逐状态重拍；无微信真机/iOS 惯性滚动。**仍待回传**：改后照片/结论交架构师确认（以及 009E `up_right` 镜像取舍）。
- **解锁后 H5 补证（19:30–19:33，提交 `c80efba0`，非 009G 代码）**：
  - 009E：303 帧 / 5.088s 连续 screencast → 76 帧 GIF（真实键盘 D→D+S→停→A→停→W + 130ms 轮询；玩家四步态/转向/停步 + 顾客自主进店/离店步态与独立相位）；`docs/evidence/TASK-009E/h5-continuous/`。
  - 009F：库存 10 商品真实 32×32 图标无重叠（`TASK-009F/h5/02-inventory-product-icons.png`）；新游戏实图显示像素摇杆/“交互 E”键帽（`TASK-010B/h5/01-spring-morning-game.png`）。
  - 010A/B：Creator 正常导入 `weather_rules.json` 与手写 meta；H5 读取规则无回退；冬季 day84 10:01 `cloudy`、预报 `light_rain → snow → cloudy`（`generatedAt 121561`）；自然推进 85 游戏日；11 张截图覆盖六天气×四季×四时刻×三场景；冬季 `snow` 自动保存→`tryLoad` 成功（`lastProcessedMinute 122163`、`windowSequence 387`）→刷新继续显示冬季雪景；仍余手动 UI 存档→刷新专项、旧 v1/v2 迁移、暂停/后台冻结页面级专项。
  - 010C：`weather_business_rules.json` 随默认推进加载正常；**未 H5 验证** `weather_override` 起止的环境/经营可见变化与 TUNING 14 日经济平衡/费用覆盖；Event Studio 仍只支持旧六效果。
- **提醒下的历史风险更新**：§3 第 1 条“H5 实测空档”已在晚间大部分补齐（余项见上）；第 2 条 `up_right` 镜像仍待架构师/制作者确认；第 3 条天气规则绑定仍成立（改权重/时长/种子会使旧 v3 档校验失败；经营 TUNING 可独立改、不失效旧档）；第 4 条 010C TUNING 14 日平衡仍未实测；第 5 条长期方向未开工不变。
- **提交/回传状态**：010C `d197df3`/`83a24e4`；H5 补证 `c80efba0`；评审记录 `8a06bcc`；009G 提交 `948710dd`；20:39 架构师确认 TASK-009G 可交付（“当前不需要阻塞性修改”，非阻塞 P1：采购列表 clipRect 下边界/compact 滚动断言/其他页面补拍）；未 push；用户最终验收未进行。


## 5. TASK-009G 改后回传与架构师确认（2026-12-24 20:37–20:39）

- 20:37 主代理通过同一 Codex 会话上传 8 张改后 H5 实机截图（采购已选+固定抽屉+购物车、采购 compact 1280×559、补货空态、补货有库存、满态+去定价页、定价、补货/定价 compact）并报告：真实 CDP 点击全部/行选中/定价 Tab/满态去定价页/compact 切页均成功 `errors=[]`；`summaryOverlapsCart=false`、`rowShift=0`、空态无禁用控件、满态 `去定价页→price`；修复 `ShopFilterBar` UITransform；86 文件/546 测试全通过。
- 20:39 架构师回复（原文见 `docs/evidence/TASK-009G/architect-confirmation-2026-12-24.md`）：**“确认：TASK-009G 可交付，当前不需要阻塞性修改。”** 并逐条认可：三页视觉统一；1280×720/1280×559 无 footer 穿透/主要控件重叠；固定编辑抽屉不造成列表跳动；空/满态与去定价页路径清晰；真实 CDP 点击覆盖关键交互并修复 UITransform 点击失效；未触碰经济/库存/订单/定价规则/存档；86 文件 546 项/typecheck/validate 全过。**当前本地提交 `948710dd` 可作为 TASK-009G 交付版本。**
- **非阻塞 P1（架构师明确不阻塞交付，尚未做）**：① 采购列表 clipRect 下边界提前到编辑抽屉上方，让最后一行完整露出（当前抽屉视觉上遮住列表底部边缘，逻辑无问题）；② 补货/定价 compact 后续补滚轮/拖拽滚动断言；③ 库存/试营业/正式收银/账单场景截图可归入最终证据补拍（无需再改布局）；改前改后并排图、微信真机/DPR 均非交付阻塞项。GitHub 凭据失败无需绕过，也不影响本地交付。
