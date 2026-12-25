# TASK-015H — 动画时钟与运动子步解耦 + 固定步渲染插值（P0，GPT 架构师 20:52 授权）

状态（2026-12-26 更新）：**015H 修复保留并已生效**——用户 22:29 确认“不抽搐了”；后续步态自然度改由 **TASK-015F** 接续（015I 不通过 → 015F-1 v3 已通过 → 015F-2 进行中，用户最终验收暂不开放）。以下 015H 代码/自动化/H5 对照记录保留，不再单独等用户验收。

> 原始状态行（历史）：**IMPLEMENTED_PENDING_REVIEW（按架构师 20:52 授权完成代码/自动化/H5 对照；待用户亲自试玩确认）**。来源：[architect-reply-2052.md](../evidence/UI-FOLLOWUP-8-2026-12-25-motion-video/architect-reply-2052.md)（原文）/[易读版](../evidence/UI-FOLLOWUP-8-2026-12-25-motion-video/architect-reply-2052-condensed.md)；前置：[UI-FOLLOWUP-8 README](../evidence/UI-FOLLOWUP-8-2026-12-25-motion-video/README.md)、[TASK-015A](TASK-015A.md)/[015B](TASK-015B.md)。

## 根因（已由架构师逐帧确认）
- 录像 3.43–3.57s（第一段向右移动）：主角仍向右移动，却两次从行走帧切回站立帧（3.467s、3.517s idle），相邻帧 +6px → 0px；与既有 trace `substeps=0 → animationFrame=-1` 吻合。
- 根因：**没有执行运动子步的渲染帧，被动画控制器错误地判断成了人物停止**。`CharacterAnimationController.update(column, moved, dt, displacement)` 用单渲染帧位移 `>0.01` 判 moving；`substeps=0` 的渲染帧位移 0 → reset() 清相位 → 下一有效子步又从 row1 开始。120/144Hz 或 60Hz 抖动时更常见。
- 图集不是本轮根因：40 姿态脚底对齐 y=69、同方向轮廓稳定；§4 原地动画正常 4 帧循环。**本轮不换素材**。

## 授权范围（架构师原话要点）
- **不换素材、不改速度、不增加新玩法、不 push**；只修动画/运动状态契约 + 固定子步渲染插值/镜头同源。
- 保留 015A/B 既有参数：192 / 1600 / 2400 / 2400 / 60Hz / 64px 步态周期 / 滑墙 / 摇杆模拟量；朝向逻辑基本保留（明确方向及时响应；迟滞主要给摇杆边界）。
- 不得把“按键仍按住”直接当行走（会撞墙原地踏步）；完全阻挡需依据实际执行的子步与碰撞结果，必要时约 2 个有效子步确认。
- 不得在 WorldView/动画控制器/其他定时器各自维护第二套步态时钟；步态相位唯一权威来自运动子步的实际位移累计（逐子步路径长度之和，反向不抵消，传送不计入）。
- 有插值就用同一套；无插值则新增 `P_render=P_prev+(P_curr-P_prev)*alpha, alpha=accumulator/fixedStep`；无子步帧不得把 prev 覆盖为 curr；碰撞/门/存档继续用权威模拟位置；相机跟随同一渲染位置；传送/读档/布局重定位重置 prev/curr，禁止从旧位置滑过去；≤约 16.7ms 表现延迟。
- 可选：对连续步态相位同源插值（先未取模插值，再转帧索引）。

## 验收（H01–H12）
| ID | 项 | 标准 |
|---|---|---|
| H01 | 零运动子步 | 不切 idle、不重置步态 |
| H02 | 120Hz 渲染 / 60Hz 模拟 | 持续行走无错误站立帧 |
| H03 | 144Hz 渲染 / 60Hz 模拟 | 同上 |
| H04 | 不规则帧间隔 | 不因 0/2 子步闪烁 |
| H05 | 连续八方向 | 朝向正确、步态连续 |
| H06 | 反向移动 | 不异常重置步态 |
| H07 | 摇杆慢速 | 步态与实际运动匹配 |
| H08 | 松开按键 | 减速结束后及时 idle |
| H09 | 持续撞墙 | 不原地无限踏步 |
| H10 | 人物渲染插值 | 无明显固定步进抖动 |
| H11 | 镜头跟随 | 不因不同步相对抖动 |
| H12 | 传送、读档 | 无插值拖影/残留速度 |

核心回归：`input=1, actualVelocity=192, substeps=0` → `animationMoving=true, animationFrame≠-1`，相位不重置；交替 `1,0,1,0,2,0,...` 不出现 `行走→站立→行走1→站立`。
H5 新旧对照（同图集/地图/速度/输入；约 15–25s）：固定镜头连续右移 3s；八方向；连续反向/转弯；老街长距离镜头跟随；主角+NPC 同屏。不需要再录 45s 完整诊断片。

## 实施（TASK-015H 代码改动）
### 1) 运动状态 / 步态距离契约（`PlayerMotionController`、`PlayerCollision`、`WorldNavigation`）
- `PlayerCollisionResult` 新增 `pathLength`（逐滑段实际路径长度之和；`movedDistance` 仍为净位移）。
- `PlayerMotionFrameResult` 新增：`stepDistance`（本帧各子步实际路径长度之和）、`locomotion: "idle"|"moving"|"braking"|"blocked"`、`interpolationAlpha`（`accumulator/fixedStep`）。
- `PlayerMotionController` 按**实际执行子步**推导 locomotion，不再由单渲染帧位移判断：
  - 子步路径 > eps → 有输入 `moving` / 松手减速 `braking`；`noProgressSubsteps` 清零；
  - 连续零进展子步 ≥ **2** 且仍有输入 → `blocked`；松手且速度 ≤ stopSpeed 且无进展 → `idle`；
  - `substeps===0` → 保留上一有效 locomotion、`stepDistance=0`、`noProgress` 不变；
  - `reset()` 清速度/余量/locomotion/noProgress；`getInterpolationAlpha()` 暴露 alpha。
- `WorldNavigation` 维护 `renderPreviousPosition/renderCurrentPosition`（每个实际子步前后权威位置）；`MovePlayerResult` 新增 `renderPosition/renderAlpha/stepDistance/locomotion/presentationReset`；`getPlayerRenderSnapshot()` 只读诊断；`resetPlayerMotion()`、`ensurePlayerWalkable()`、`transitionToExit()`（成功/回滚）都同步插值前后位置；暂停/0dt 返回 `presentationReset=true`。
- `PlayerController`：`worldView.updatePlayerMotion({position: result.renderPosition, locomotion, stepDistance, interpolationAlpha: renderAlpha, presentationReset})`；`cameraController.update(..., result.renderPosition, dt)`（`presentationReset` 帧不更新镜头，避免暂停/0dt 时 renderPosition 对齐权威位置被 CameraRig 误判为 free→follow；由 H12 覆盖）；`snapToCurrentLocation()` 先 `navigation.resetPlayerMotion()` 再重置表现/镜头。
- 碰撞/门/交互/存档继续读权威 `location.position`；`playerPosition` 调试字段仍是权威位置，另加 `renderPosition/renderAlpha/locomotion/stepDistance/presentationReset/animationPhaseCycles`。
### 2) 表现层（`CharacterAnimationController`、`WorldView`、`GameBootstrap`）
- `CharacterAnimationController.updateMotion(sample)`：只有 `reset`/dt≤0/`idle`/`blocked` 才 `reset()`；`moving/braking` 且 `stepDistance=0`（零子步帧）保持上一有效步态帧，不闪回站立；相位只按 `stepDistance` 推进；`interpolationAlpha` 对连续相位（未取模）做同源插值；转向只换列；`phaseCycles` 暴露渲染相位。
- 旧 `update(column,moved,dt,displacement)` 保留供历史测试/兼容；生产改走 `updateMotion`。
- `WorldView.updatePlayerMotion(sample)` 更新 root/label 到 renderPosition，调用 `updateMotion`；`updatePlayer(...)` 仍用于初始化/`snapToCurrentLocation` 的显式重置（dt=0 → idle）。
- `GameBootstrap.getPlayerMotionDebugState()`：`animationState` 改由 `locomotion` 派生（`moving`→starting/walking、`braking`→stopping、`blocked`→blocked、`idle`→idle），并追加新诊断字段。
- 未改 `PlayerMotionTuning` 任何数值（192/1600/2400/2400/60Hz/64px/死区/迟滞/滑动等全保留）；未改图集/素材/业务规则/存档。

## 自动化验收（`tests/unit/world/PlayerAnimationClock.test.ts`，13 项）
| 用例 | 覆盖 |
|---|---|
| H01 核心回归 | `input=1, velocity=192, substeps=0` → `animationMoving=true`、`frame≠-1`、相位不归零；控制器交替 `1,0,1,0,2,0` 子步不闪 idle；只有 idle 才回 row0 |
| H02 / H03 | 120Hz / 144Hz 渲染 + 60Hz 模拟持续 1s：起始后无站立帧；位移与 60Hz 基准差 ≤2%；相位推进≈路径/64 |
| H04 | 不规则帧间隔（0/1/2 子步混合）：不闪烁、位移≈60Hz 基准 |
| H05 | 连续八方向：转向后列正确、步态连续、相位≈路径/64 |
| H06 | 反向：不重置步态；路径累计 > 净位移（反向往返不抵消） |
| H07 | 摇杆慢速：步态随实际位移、无 idle 闪烁 |
| H08 | 松开→braking→idle：减速期间继续步态；停止后及时 idle、清相位、无残留 |
| H09 | 撞墙：仅 ≤2 个零进展有效子步后 blocked/idle；持续按住不踏步、不穿墙 |
| H10 | 60/120Hz 渲染插值：render 每帧连续前进（无 6px→0px 停顿）、权威↔render 滞后 ≤3.2px、停止后收敛 |
| H11 | CameraRig 用同一 renderPosition 平滑跟随；静态断言 `PlayerController` 把 `result.renderPosition` 同时交给 WorldView 与 CameraController |
| H12 | 场景传送（等价读档）立即对齐新位置/alpha=0/无旧位置拖影；暂停清速度/插值/idle，恢复从静止重新起步 |

- 全量 `npx vitest run`：**118 文件 / 841 项全过**（原 117/828 全保留 + 13 新项）。
- `npx tsc -p tsconfig.core.json --noEmit`：0；`npm run validate:content`：3/3；`git diff --check` 0。
- 未删除 015A/B 既有测试；`CharacterAnimationController.test.ts` 的旧 `update` 语义测试仍过。

## H5 新旧对照（[UI-FOLLOWUP-9 README](../evidence/UI-FOLLOWUP-9-2026-12-25-015h/README.md)）
- 同脚本 `record-comparison.mjs`、同地图/同图集/同速度/同输入；BEFORE 在改代码前（业务代码=1b44c88）录，AFTER 在修复后录；各约 24.7s / 60fps：
  - `015h-before-after-side-by-side.mp4`（1280×408@60；左 before/右 after）
  - `015h-before.mp4`、`015h-after.mp4`（1280×720@60）
  - `015h-before-after-contact-sheet.jpg`
- 覆盖：固定镜头连续右移 3s；八方向；反向+连续转弯；老街 2.8s 长距离 follow；真实备货+真实等待 17s 的 NPC 同屏。
- after H5 trace（真实 60Hz，~7ms 采样，去重后）：固定镜头 36 个 `substeps=0 且速度>0` 状态，**0 个误判 idle**；速度>1 而 animationMoving=false **0**；render 每状态位移 0.0062–3.3984px、连续零位移 **0**、滞后 ≤3.2px、相机 900→900；follow 8 个零子步+速度状态、0 误判、相机 900→1314.61。对照旧 trace：keyboard 1/1、reversal 2/2、joystick 11/11 个零子步+速度状态误判 idle。
- H5 限制：before §⑤ 56.83fps / after §②-3 59.02fps（其余 60，实时抓帧差异）；真实 120/144Hz 设备未录（Node 模拟覆盖）；起止位置因 rAF 时序差 ≤1 子步（≤3.2px）。after 对照/ trace 录制后仅追加了上述“暂停/0dt 不更新镜头”的保护（对照段无暂停，不受影响；H12 覆盖）。

## 仍未做 / 待确认
- **用户亲自试玩确认未做**；架构师回复也要求“由制作者亲自试玩确认”。当前只是实现+自动化+H5 对照通过，不等于用户验收。
- 未换素材/未启动 015F（架构师：若 015H 后仍机械再评估 8 帧/384×648 主角图集）；未调速度（可后续做 A/B/C 单变量对照：192/64/12fps 基线、176/64/11fps、160/64/10fps）。
- 未在真实 120/144Hz 手机/微信真机验证；H11 的镜头动态验证用 CameraRig + 接线断言，未在 H5 逐帧读相机做统计（after trace 有相机中心读数）；未 push。
