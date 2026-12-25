> **【最终】2026-12-26 04:43 TASK-015F-3 v2 正式通过最终工程审核；TASK-015F 关闭，开放用户试玩验收**：验收基线 commit `70472c1`；8/8方向、867/867测试、阻塞0；边界2D max3.73px/全渲染max5.61px；最终复核全部通过（锚点纠偏/2D/默认64C32/180°/生产默认纯净录像/NPC/015H+全量回归/旧档兼容）。生产参数冻结：64px/s、C32、步16、16fps；192/C64仅开发回退。见 `architect-reply-015f3-v2-verdict.md`。用户主观体验验收正式开始；不再v3审核；未push。

## 0. TASK-015F-3 v2 最小收尾（2026-12-26 04:40；架构师 04:14 v1 verdict 后）
> **状态：v2 收尾完成，送架构师最终复核**。v1 最终审核（`architect-reply-015f3-v1-verdict.md`）：**八方向工程集成通过，最终交付暂缓**——仅剩新斜向接触锚点复核 + 生产速度落地；不重做整套图集、不再交37s完整审核片。
> 本地前置提交 `e802bce`；v2 收尾见下（本次另本地提交）。

### 0.1 接触锚点纠偏（架构师 04:14 唯一点名项）
- **问题**：v1 的 `073` 把 row5/6 右锚点放在“较高前靴”、row7 右锚点放在 (26,56) 高位腿脚，与 `064` 中 **row7 右支撑=左下方低位靴** 矛盾；alpha=255 只能证明像素可见，不能证明是支撑脚接触位置。v2 按 **实际支撑脚=低位着地靴** 重建。
- **up_right 新表**（`UP_RIGHT_FOOT_CONTACT_FRAMES`）：
  - 左 rows1..5：`(26,61)→(23,63)→(20,66)→(18,68)→(13,69 est)`。前4点均落在**低位着地大靴**脚掌像素（alpha=255）；row5 左脚已离地，`(13,69)` 为蹬离后地面投影 `leftEstimated:true`（非靴像素，紧邻后脚离地位置；**仅此1个非idle左估计点**，原 (9,68) 已废弃）。
  - 右 rows5..8+下一周期row1：`(23,61)→(19,63)→(17,67)→(15,69 est)→(10,69 est)`。row5/6/7 均在**低位着地靴**脚掌像素（alpha=255）；**row7 即 064 的左下方低位支撑靴 (17,67)**；row8 为 pair0 左接触姿态中的后抬右脚（左腿向前），row8/下一row1 为离地过渡，分别 (15,69)/(10,69) 地面投影 `rightEstimated:true`（2个非idle右估计点）。
  - row1 both：左(26,61) actual + 右(10,69 est)；row5 both：左(13,69 est) + 右(23,61) actual；row0 idle both est；row2-4 仅左、row6-8 仅右。共7个非估计锚点，全部 art 测试核对 alpha=255。
- **up_left 同步**：仍由 `mirrorFootContactTableWithPhaseSwap(UP_RIGHT...)` 自动派生；对应修正：row1 L(24,61) actual / R(34,69) est；**row3 L(30,67) actual（镜像 row7 低位右支撑靴，原高位(21,56)已废弃）**；row5 L(37,69) est / R(21,61) actual；row8 R(29,68) actual。
- **支撑判定依据**：低位平放着地靴 + 连续支撑轨迹 + 064/073/072 逐帧复核（不再用高位摆动靴或 bbox y68）；073/064 的 row7 标注矛盾由新表与 `attachments/015f3-v2-updiag-anchor-overlay.jpg` 消除。
- **v2 实测**（`h5/015f3-v2-8dir-final-2d-summary.json`；`attachments/015f3-v2-8dir-2d-drift-chart.jpg`）：

| 方向 | 边界·沿 | 边界·垂直 | 边界·2D | 全渲染·沿 | 全渲染·垂直 | 全渲染·2D | 判定 |
|---|---:|---:|---:|---:|---:|---:|---|
| 右 → | 0.81 | 0.00 | 0.81 | 3.74 | 0.00 | 3.74 | 通过 |
| 右下 ↘ | 2.01 | 0.71 | 2.01 | 5.21 | 0.71 | 5.21 | 通过 |
| 正面 ↓ | 2.30 | 0.50 | 2.30 | 5.21 | 0.50 | 5.22 | 通过 |
| 左下 ↙ | 2.00 | 0.71 | 2.00 | 5.20 | 0.71 | 5.20 | 通过 |
| 左 ← | 1.60 | 0.00 | 1.60 | 3.74 | 0.00 | 3.74 | 通过 |
| 左上 ↖ | 1.15 | 3.59 | 3.73 | 4.35 | 3.54 | 5.61 | 通过 |
| 背面 ↑ | 2.88 | 0.00 | 2.88 | 5.20 | 0.00 | 5.20 | 通过 |
| 右上 ↗ | 2.19 | 3.54 | 3.72 | 5.00 | 3.54 | 5.61 | 通过 |

  - 全位最大：边界 along **2.88** / perp **3.59** / 2D **3.73**；全渲染 along **5.21** / perp **3.54** / 2D **5.61** → 全部达“边界≤4、全渲染≤6”。
  - 8dir v2 takes fps：59.07/60/60/60/60/60/58.44/60；rows1..8；manifest `productionConfig={moveSpeed:64,motionTuningSpeed:64,walkCycleDistancePx:32,balanceMoveSpeed:64}`（**无运行时速度/周期覆盖**）。个别 take 开头 1 个混合列样本由 teleport facing 引起，analyzer 按主列过滤（≤1）。
  - 说明：up_right/up_left 各 3 个非 idle 估计点（均为离地过渡地面投影，不是可见靴像素）；其余锚点均为低位着地靴像素。**没有任何“较高摆动靴”作为接触脚。**

### 0.2 生产默认速度落地（架构师 04:14 正式裁定 A 方案）
- **`balance.json` `moveSpeedUnitsPerSecond` 192→64**；**`PlayerGaitProfile.ts`** 新增：
  - `PLAYER_GAIT_PRODUCTION_PROFILE = { moveSpeedPxPerSecond:64, walkCycleDistancePx:32, stepDistancePx:16, gaitFps:16 }`（`ACTIVE_PLAYER_GAIT_PROFILE` 指向它）；
  - `PLAYER_GAIT_LEGACY_DEV_FALLBACK_PROFILE = { 192, 64, 32, 24 }`（**保留旧参数作为开发回退配置**；不用于用户试玩）；
  - `WorldView` 主角 animator 用 `ACTIVE_PLAYER_GAIT_PROFILE.walkCycleDistancePx`(32)；`CharacterSpriteRegistry` 仅 player 用32，employee 仍64、customer 56；`DEFAULT_PLAYER_MOTION_TUNING.maxSpeedPxPerSecond` 192→64。
- 因配置指纹变更，`tests/fixtures/save/v02-alpha-save.json` `configFingerprint` 更新为 `fnv1a64:467f9dc0cffc2118`；所有账号/旧档迁移测试全过（见 §0.5）。
- **生产默认纯净录像** `015f3-v2-pure-production.mp4`：**14.566s / 873帧 / 59.93fps / 1280×720**（10–15s 要求内）；**productionConfig = {moveSpeed64, motionTuningSpeed64, walkCycleDistancePx32, balanceMoveSpeed64}，脚本不写任何运行时速度/周期覆盖**；直接原始 H5 帧编码；无调试标记/PiP/字幕/说明/进度条；仅隐藏预览 `.toolbar`；正常 HUD/跟随镜头；真实键盘八向绕行/停/反向/再起步。manifest `015f3-v2-pure-production-manifest.json`；单帧 `attachments/015f3-v2-pure-default-frame.jpg`。
- `record-015f3-{8dir,controls,pure}.mjs` 均已改为**验证生产默认而非运行时覆盖**；`record-015f3-npc-eff.mjs` 的 NPC 同屏也改用生产默认64/C32（效率第一项64/C32无覆盖，128/64与192/64为运行时对照）。
- 旧 192/C64 的历史测试/文档保留；若需回退，把 `ACTIVE_PLAYER_GAIT_PROFILE` 指向 legacy profile 并把 balance 改回192（仅开发对照）。

### 0.3 v2 控制/碰撞/正常镜头（全 60fps；`015f3-v2-controls-final-*`）
- 01-eight-turns（5.3s/318帧/60）：col↔facing0、zeroIdle0、backjumps0、rows1..8、cols全8向、phaseAdv8.743。
- 02-reverse180（4.3s/258/60）：col↔facing0、zeroIdle0、backjumps0、cols `{6,2,4,0}`——**v2 未再出现 up_left 瞬态**（v1 的 1 样本瞬态此轮为0；015H 回归保留）。
- 03-start-stop（5.517s/330/59.82）：zeroIdle0、moving backjumps0、停步row0/相位清零、起步row1≈0。
- 04..07 四斜向（60fps）：cols正确；zeroIdle0；vmax64；位移：DR(+54.78,−54.78)、DL(−54.45,−54.98)、UR(+53.27,+53.27)、UL(−54.78,+54.78)。
- 08-wall（3.083s/185/60）：end(900,798)、maxY798、blocked2、法线(0,−1)、无穿墙、zeroIdle0。
- 09-normal-follow（5.4s/323/59.82）：free21/follow343（开场既有 free），zeroIdle0/backjumps0/colFacing0；cols全8向。

### 0.4 v2 NPC + 效率（生产默认64/C32）
- NPC 同屏（`015f3-v2-npc-eff-final-summary.json`；`attachments/015f3-v2-npc-same-screen.jpg`）：生产默认64/C32；4.95s/297帧/60fps；moving636；cols[0,2,4,6]；rows1..8；zeroIdle0；follow1090全段；同 `customer_000001` walking_to_browse→walking_to_shelf；真实等待12600ms。
- 效率：**64/C32（生产默认，无覆盖）** 到x1400 8.16s / 该段均速61.25 / 4.00步秒 / phase19.021 / zeroIdle0；**128/C64（运行时对照）** 4.26s / 117.38 / 3.96步秒；**192/C64（旧默认→仅开发回退对照）** 3.00s / 166.92 / 5.89步秒。生产默认64/C32 已落地；128/192 仅对照，不用于用户默认。

### 0.5 v2 测试 / 回归
- **全量 120文件/867项全过**（较 v1 +2：生产 profile 测试）；`015f3-v2-tests-full.txt`；`typecheck:core` 0；`validate:content` 3/3（`015f3-v2-typecheck.txt` / `015f3-v2-validate-content.txt`）。
- 定向 46/46：`PlayerAnimationClock` 13（含120/144Hz模拟+H01–H12）、`PlayerFootContact` 7、`CharacterAnimationSheets` 12、`EightFrameGait` 8、`WalkCycle` 6；`015f3-v2-015h-and-anim-tests.txt`。
- 全量回归同时验证保存/迁移（configFingerprint 更新后 v1→v6 全过）。

### 0.6 v2 已知限制
1. 120/144Hz 仍为 Node 模拟 + 60fps H5（架构师 04:14 接受本次 H5 阶段；正式发布前真机再验）。
2. up_right/up_left 各 3 个离地过渡估计点（`leftEstimated/rightEstimated` 明示；非靴像素）；其余 7 个非估计锚点为低位着地靴 alpha=255。
3. 未重做/重生成任何美术素材；图集/其余六向/v1 美术均未改。
4. 按架构师指示不重交37s完整审核片；v2 仅提交锚点叠加/漂移表 + 生产默认纯净录像 + 回归证据。

# UI-FOLLOWUP-12 — TASK-015F-3：主角完整八方向行走（v1 送审）

> 状态（2026-12-26 04:05）：**TASK-015F-3 v1 已整理为最终送审材料，等待架构师最终审核；用户验收保持关闭**。015F-2 v2B 已于 02:29 正式通过（基线 commit `8935335`）；本次为 015F-3 完整八方向集成。未 push；生产默认速度仍 **192px/s**（未改，A 方案 64/C32 为校准口径；效率数据交架构师裁定生产速度）；015H 保留；015F-2 四方向冻结。
> **本次没有 TEMP 占位美术**：col3 左上 ↖ = 右上 `up-right-redraw-v2` 水平镜像 + 偏移4行 + 换脚；col5 右上 ↗ = `up-right-redraw-v2`；其余六向为已通过素材冻结。

## 1. 美术：up-right-redraw-v2 与正式左上镜像
- 架构师 03:13 裁定：放弃不可用的 v1 up-diagonal 候选（各只有单脚前伸半周期），保留 v1 头/躯干/围裙/比例，按参考重绘腿与摆臂；先交中间检查，三项通过后再镜像/建表/H5。
- 交付参考：`architect-art/015f3-up-right-contact-pair-reference.png`、`architect-art/015f3-up-right-pose-patch-v3-reference.png`（`architect-reply-015f3-upright-delivery.md`）。
- **up-right-redraw-v1**（03:24 中间送审；`architect-reply-015f3-upright-intermediate.md`）：row1/5 接触与髋膝靴连接通过；row7 支撑脚、row5/6 摆臂、row8 衔接需修。
- **up-right-redraw-v2**（03:31 送审；`architect-reply-015f3-upright-v2-approved.md` **03:38 通过**；`build_015f3_upright_redraw_v2.py`）：
  - 保留 v1 头部（y<31）；row1/2 = patch0 身体；row5/6 = **水平镜像 patch0 身体**（右前接触/承重 + 左臂前/右臂后反相）；row3 = v1 r5（左支撑/右经过）；row7 = **pair1 身体**（真正右腿支撑/左腿经过）；row8 = pair0 左摆、左腿下半上提1px轻微屈膝；row4 = v1 r4；row0 = v1 idle。
  - 裁定：`row3/7 支撑脚姿态区分 通过`、`row1/5 摆臂反相 通过`、`row8 循环衔接修正 通过`、`角色比例与整体风格 通过`、`PNG 尺寸与透明度 通过`；接受当前局部重绘方案，不再要求 v3；**正式授权完整八向集成**。
  - 非阻塞已知：row7 支撑脚身份在斜向透视下略有遮挡（结合连续运动/接触点复核）；row5/6 镜像身体有轻微躯干朝向差异（当前像素尺度可接受）。
- **正式左上 ↖**：对右上 v2 做 `水平镜像 + 8帧循环偏移4行（new row1..8 = mirror(old row5..8,1..4)）+ 解剖学 L/R 交换`（架构师 03:13 与 03:38 批准）。与左/左下同一规则；母素材为真正背面3/4，透视不降级。
- **正式八向图集**：`art-source/pixel-v2/015f3/player-015f3-8dir-384x648-{detailed,coarse}.png`；384×648，8列×9行=72帧；`build_015f3_art.py` 装配（col0/4/6/7 冻结；col1/2 镜像+偏移4；col3/5 最终 3/4）。已安装 `assets/resources/art/characters/player/sheet.png` 与 `assets/resources/art/coarse/characters/player/sheet.png`；coarse staging `qa-report` 164/164。
- 预览/中间证据：`attachments/015f3-8dir-contact-sheet-x4.jpg`、`015f3-upright-redraw-v2-preview-x5.jpg`、`015f3-upright-redraw-v2-loop-x4.gif`、`015f3-upright-v2-support-identity-row3-row7.jpg`、`015f3-upright-v2-arms-row1-row5.jpg`、`015f3-upright-row1-row5-foot-identity.jpg`。

## 2. 2D 接触锚点表（up_right / up_left 正式表；PlayerFootContact.ts）
- 右表 `UP_RIGHT_FOOT_CONTACT_FRAMES`（up-right-redraw-v2 的接触语义：row1 左前靴较高/row5 右前靴较高；低位靴是后脚；**不使用 bbox 底边 y68 当前脚 Y**）：
  - 左 rows1..5：`(20,57)→(18,60)→(15,63)→(12,65)→(9,68)`；前4点均位于可见前靴/支撑靴像素 alpha=255；**row5 左脚为离地过渡，地面投影 (9,68) 标 `leftEstimated:true`**（该像素非靴，仅 1 处 up off 估计）。
  - 右 rows5..8+下一周期 row1：`(33,52)→(29,54)→(26,56)→(25,62)→(21,62)`；全部为可见靴像素 alpha=255（前靴上缘→落低→后拖）。
  - row1 both：左(20,57) + 右(21,62)；row5 both：左 Estimated (9,68) + 右(33,52)；row0 idle both estimated。
- 左上表 `UP_LEFT_FOOT_CONTACT_FRAMES = mirrorFootContactTableWithPhaseSwap(UP_RIGHT_FOOT_CONTACT_FRAMES)`：自动得到 `new row1 = mirror(old row5)`、`new row5 = mirror(old row1)`、L/R 交换与 estimated 随脚交换（例：up_left row1 右 `(38,68)` estimated；row5 左 `(27,62)`、右 `(27,57)`）。美术镜像与表由同一规则生成。
- 锚点合法性：`CharacterAnimationSheets.test.ts` 对八向所有**非估计**锚点逐点核对图集 alpha=255（`up_right/up_left` 各 8 个实际锚点）；art 不改 JSON 表则失败。`PlayerFootContact.test.ts` 新增 up_right/up_left 表值、镜像派生、估计标记与 2D 漂移断言。
- 叠加图：`attachments/015f3-v1-updiag-anchor-overlay.jpg`（row1..8 逐帧锚点、实心/空心、L/R 坐标；读取自最终 H5 trace）。

## 3. 八方向固定镜头 2D 漂移（正式）
- 录法：`record-015f3-8dir.mjs`；8 个独立 take，复位 `(900,720)`+目标朝向，64px/s、C=32px、冻结镜头、真实键盘；H5 59–60fps。
- 分析：`analyze_015f2_2d.py`（已扩 8 向）；结果 `h5/015f3-8dir-final-2d-summary.json`、图表 `attachments/015f3-v1-8dir-2d-drift-chart.jpg`。
- 单位 px；**边界**=姿态切换点首采样（每周期首帧），**全渲染**=整个支撑阶段全部 trace 采样；阈值：边界≤4、全渲染≤6。

| 方向 | 边界·沿 | 边界·垂直 | 边界·2D | 全渲染·沿 | 全渲染·垂直 | 全渲染·2D | 判定 |
|---|---:|---:|---:|---:|---:|---:|---|
| 右 → v3 冻结 | 1.87 | 0.00 | 1.87 | 3.74 | 0.00 | 3.74 | 通过 |
| 右下 ↘ v2B 冻结 | 3.95 | 0.71 | 3.95 | 5.21 | 0.71 | 5.21 | 通过 |
| 正面 ↓ v2 冻结 | 2.30 | 0.50 | 2.30 | 5.20 | 0.50 | 5.22 | 通过 |
| 左下 ↙ 右下镜像 | 3.38 | 0.71 | 3.38 | 5.20 | 0.71 | 5.20 | 通过 |
| 左 ← 右向镜像 | 1.61 | 0.00 | 1.61 | 4.54 | 0.00 | 4.54 | 通过 |
| 左上 ↖ 右上v2镜像 | 1.49 | 3.54 | 3.60 | 3.96 | 3.54 | 5.25 | 通过 |
| 背面 ↑ v2B 冻结 | 2.00 | 0.00 | 2.00 | 5.20 | 0.00 | 5.20 | 通过 |
| 右上 ↗ redraw-v2 | 1.49 | 3.54 | 3.60 | 3.95 | 3.54 | 5.25 | 通过 |

- 全位最大：边界 沿 **3.95** / 垂直 **3.54** / 2D **3.95**；全渲染 沿 **5.21** / 垂直 **3.54** / 2D **5.25** → 全部达“边界≤4、全渲染≤6”。
- 本组 8 takes fps：59.08 / 59.07 / 59.54 / 59.93 / 59.14 / 58.92 / 58.93 / 59.47；帧数 129/128/129/131/130/110/111/112；cols 全为单一目标列（无混向），rows 1..8。
  备注：09-normal-follow 的 `free` 仅首段场景初始 26 样本，其余 354 为 follow；不影响单方向 2D（混向不计入）。

## 4. 控制/相位/碰撞/正常镜头（final）
- `record-015f3-controls.mjs` / `analyze_015f3_controls.py`；`h5/015f3-controls-final-{manifest,controls-summary,2d-summary}.json`；9 takes（全部真实键盘；明细见下）：
  - **01-eight-turns**（右→右上→上→左上→左→左下→下→右下；5.3s/311帧/58.68fps）：moving列↔facing **0 mismatch**；zeroIdle 0；rows1..8；**phaseBackjumps 0**；phaseAdv 8.689；8 向 cols 覆盖 `[6,5,4,3,2,1,0,7]`；每次转换 moving/相位连续。
  - **02-reverse180**（右→左→上→下；4.33s/259/59.82）：col↔facing 0 mismatch；zeroIdle 0；rows1..8；backjumps 0；相位不重置。**说明**：右→左速度过零附近有 **1 个 trace 样本（≈16ms）facing=up_left**（col 同步为3，无 mismatch、无 idle、无相位回跳）；其余全部为目标方向。
  - **03-start-stop**（右、右、下、下；5.5s/330/60）：zeroIdle 0；moving 段 backjumps 0；真停步 = row0/idle、相位按 015H H08 设计清零；再起步从 row1/phase≈0 开始。
  - **04..07 四斜向**（各 2.067s/124帧/60fps）：列全部正确（DR col7/DL col1/UR col5/UL col3）；rows1..8；zeroIdle0；vmax 64；位移 右下(+54.98,−54.45)、左下(−54.02,−54.02)、右上(+54.45,+54.98)、左上(−54.45,+54.98)，归一化/速度一致。
  - **08-wall**（老街北边界持续上推；3.1s/186/60）：maxY 798，end (900,798)，blockedSamples 2，collisionNormal (0,−1) 两次；无穿墙/无滑步；zeroIdle 0；rows1..8。
  - **09-normal-follow**（老街八方向绕行；5.4s/324/60）：cameraModes follow 354 / free 26（开场既有状态）；zeroIdle0；backjumps0；col↔facing0；phaseAdv8.8；rows1..8；cols 全8向。
- 注：上述“A 方案 64/C32”为校准口径；**生产默认 192 未改**。

## 5. NPC 同屏 + 实际地图长距离效率（final）
- `record-015f3-npc-eff.mjs` / `analyze_015f3_npc_eff.py`；`h5/015f3-npc-eff-final-manifest.json` / `015f3-npc-eff-final-summary.json`；截图 `attachments/015f3-v1-npc-same-screen.jpg`。
- **NPC 同屏**（scene_shop，真实备货→等待→键盘店内行走；`npc-same-screen`）：4.95s/296帧/59.8fps；movingSamples 714；cols `[0,2,4,6]`；rows1..8；zeroIdle0；camera follow 全段；同一顾客 `customer_000001`：`walking_to_browse (476,192)` → `walking_to_shelf (536,328)`；真实等待 12600ms；玩家 start (480,229)→end (464,229)；库存100/资金861.00；无调试覆盖层/无 PiP，正常 HUD/镜头。**结果：主角与蓝发顾客在店内同屏连续行走，无冲突/无冻结。**
- **长距离效率**（老街 y=720，从 x≈900 持续右行；64/C32 为 A 校准方案，128/C64、192/C64 为生产候选/当前默认）：

| 配置 | 到 x=1400 用时 | 该段均速 | 移动均速(端点) | phaseAdvance | cycles/s | steps/s | 零idle | 结束x |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 64/C32（A 校准） | 8.14s | 61.41 | 64.02 | 19.007 | 2.001 | 4.00 | 0 | 1508.67 |
| 128/C64 | 4.29s | 116.57 | 127.17 | 10.400 | 1.987 | 3.97 | 0 | 1566.04 |
| 192/C64（当前默认，未改） | 2.97s | 168.14 | 189.15 | 11.990 | 2.961 | 5.92 | 0 | 1667.38 |

  - 解读：64/C32 步频 4步/秒、自然但 500px 需 8.14s；128/C64 同样 ~4步/秒但单步位移翻倍；192/C64 当前默认步频 ~5.92步/秒。**生产速度不改，等待架构师按效率裁定**；若采用 128/C64 需另行校准步幅/接触表（本轮未做）。
- `015f3-v1-pure-gameplay.mp4`：15.266s/914帧/59.87fps/1280×720；**直接由原始 H5 screencast 帧编码；无任何调试标记/PiP/字幕/说明覆盖层/进度条；仅隐藏预览工具栏 `.toolbar`；正常 HUD/正常镜头**。内容：新局→真实出店→老街八方向绕行→停→反向→停→再起步；全部使用最终八向图集。
- `015f3-v1-h5-review.mp4`：37.03s/2222帧/60fps；① 8固定方向×1.45s（2D锚点+特写）→② 八向连续切换→③ 180°反向→④ 起步/停止→⑤ 贴墙→⑥ 正常跟随；读最终 8dir/controls manifest。

## 6. 015H 回归 / 高刷新率 / 测试
- 定向：`h5/015f3-v1-015h-and-anim-tests.txt` → `PlayerAnimationClock.test.ts` 13 项（含 120Hz 渲染/60Hz 模拟、144Hz/60Hz 模拟、不规则帧、反向、停步、撞墙、插值、镜头同源、传送/暂停）、`PlayerFootContact.test.ts` 7 项、`CharacterAnimationSheets.test.ts` 12 项，**32/32 通过**。
- 全量：`h5/015f3-v1-tests-full.txt` → **120 文件 / 865 项全过**；`typecheck:core` 0；`validate:content` 3/3（`015f3-v1-validate-content.txt`、`015f3-v1-typecheck.txt`）。
- 高刷口径：**Node 模拟覆盖 120/144Hz 与不规则帧**（015H H02/H03/H04）；H5 本轮为 60fps 实机（各 take 58.68–60fps）无掉帧、无 idle 闪回；**未在真实 120/144Hz 手机/微信真机验证**。H5 controls 59–60fps；8dir 58.92–59.93fps；pure 59.87fps。

## 7. 已知限制 / 送审时明确项
1. 真实 120/144Hz 设备/微信真机未录；仅 Node 模拟 + 60fps H5。
2. 180° 反向在速度过零处有 1 个 trace 样本（≈16ms）facing=up_left 瞬态（col 同步，无 idle、无相位回跳）；2026-12-26 03:38 架构师已知悉 `row7`/镜像躯干两项非阻塞；如最终审核认为瞬态需修，可再处理。
3. `up_right` row5 左 / `up_left` row1 右为**离地过渡估计**（地面投影，非靴像素，estimated=true）；其余 8 个接触锚点为真实可见靴像素 alpha=255；每张表仅此 1 个非 idle 估计点。
4. 2D 接触锚点为“脚掌沿前靴上缘→落低→后拖”的滚动测量口径；不等同精确物理地面接触点（架构师 015F-2 verdict 已确认工程测量口径）。
5. row7 支撑脚在斜向透视下略有遮挡；row5/6 镜像身体轻微躯干朝向差异——架构师 03:38 中间审核接受，不再 v3 美术迭代。
6. 生产默认 192 未改；A 方案 64/32 校准；效率数据交架构师裁定。
8. 未 push；微信真机未做；本轮仅改主角动画/接触表/证据，不改 015H/发布默认/存档。

## 8. 复现命令（工作目录 `downtown_shop`；Python 用 bundled）
```bash
# 1) 重装最终图集（生成 8dir detailed/coarse → assets/staging）
python3 docs/evidence/UI-FOLLOWUP-12-2026-12-26-015f3/h5/build_015f3_art.py
cp art-source/pixel-v2/015f3/player-015f3-8dir-384x648-detailed.png assets/resources/art/characters/player/sheet.png
PYTHONDONTWRITEBYTECODE=1 python3 art-source/pixel-v2/coarse/build_coarse_art.py
cp art-source/pixel-v2/coarse/characters/player/sheet.png assets/resources/art/coarse/characters/player/sheet.png
# 2) H5（Creator 7456 已起；单 Chrome CDP 9518）
node .../h5/record-015f3-8dir.mjs      # TAG=015f3-8dir-final
TAG=015f3-8dir-final MANIFEST_DIR=.../h5 python3 .../evidence11/h5/analyze_015f2_2d.py
node .../h5/record-015f3-controls.mjs  # TAG=015f3-controls-final
TAG=015f3-controls-final python3 .../h5/analyze_015f3_controls.py
node .../h5/record-015f3-npc-eff.mjs   # TAG=015f3-npc-eff-final
python3 .../h5/analyze_015f3_npc_eff.py
node .../h5/record-015f3-pure.mjs      # TAG=015f3-pure-final
# 3) 视频/图表
python3 .../h5/build_015f3_review.py && /tmp/vidtest/encode /tmp/gaitvid/015f3-review-v1/final/review 60 .../015f3-v1-h5-review.mp4 8000000
/tmp/vidtest/encode /tmp/gaitvid/015f3-pure-final/frames/pure 60 .../015f3-v1-pure-gameplay.mp4 8000000
python3 .../h5/build_015f3_chart.py
# 4) 测试
npm run test:core; npm run typecheck:core; npm run validate:content
```

## 9. 送审结论摘要
- 八方向 384×648/72帧无占位；right/up-right redraw v2/左上镜像通过架构师中间审核；2D 全八向边界≤3.95、全渲染≤5.25；连续转向/180°/起步停止/斜向归一化/贴墙/正常镜头/NPC同屏/015H回归/效率/纯净录像全部有最终证据。
- **TASK-015F-3 v1 请架构师最终审核**；未获最终通过前不交用户验收、不 push；其余六向与015F-2成果冻结；生产默认速度不改；015H保留。
