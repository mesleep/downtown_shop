# UI-FOLLOWUP-10 — 主角步态返工：015I 不通过 → TASK-015F-1 向右九帧原型（v1→v2 校准→v3 局部修正）

> 状态（2026-12-26 01:02）：**015F-1 v3 架构师最终验收通过（F01–F12 右向原型：F10 待后续；F08 A方案通过）；正式授权 TASK-015F-2（正面/背面/右下斜向；P0，进行中）。** 015I v1 不通过（仅历史）；015F-1 v1 不通过；v2 校准阶段通过（确认A=64px/s+C32）；用户最终验收仍待完整八方向集成，**不交用户**；生产默认192未改；未 push。

## 0. 来源与硬约束
- 用户 2026-12-25 22:29（015H 后“不抽搐了”）：步态“跟面条一样甩来甩去、四肢像弹簧、脚尖不停伸出又回来、完全没有行走感”；先调研俯视 2D（星露谷）做法，**先让 GPT 架构师审核通过再交用户验收**（“GPT 没过就不要让我看”）。
- 架构师（ChatGPT 6.2 Sol 极高，会话 `leopard-x.memofun.net`，目录 [architect-art/](architect-art/)）：
  1. 23:27 015I v1 结论 **不通过** → 停止旧四帧排列组合；立即 **TASK-015F（P0）**；只重做主角；先向右 9 帧（idle+8）→ 单方向通过后再扩 8 向。原文 [architect-reply-015i-v1.md](architect-reply-015i-v1.md) / [压缩版](architect-reply-015i-v1-condensed.md)。
  2. 23:38 015F-1 开工确认（[architect-reply-015f1-plan.md](architect-reply-015f1-plan.md)）：**候选九帧素材由架构师直接生图**（`architect-art/015f1-right-9frame-candidate-v1.png`，1024×1536，3×3）；原型反向允许临时水平镜像 `prototype-mirror`；三档速度允许录制时覆盖（生产默认仍 192）；NPC 恢复 015I 前步态、保留 015H；用户验收暂不开放。
  3. 00:06 对 015F-1 **v1 暂不通过**（[architect-reply-015f1-v1.md](architect-reply-015f1-v1.md)）：新美术/八帧控制逻辑认可，**支撑脚滑移未通过**；要求三档同频 4 步/秒步幅校准 + `FootContactFrame` 接触点/漂移数据。
  4. 00:30 对 v2 **步幅校准阶段通过**（[architect-reply-015f1-v2.md](architect-reply-015f1-v2.md)）：正式确认 **A 方案 64px/s、周期32px**；不再试 B/C；指出右统计缺下周期 row1（对称旧 A 右约5px）；要求 v3 局部九帧修正与对称重测。
  5. 00:57 提交 **v3**（[review-request-015f1-v3.md](review-request-015f1-v3.md)）→ **01:02 架构师最终验收 `015F-1 v3 通过`**（[architect-reply-015f1-v3.md](architect-reply-015f1-v3.md)）：F01–F12 右向原型通过（F10 待后续，F08 A方案通过）；接受固定镜头完整渲染漂移4.65px（≈4px一帧位移）；不再追求零像素；正式授权 **TASK-015F-2**（正面↓/背面↑/右下斜向↘；27新姿态+右向9=36；不重设右向；速度64/周期32；转向保相位）。非阻塞：summary 反向统计 NoneType 已修（take02 明确 skip 不完整周期）。**用户最终验收：等待完整八方向集成；暂时不要打扰用户。**
- **用户验收始终未开放**；架构师通过前不交用户试玩；不宣称 F12 通过。

## 1. 阶段与结论（按时间）
### 1.1 015I v1（旧四拍步态；**已废弃**，仅旧段对照）
- 曾给 4 帧旧图集加“站姿拍间”的 Stardew 四拍（`[1,0,3,0]`、200ms/拍）；架构师 23:27 判不通过；相关代码/测试已删除（`resolveBaseStepWalkCycle`、`StardewGait.test.ts` 不复活）。
- 留存：`attachments/015i-base-step-v1-review.mp4`、`015i-base-step-v1-*.jpg`、`h5/015i-base-step-v1-manifest.json`、`gait-request-v1.md`、脚本 `record-gait-review.mjs`/`build_gait_review.py`。**仅作 v1 对照/历史，不通过。**

### 1.2 015F-1 v1（架构师生图 → 右向9帧原型；**暂不通过**）
- 候选：`architect-art/015f1-right-9frame-candidate-v1.png`（1024×1536，3×3，行序 Idle→左脚接触→左脚承重→右脚经过→右脚向前→右脚接触→右脚承重→左脚经过→左脚向前）。
- 统一缩放（idle高66px、中心x→24、全组最底→69）；48×72 二值 alpha detailed → 2×2 premultiplied→coarse；主角 8列×9行 384×648 原型（col6右向真实、col2镜像、其余列右向占位）。
- 架构师 v1 结论：新美术认可为迭代基础；八帧控制逻辑原则通过；**F06 地面接触不通过（步幅过大/支撑脚滑）**，F08不通过，F12暂不通过；逐帧意见 row3/7 双腿重叠、row4 抬脚过高、row6 手臂/承重、row8 与 row1 过近；015F-2 不启动。
- 产物：`attachments/015f1-right-9frame-prototype-{coarse,detailed}.png`、`...-preview-x4-*.jpg`、`...-walk-loop-x3-*.gif`、`015f1-right-9frame-h5-review-v1.mp4`、`h5/015f1-v1-manifest.json`；说明 `review-request-015f1-v1.md`。

### 1.3 015F-1 v2（步幅校准 + 脚部接触；**校准阶段通过**）
- 脚部接触：`assets/scripts/presentation/animation/PlayerFootContact.ts`（纯 TS）：`FootContactFrame{frame,supportFoot,leftContact,rightContact}`、9帧接触表、`resolveFootContactFrame()` 世界坐标换算、镜像交换左右；`WorldView.getPlayerFootContactDebugState()` → `GameBootstrap` 调试态每帧 `footContact`；trace 全帧记录。
- 三组同频 4 步/秒（真实 H5，固定镜头，运行时覆盖 `maxSpeedPxPerSecond`+`walkCycleDistancePx`；生产默认未改）：
  | 组 | 速度/周期/单步 | 步频/步态fps | 理论 左/右 max | H5 最大漂移 | 结论 |
  |---|---|---|---|---|---|
  | A | 64 / 32 / 16 | 4/s / 16fps | 2.0 / 4.0 | **3.51px** | 达标 ≤约4px |
  | B | 80 / 40 / 20 | 4/s / 16fps | 5.0 / 2.0 | 6.11px | 超标 |
  | C | 96 / 48 / 24 | 4/s / 16fps | 9.0 / 3.0 | 9.60px | 明显滑步 |
- 结论：**A（64px/s、周期32px、单步16px、4步/秒、16fps）唯一满足**；架构师确认 A、停止试 B/C。
- 产物：`attachments/015f1-cal-v1-review.mp4`（11.5s，PiP+绿圈支撑脚）、`015f1-cal-v1-drift-chart.png`、`h5/015f1-cal-v1-summary.json`、`015f1-foot-contact-frames-v2.json`；说明 `review-request-015f1-v2.md`；脚本 `record-015f1-calibration.mjs`、`analyze_015f1_calibration.py`、`build_015f1_cal_review.py`。
- 架构师 v2 备注：右统计缺下周期 row1；旧 A 右对称理论≈5px（非4）；同一帧显示期间根节点仍移动，首次采样漂移≠完整渲染漂移；非精确人体接触点。→ v3 已修正。

### 1.4 015F-1 v3（局部九帧修正 + 对称支撑重测；**待架构师最终验收**）
- 美术：`build_015f1_v3_art.py` 在 v1 detailed 48×72 上局部像素编辑（row0 不动；row1 后腿−2；row2 全帧+1；row3 −1+复制row2抬起摆腿+收鞋底；row4 +1+摆腿下移2；row5 后腿−1+收鞋底；row6 上身下移2（承重下降/摆臂连续）+收鞋底；row7 +1+复制row6抬起摆腿；row8 支撑脚+3、摆动脚保持离地）；再按原 2px 粗化重建。未重画人物头身/服装。
- 接触点重测（coarse y=68、alpha≥128 鞋底中心）：左脚 row1..5 与右脚 row5..8+下周期 row1 均 **29.5→25.5→21.5→17.5→13.5**；row1/row5 为双脚接触 `both`。
- 对称支撑阶段（A方案，每帧4px）：
  | 版本 | 边界漂移 左/右 | 全渲染漂移 左/右 |
  |---|---|---|
  | 旧 A（v2素材，固定镜头） | 2.33 / 4.26px（理论2.0/5.0） | 5.51 / 7.46px |
  | **v3（固定镜头 01）** | **1.31 / 1.72px（理论0/0）** | **4.39 / 4.65px** |
  | v3（正常跟随镜头 03） | 1.89 / 1.86px | 3.85 / 3.86px |
  - 边界=每动画帧首采样世界X极差；全渲染=trace~7ms 全部采样极差（含一帧内根节点继续前移的~4px 必然项+边界差）。旧右理论5.0px与架构师 v2 判断一致；新边界理论0。
- 录像（全60.0fps）：
  - `attachments/015f1-v3-review.mp4` **12.8s/1280×720@60**：①0–2.5s 旧A(v2素材)对照 ②2.5–5.0s v3连续右移（正常比例+×2.7 PiP，无接触点叠加）③5.0–8.5s 起步/停止/镜像反向 ④8.8–12.8s **纯正常游戏画面**（正常镜头、无叠加；已隐藏 Cocos 预览调试条；另有 8.5–8.8s 标题卡）。
  - `attachments/015f1-v3-normal-gameplay-A.mp4` 4.4s@60 单独纯游戏画面（无叠加）。
  - 原始 takes：01=230帧/3.833s、02=210帧/3.5s、03=264帧/4.4s；rows1..8全出现、zeroIdle0；反向相位连续（无reset）；01/02固定镜头、03正常follow。
  - `attachments/015f1-v3-contact-drift-chart.png`、`h5/015f1-v3-summary.json`、`h5/015f1-foot-contact-frames-v3.json`；说明 `review-request-015f1-v3.md`；脚本 `record-015f1-v3.mjs`、`analyze_015f1_v3.py`、`build_015f1_v3_review.py`。
- 015H 回归：**120 文件 / 853 项全过**；tsc core 0；validate:content 3/3；H01–H12 全过；新增 A方案@144Hz 高刷回归（1s≈64px、8帧、零子步不闪 idle）；H5 三 take zeroIdle0。
- 产物文件：`attachments/015f1-v3-right-9frame-prototype-{coarse,detailed}.png`、`...-preview-x4-*.jpg`、`...-walk-loop-x3-*.gif`（24帧×60ms=1.44s=3周期；coarse/detailed）、`art-source/pixel-v2/015f1/player-015f1-v3-384x648-{detailed,coarse}.png`。

## 2. 当前实现（代码，未 commit；最后一次 commit 仍 `f2f1e4b`/015H）
- `assets/scripts/presentation/animation/WalkCycle.ts`：`resolveWalkCycle(9)` → `walkRows=[1..8]`、row0 idle、64px周期；旧5行语义保留。
- `CharacterSpriteRegistry.ts`：player 9行/648；其他5角色仍5行/360（顾客/员工恢复 015I 前 4 帧步态 56/64px）。
- `WorldView.ts`：玩家用 9 行周期；`getPlayerFootContactDebugState()`；`GameBootstrap.ts` 调试态加 `footContact`。
- 新 `PlayerFootContact.ts`：v3 接触表与世界坐标（见上）；仅右向 col6 / 镜像 col2 有效，其余方向返回 null。
- `PlayerMotionController/WorldNavigation/CameraRig/CharacterAnimationController`：**015H 修复全部保留**；未改速度默认 192、加减速、碰撞、输入、镜头参数；录制时用运行时 override（`navigation.motionTuning.maxSpeedPxPerSecond` + `playerAnimator.walkCycleDistancePx`），录完恢复 192/64。
- 主角图集：`assets/resources/art/coarse/characters/player/sheet.png` 与 `assets/resources/art/characters/player/sheet.png` 为 **v3 原型 384×648**；`art-source/pixel-v2/coarse` staging/manifest/QA 164/164 同步。**col6 右向真实；col2 镜像；其余6列仍是右向占位；不是正式 8 向素材**（015F-2/3 未开始）。
- 原 v1 图集备份：`art-source/pixel-v2/015f1/player-pre-015f1-{coarse,detailed}-sheet.png`；v1 候选原图未改。

## 3. 关键证据文件索引
- 架构师原文：`architect-reply-015i-v1.md`（015I 不通过）、`architect-reply-015f1-plan.md`（生图/镜像/速度授权）、`architect-reply-015f1-v1.md`（v1暂不通过）、`architect-reply-015f1-v2.md`（校准通过/确认A/v3要求）；`architect-art/015f1-right-9frame-candidate-v1.png`。
- 请求记录：`gait-request-v1.md`（015I）、`review-request-015f1-v1.md`、`review-request-015f1-v2.md`、`review-request-015f1-v3.md`。
- 视频附件（`attachments/`）：`015f1-v3-review.mp4`、`015f1-v3-normal-gameplay-A.mp4`、`015f1-v3-contact-drift-chart.png`、`015f1-v3-right-9frame-prototype-{coarse,detailed}.png`、`...-preview-x4-*.jpg`、`...-walk-loop-x3-*.gif`；历史 v2/v1 视频见同目录。
- 数据：`h5/015f1-v3-summary.json`（oldA、01/02/03 边界/全渲染/每周期）、`015f1-v3-manifest.json`（trace 含 `footContact`、逐帧 capture 时间）、`015f1-foot-contact-frames-v3.json`、`015f1-v3` 脚本；v2：`015f1-cal-v1-summary.json`/manifest、`015f1-foot-contact-frames-v2.json`；v1：`015f1-v1-manifest.json`。
- 截图 `shots/`、原始抓帧 `/tmp/gaitvid/{015f1-cal-v1,015f1-v3}/frames/...`（**/tmp 非持久**；manifest/视频/PNG 已提交，raw 可按脚本重录）。
- 运行环境：Creator 3.8.8 预览 7456；headless Chrome CDP 端口 9510/9511；录制脚本见 `h5/record-015f1-*.mjs`（TAG/CDP_PORT/TAG 环境变量）；分析/合成脚本 Python（Pillow/numpy）。

## 4. 诚实限制 / 未决
- **待架构师 015F-1 v3 最终结论**；通过前不交用户验收、不宣称 F12；通过后才决定 015F-2（正面/背面/侧面/斜向）→015F-3。
- 接触点=鞋底 y=68 alpha≥128 轮廓中心近似，不是精确脚掌接触点；边界/全渲染数字含 <1px 采样时刻抖动；全渲染固定镜头 4.39/4.65px 略高于每帧4px（采样/边界抖动），正常镜头 3.85/3.86px；边界理论0/0。
- 局部美术是在架构师 v1 生图上的**手工像素编辑/拼接**（不是再生成）；row3/7 的抬起摆动脚是从 row2/6 后腿复制放置；如架构师认为仍不够自然需再改。
- 仅右向真实；左向 mirror 仅测试用；其余列占位；仅右向单一原型，不是八方向成品。
- v3 视频相机为固定镜头（诊断冻结）；纯正常游戏画面段为正常跟随镜头（无叠加，工具条隐藏）；全 H5 为 1280×720 headless；无微信真机。
- 生产默认 192/64 未改；A=64/32 仅通过运行时 override 做原型/录像；自然行走最终生产速度待架构师后续决定（探索效率另议）。
- 未 commit、未 push（每次源码/资产/证据整理后本地提交一次，排除 Creator 自动脏 settings）。
