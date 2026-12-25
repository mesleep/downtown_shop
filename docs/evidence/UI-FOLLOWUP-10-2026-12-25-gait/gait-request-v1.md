# TASK-015I 步态重做 v1 — 请架构师严格验收（2026-12-25 23:0x）

## 用户 22:29 最新原话（在 015H 修复之后）
> “现在是不抽搐了，但是人物的移动跟个面条一样，在那甩来甩去。你的移动一点都不自然呀！你去看一看，新路谷这种。呃，俯视二 D 的这种游戏，它的人物移动是怎么做的？你这个跑起来感觉就是四肢像像一个弹簧一样在那弹来弹去，然后那个脚我感觉就像是一个脚尖向前，一个脚尖向后，然后两个脚就在那不停的伸出去，然后又回来，完全没有行走的感觉。你再录个视频，让 DeepSeek 看看呢，我就不信他能给你过。你做完之后找他对了吗？你找他对完再让我去验收，在那之前不要结束你的工作。如果 GPT 都没有验收过的话，你就不要让我看，不要耽误我的时间。给我继续改。”

用户明确：**015H 已解决“抽搐”，但步态本身体感仍像“面条/弹簧腿”；必须先经你审核通过，才交用户验收。**

## 我做的参考调研（俯视 2D / 星露谷）
1. **Stardew Valley Wiki — Modding:Farmer sprite → Walking**：星露谷农夫走路不是 4 张跨步帧连播，而是 **3 张画排 4 拍**：
   - down：`R1F1, R1F2, R1F1, R1F3, repeat`，帧时长 `0@200, 1@200, 0@200, 2@200`（每拍 200ms，4 拍=800ms）；
   - left/right、up 同样 `R2F1,R2F2,R2F1,R2F3` / `R3F1,R3F2,R3F1,R3F3`。
   - 即 **站姿 base → 迈左脚 → base → 迈右脚**；两脚之间总会回到站姿，不是四张跨步姿势快速互切。
   - 来源：https://stardewvalleywiki.com/Modding:Farmer_sprite （镜像 https://wiki.stardewvalley.net/mediawiki/index.php?title=Modding:Farmer_sprite&oldid=139210 ）
2. **Aseprite AI artist 规则《Top-down animation》**：“Walk = 4 steps from 3 drawings: step A, stand, step B, stand.”；4 方向（S/N/E，W 镜像）是 Stardew/Pokémon/JRPG 常见预算。
   - https://github.com/with-pebbly/aseprite-ai-artist/blob/7f8e757722e84277f645aeae34e5425f48683ca2/rules/47-top-down-animation.md
3. 你 20:52 的 015F 前置判断也写了两条：“只有四张有效行走帧，腿部从一个姿势切换到另一个姿势比较直接”“当前主角步频偏快，配合较大的头身比例，容易产生小碎步的感觉”。

## 我定位到的 v1 问题（不是 015H 的 0 子步 bug；015H 修复保持有效）
- 旧生产步态：`walkRows=[1,2,3,4]`，`cycleDistance=64px`，192px/s → **0.333s/周期 × 2 步 = 6 步/秒（12 帧/秒连播）**。4 张全部是“跨步/过渡”姿势，没有任何拍间站姿，导致腿在 6 次/秒地互相剪切 → 用户体感“弹簧/面条”。
- Stardew 式：4 拍 × 200ms = 0.8s/周期、2.5 步/秒；**当前 4 帧图集把 row0 当拍间站姿**：`[row1, row0, row3, row0]` = 迈步 → 站姿 → 另一脚迈步 → 站姿。

## v1 改动（仅表现层步态；未改速度/加减速/碰撞/输入/镜头）
- `WalkCycle.ts`：新增 `resolveBaseStepWalkCycle()`；≥5 行图集返回 `walkRows=[1,0,3,0]`、`framesPerSecond=5`、`phaseOffsetCycles` 按 0.8s 周期换算；`row0` 作为 moving 的 base 帧（`moving=true`、`frameIndex=1/3`，不是 idle）。
- `CharacterSpriteRegistry.ts`：玩家/员工 `cycleDistance=153.6px`（192px/s × 0.8s，每拍 38.4px）；顾客 `81.92px`（102.4px/s × 0.8s）；后者的相位偏移仍按稳定 id 哈希、不 lockstep。
- `WorldView.ts`：玩家用 `resolveBaseStepWalkCycle(playerRows)`。
- **未动**：移动速度 192、加速 1600、减速度 2400、碰撞 2400、固定子步 60Hz、碰撞/滑墙/朝向迟滞、镜头参数、输入；`CHARACTER_PLAYER_WALK_CYCLE_DISTANCE_PX=64` 旧默认仍保留给 legacy 测试，生产改用 153.6。
- 015H 的 locomotion/stepDistance/逐子步路径/渲染插值/镜头同源全部保留；`row0` 作为 moving base 帧时 `animationMoving=true, animationFrame=1/3`，不会触发 idle 重置。
- 测试：新增 `tests/unit/animation/StardewGait.test.ts`（4 项：规范、registry、真实管线 200ms/拍、插值不假 idle）；H01–H12 仍通过；全量 `119 文件 / 845 项`；tsc core 0。
- 真实 H5 trace（take 01，去重后 179 个状态）：行游程依次为 1→0→3→0→1→0→3→0…，每段约 **0.18–0.25s**（目标 200ms）；moving 中 base 帧 80 个且 `animationMoving=true`；`substeps=0 且速度>0 却 idle` = **0**。

## 附件
1. `015i-base-step-v1-review.mp4`：23.97s、1280×720@60、真实 H5；**左上角 PiP ×2.7 实时步态特写**（实际抓帧，按 trace 位置裁剪）；含：
   - ① 固定镜头连续右移 3.0s（老街 900,720；镜头冻结诊断）
   - ② 八方向（空旷点 1536,1264；每方向 0.9s；固定镜头诊断）
   - ③ 起步/停止/反向/连续转弯（140ms/段）
   - ④ 老街 follow 右移 2.8s
2. `015i-base-step-v1-old-vs-new-cycle-strip.jpg`：同一图集旧 12fps 连播 vs 新 4 拍 200ms/拍 的时序对照（离线按 sprite 合成，仅作节奏说明）。
3. `015i-base-step-v1-8dir-4beat-strip.jpg`：八方向 × 4 拍（row1/0/3/0）实际帧序；说明 base 帧来自现有 row0，未改任何素材。
4. 本说明。

## 请你严格验收 / 直接决定下一步
**问题 1（体感）**：看视频（尤其 0–4s 与 PiP）——这套“步→站→步→站”+200ms/拍，是否已经摆脱“面条/弹簧腿”，达到可以交用户验收的程度？还是仍然像机械地抬腿/站立交替？
- 若 **通过**：请明确写 `015I 步态通过`（及你认为可交用户验收的边界/仍需注明的事项）。
- 若 **不通过**：请具体指出是:
  (a) 节奏/相位映射仍不对（例如该用 passing 行 `[2,0,4,0]`、或每拍时长/过渡要改）；
  (b) 根因是“4 帧夸张跨步姿势本身”——需要按你 015F 规格重做 **8 帧/方向、384×648** 主角图集（保持外观、交替接触、反向摆臂、8 方向、48×72）；
  (c) 其它具体问题（例如 base 帧用 idle row0 造成“站—迈—站”顿挫；该用独立 passing 姿势；或需同时改步态周期/身体起伏/手臂）。
- 若你判断 v1 不行、要做 015F：请给**可执行的验收标准**（8 帧里接触/下沉/过渡/上升如何排、步频/速度关系、是否保留 row0 站姿为拍间帧等），以及你能接受的最小交付（先录哪几段、是否必须先出完整 384×648 图集）。我会按你的回复继续改；**未得到你明确通过前不会把结果交给用户验收。**

## 已知限制（不粉饰）
- v1 没有重画素材；“步→站→步→站”的 base 帧就是原 row0 站姿；旧 4 帧跨步图集的姿势幅度本身没有改。
- v1 的节奏参考是 200ms/拍（星露谷数值）；是否适合这个 48×72 大 chibi（不是 16×32 农夫）需你实看视频判断。
- 视频 PiP 是审核用后期放大（实际帧，非重绘）；固定镜头段为诊断冻结相机；8 方向每段 0.9s 后回起点。
- 真实 120/144Hz 真机仍未录（Node 模拟仍覆盖）。
