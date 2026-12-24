# TASK-009E 八方向角色动画系统（P0，Codex 架构师 2026-12-23 修订）

- **任务 ID**：TASK-009E（用户反馈“人物移动动画完全没有，去找架构师”；架构师正式新增 P0 修订，优先于天气等功能）
- **状态**：**IMPLEMENTED_PENDING_REVIEW — 代码/素材/自动化完成；H5 连续帧/GIF 实测受桌面锁屏影响进行中**（见 §6；不中途交用户验收）
- **权威规范**：Codex 架构师回复（2026-12-23 23:22，会话 `https://leopard-x.memofun.net/c/6b233650-3f30-83e8-b872-e69bb0128055`）；素材来源为架构师生成候选图（用户授权“美术素材可以找架构师要，架构师可以生图”）
- **相关**：[TASK-009F](TASK-009F.md)（后续） → TASK-010A/B/C；[资产目录](../art/ASSET-CATALOG.md)、[ARCHITECTURE](../ARCHITECTURE.md)、[ART-STYLE-GUIDE](../art/ART-STYLE-GUIDE.md)、证据 [docs/evidence/TASK-009E/README.md](../evidence/TASK-009E/README.md)

## 1. 架构师规格（冻结）

- 单帧 **48×72**，sheet **384×360**，8 方向 × 5 行；每角色 40 帧；透明 PNG、Nearest。
- 方向列顺序严格：`down, down_left, left, up_left, up, up_right, right, down_right`。
- 行：`row0` Idle 自然站立；`row1` 左脚向前接触；`row2` 身体经过支撑脚过渡；`row3` 右脚向前接触；`row4` 反向过渡。
- 默认 **8 FPS**，4 帧循环周期 **0.5 现实秒**；沿用脚底中心锚点（本实现整组归一：透明底、脚底基线 y=69、水平锚点 x=24）。
- 不得用上下浮动/旋转/交替站姿假装走路；不得复制同一帧凑四帧。

## 2. 素材生产（架构师生图 → 可重复处理管线）

- 候选原图保存在 `art-source/pixel-v2/architect-candidates/`（未修改）：
  - `candidate-01.png`（player）、`candidate-02.png`（employee）、`candidate-03.png`（customer_student）：1295×1214 RGBA，8 列×5 行独立角色；
  - `combined-01.png`（优先，无文字）：2172×724，三组顾客（resident/office_worker/frugal_resident）合并宽幅图，每组 **7 列×5 行**（生成器实际漏掉 1 列）；`combined-02.png` 为带标题/说明的备用参考，不用于切帧。
  - 候选图带大量软 alpha 红色/杂色背景晕；alpha≤128 阈值后主体为单连通域，噪点全部剔除。
- 处理脚本 `art-source/pixel-v2/build_animated_sheets.py`（Pillow+numpy，离线可复现）：
  1. alpha>128 阈值 + 每格保留最大连通域；列/行由实际透明间隔自动检测；
  2. 身体上部（头顶 35%）质心作水平锚点，脚底最下不透明行归一到 y=69；每角色统一等比最近邻缩放到高 66px；
  3. 输出 48×72 格，二值 alpha（0/255），四边至少 1px 透明裕量（实际不贴边）；清掉 alpha=0 的 RGB；
  4. **残余方向修复（公开记录）**：combined 候选每组仅 7 列（缺 `up_right` 背向偏右）。为满足 8 方向契约，目标列 `up_right`（索引 5）由既有 `up_left` 背向列水平镜像得到，四帧步态均保留且互不相同；背向时包/箱被身体遮挡，镜像不会产生“随身物品换手/消失”。三套合并角色均使用此重建。**未用复制帧凑数**；归档脚本/manifest 记录了 `candidateColumns=7 / upRightRepair=mirror(up_left back-view)`。
  5. 同时输出 3× 预览 `art-source/pixel-v2/preview/{role}_animated_x3.png` 与 `manifest.json`（候选/产物 SHA-256、规格、修复说明、构建报告）。
- 六张正式 sheet 已写入 `assets/resources/art/characters/<role>/sheet.png`（384×360）；旧 2 行 v1 素材可由 `art-source/pixel-v1/generate_art.py` 复现，但已加保护：检测到线上 384×360 动画 sheet 时默认拒绝覆盖（仅显式 `TOWN_SHOP_V1_LEGACY_CHARACTERS=1` 才重建旧版）。
- 角色辨识：player 棕发米色围裙；employee 青绿帽/围裙；student 蓝帽红领巾橙书包；resident 橙针织/发髻/挎包；office_worker 深色卷发眼镜、蓝紫西装、公文包；frugal_resident 灰发棕帽、灰绿毛衣、购物袋。各角色 8 方向/5 行均由候选生成并按同一管线处理。

## 3. 运行时（纯表现层，不碰玩法状态/随机/存档）

新增 `assets/scripts/presentation/animation/`：

| 文件 | 职责 |
|---|---|
| `WalkCycle.ts` | 纯时间线规范：48×72 网格/5 行常量、`resolveWalkCycle`、`resolveWalkPose`；5 行→walkRows `[1,2,3,4]`、8 FPS、0.5s；旧 2 行兼容但不伪造四帧；1 行仅 idle |
| `CharacterSpriteRegistry.ts` | 六角色描述（8×5、384×360）；FNV-1a 稳定哈希按顾客 id 生成 `phaseOffsetSeconds ∈ [0,0.5)`（非游戏随机，重载一致）；`resolveCharacterWalkCycle` |
| `CharacterAnimationController.ts` | 位移/时间驱动控制器：`update(column,moved,dt,displacementPx)`；`moved=false` 或撞墙立即 idle row0 并清相位；实际位移 >120px 视为传送/重载→idle；dt≤0/NaN 冻结/复位；单帧 dt 钳制 0.1s；改变方向保留相位仅换列；不读按键、不读时钟、不消费随机、不写存档 |
| `CustomerVisualGlide.ts` | 顾客逻辑每分钟跳 64px；表现层以 6/s 指数缓动追随最新逻辑点到可见位置，返回可见位移；>140px 传送直接吸附；不修改模拟位置/时间/状态；纯数学单测覆盖 |

接入：
- `PixelArtLibrary`：`getCharacterSheetLayout` 读取实际导入图集尺寸推导行列；`getCharacterCell` row 改为 number 并按实际行数钳制/缓存；保留 Nearest/切帧缓存/加载重试。
- `WorldView`（玩家）：`updatePlayer(position,facing,deltaSeconds)` 以本帧实际位移 `hypot(dx,dy)` 驱动控制器；玩家 controller 无相位偏移；列由 `facingColumn` 映射；停步/撞墙/暂停/传送→正确朝向 row0；每帧切换 `SpriteFrame` 仅当 `col:row` 变化。
- `CustomerWorldView`：`sync(deltaSeconds)` 读取逻辑位置/状态；`CustomerVisualGlide` 生成可见位置；可见位移 >0.02 才推进步态；方向由本帧逻辑位移（对角/转向精确）给出；各顾客独立稳定相位；离店/到达非行走状态无可见位移即 idle；暂停时 GameBootstrap 不调用 sync → 节点/步态冻结；新顾客/大传送吸附并 idle；销毁清理全部 map。
- `EmployeeWorldView`：复用 `CharacterAnimationController`（idle row0）；无逻辑位移，因此不伪造行走/步态；`sync(display,deltaSeconds)` 接收真实帧时间但只保持 idle；外观为新版员工精灵。
- `GameBootstrap.update`：非暂停帧才调用 `customerWorldView.sync(deltaTime)` 与 `employeeWorldView.sync(state, deltaTime)`；暂停分支不推进；玩家 `updateMovement(deltaTime)` 已传 dt。恢复不补算后台时间（暂停期间不累积）。
- 存档/领域/随机/经济/订单/碰撞代码未因动画改动；`configFingerprint` 不变。

## 4. 自动测试

新增：
- `tests/unit/animation/WalkCycle.test.ts`（4）：5 行映射/8FPS/0.5s、旧 2 行兼容、六角色描述、顾客相位稳定/不同/确定性。
- `tests/unit/animation/CharacterAnimationController.test.ts`（4）：row 循环/停步 idle/撞墙不累积、转向保留相位只换列（列归一 0..7）、暂停 dt0/异常 dt/传送/后台大 dt 不补算、独立相位确定性。
- `tests/unit/animation/CustomerVisualGlide.test.ts`（4）：64px/分钟平滑追随（单帧<20px 且连续）、暂停冻结/大 dt 钳制、>140px 吸附、静止零位移。
- `tests/integration/art/CharacterAnimationSheets.test.ts`（3）：六角色存在且 384×360 RGBA；40 格非空、二值 alpha、透明底、不贴边、脚底基线全为 y=69、四角透明；每方向 5 帧互不相同且差异像素阈值（walk 间、walk 与 idle 间 ≥25 像素），防复制凑帧。
- 旧全套（存档、事件、顾客、收银、UI 等）全部保留。

## 5. 验收矩阵（AN01–AN14）当前状态

| 编号 | 要求 | 状态/证据 |
|---|---|---|
| AN01 | 玩家八方向行走明显迈步 | 素材 8×5 完成；H5 实测右/下/斜向行循环（见 §6）；待连续帧 GIF |
| AN02 | 左右脚交替、摆臂 | 5 行素材 row1/row3 左右脚接触、row2/4 过渡；预览/单测差异；H5 帧轮询见 row1→2→3→4 |
| AN03 | 停止恢复正确方向站姿 | 单测 + H5 实测 D/S 停步 col6/col0 row0 |
| AN04 | 转向不闪回、不重播错误帧 | 单测相位保留；H5 D→S+D 实测列 6→7 继续走 |
| AN05 | 撞墙停止不原地滑步 | 控制器 moved=false 清相位；H5 实测持续按 W 到阻挡后 col4 row0 稳定（待补充精确撞墙时刻记录） |
| AN06 | 斜向移动无异常抖动 | 相位按时间连续、列切换无重置；对角 H5 待录帧 |
| AN07 | 顾客进店/选购/排队移动有动画 | 控制器+glide 接入；**待 H5 连续帧验证**（本地首轮实测发现顾客逻辑跳变导致旧驱动静止，已改 glide；预览重启被锁屏阻断） |
| AN08 | 不同顾客步态独立 | Registry 稳定 id 哈希相位；单测验证；H5 待录帧 |
| AN09 | 员工复用统一控制器 | EmployeeWorldView 复用控制器，无位移保持 idle |
| AN10 | 脚底位置稳定 | 资产契约所有帧 bottom=69；锚点 x=24；H5 截图；无逐帧缩放 |
| AN11 | 透明、无邻格串入 | 二值 alpha/无贴边契约测试；六 sheet 通过；候选噪点阈值清理 |
| AN12 | 原 306 项业务测试保持 | 当前全量 62 文件 **325/325**（新增 19；原 306 均保留；加早先/…以最后全量输出为准） |
| AN13 | 不影响碰撞、交易、存档 | 未改领域/存档代码；原业务测试全过；待 H5 复测保存 |
| AN14 | H5 实际连续动画 | **进行中**：已通过实时 Preview 验证玩家真实键盘行走/转向/停步/碰撞帧变化与新游戏像素画面；连续帧/GIF（玩家移动+转向+停止+顾客自主行走）因桌面锁屏待补，见 §6 |

## 6. H5 实测记录（截至 2026-12-24 00:15）

- 环境：Cocos Creator 3.8.8 Browser Preview `http://127.0.0.1:7456` + 独立 headless Chrome（profile `dsh-cdp-preview-final`，1280×720 canvas），CDP 真实键盘事件 + 轮询实际 `SpriteFrame.rect`。
- **已完成（锁屏前，最终动画代码+六套新素材已加载的健康 Preview）**：
  - 重启预览成功、开始菜单显示“继续游戏/开始新游戏”；真实点击开始新游戏并确认；新游戏像素画面正确显示新版 player idle 与 employee idle（新 5 行图集，row0）。
  - 真实 `KeyD` 按住 1.4s：实际 `Sprite.rect` 采样序列 `0:0 → 6:1 → 6:2 → 6:3 → 6:4 → 6:1 → … → 6:0`，位置 x 480→626；停止后 idle col6 row0。
  - `KeyS` 1.1s：`6:0 → 0:1 → 0:2 → 0:3 → 0:4 → 0:1 → 0:0`，y 150→34；停步 idle col0 row0。
  - 移动中由 D 加 S（斜向/转向）：列 6→7，步态继续 `7:1→7:2→7:3→7:4→7:1`，停步 `7:0`。
  - 持续按 W 到阻挡：最终 `col4 row0` 稳定、无原地步态。
  - 帧时间约定：8 FPS；真实采样约 45ms 一次，完整覆盖 row1..4。
- **发现并修复的顾客问题**：首轮 H5 轮询显示顾客在 `leaving`/`walking_*` 时节点位移是每游戏分钟离散跳 64px，逐帧位置差常在中间帧=0，控制器因此被判 idle，顾客行走无动画。已将 `CustomerVisualGlide` 接入 `CustomerWorldView`（可见位置连续缓动，步态由可见位移驱动，转向由真实逻辑步长方向决定，传送吸附复位）；纯逻辑单测通过。**该修正需重新加载 Preview 做连续帧确认。**
- **锁屏阻断**：2026-12-24 00:00 左右 macOS 桌面 session 被系统锁定（CUA `sessionLocked:true`）。随后 Creator Preview 进程进入 `SplashScreen.initWaterMark getBinding` 黑屏 / 编辑器 scene `pipelineSceneData` 初始化失败状态；期间一次失败导入把既有 `.meta` 降级为 `importer:"*"`，已全部从 Git 恢复健康 meta、新动画文件重写健康 meta，失败导入产生的 ignored `library` 孤立资源已清理（缓存可再生）。按 CUA 规则停止一切桌面 UI 操作；不绕过锁屏。
- **未完成**：真实 H5 连续帧 GIF（2–5s，玩家移动/转向/停止 + 顾客自主行走）、AN07/08 顾客实测、AN14 最终录帧、最终整体 H5 回归。**待桌面解锁后重启 Creator 或验证静态 H5 构建后补齐；在此之前不把 009E 标 DONE。**

## 7. 未做/风险

- 六套对角方向由生成素材提供；合并三套的 `up_right` 为镜像重建（见 §2），需 Codex/验收确认可接受；如不接受，可要求架构师补发完整 8 列组。
- 步行物理速度/步幅匹配：玩家约 200px/s、8 FPS 0.5s 周期 ≈ 100px/周期；未按速度自适应帧率（spec 默认 8 FPS）。顾客步幅 64px/分钟，可见动画速度由缓动决定；属表现近似。
- 未加入脚步声/骨骼/物理脚滑检测；素材为 5 行统一规格。
- 角色遮挡与地标排序、像素 UI 收尾属于 TASK-009F（后续），不在本节重复。


## 8. 解锁后的 H5 连续复验（2026-12-24 19:30）

- 桌面解锁后重启 Creator 3.8.8 Preview，确认当前代码/素材全部加载；通过 headless Chrome CDP 9223 录 303 帧 / 5.088s 连续 screencast（真实键盘 D → D+S → 停 → A → 停 → W）+ 130ms 运行态轮询。
- **结果**：玩家帧行 `{0,1,2,3,4}` 全出现（列 6/7/0/2/4 对应右/右下/下/左/上）；停步/撞墙列正确 row0；2 名顾客同时可见时均出现 walk 行 `{1..4}`，13 个同时采样点 13 次行号不同（独立相位）。
- GIF/关键帧/tape/samples/日志：`docs/evidence/TASK-009E/h5-continuous/`（见证据 README §6）。顾客自主行走与连续帧 GIF 的 H5 待补项已补齐；此前 00:24 的待补说明保留为历史。
- 仍未测：微信真机、长时性能、`up_right` 镜像列的架构师专门确认（已在 manifest/文档透明记录）。
