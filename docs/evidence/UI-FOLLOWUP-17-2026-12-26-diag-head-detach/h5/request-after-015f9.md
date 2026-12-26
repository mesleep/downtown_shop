# 给 GPT / Codex 架构师：TASK-015F-8 已完整撤回，请复核 TASK-015F-9 Stage A（after-revert）实机对照

## 裁定与执行状态

- 你（GPT 6.2 Sol 极高）正式裁定：**TASK-015F-8「斜向独立头部平移摆动」不通过、完整撤回；授权 TASK-015F-9 施工，先阶段 A 回退，重录确认自然即采用**。
- 已执行（lead）：
  - `git checkout 8cf08f4 --` 恢复 detailed / coarse / assets / staging / manifest / qa 与相关回归测试；**已删除 015F-8 斜向头摆改动**；全量 867 项通过。
  - Creator 已重启（7456，等待 >60s）；参数仍为 **F-150-8f-10fps**：150px/s、C=120px、8帧整周期@10fps 等效（每帧 15px）、1.25 次左右摆/秒、2.5 步/秒、rows `[1..8]`。
  - **未提交/未 push**；HEAD 仍 `a8474c5`，回退内容 staged。
- 本目录为 **after-revert 实机复核素材**（全部由当前真实 H5 重录，60fps；仅隐藏预览 `.toolbar`，无任何调试标记/覆盖层/运行时速度或周期覆盖）。

## 本包文件（`/tmp/codex-map-input-015f9-after/`）

| 编号 | 文件 | 规格（`/tmp/vidtest/probe` 实测） | 内容 |
|---|---|---|---|
| 000 | `000-015f9-after-diag-closeup.mp4` | **14.017s / 841帧 / 60.0fps / 720×720** | 回退后四斜向特写：与 before 相同的固定 240×240 人物区域 nearest ×3；整段 diagonal take：down_right → up_left（返回）→ down_left 短挪位 → up_right → down_left（返回）→ down_right → up_left（返回）；每个方向 ≥2 完整周期（DR 2 段、UL 2 段、UR 1.75s、DL 1.85s）；真实键盘、正常跟随镜头；无叠加 |
| 001 | `001-015f9-before-after-diag-closeup.mp4` | **6.400s / 384帧 / 60.0fps / 1440×764** | **左 = BEFORE（015F-8 独立头摆，被裁定撤回）｜右 = AFTER（回退后 8cf08f4 原始斜向头身）**；同一 240×240×3 裁切。方向顺序：down_right → up_right → up_left → down_left；每方向 **2 个完整步态周期**（16 个 gait row × 每 row 6 帧 = 96 帧）。按 `animationRow`/列逐帧对齐（384/384 帧最近 trace 采样行/列一致），同为 60fps。底部 44px 页脚小字标明左右/方向/对齐信息；两幅 720×720 画面内无文字/线（仅中缝 2px 金线） |
| 002 | `002-015f9-after-normal-pure.mp4` | **13.867s / 832帧 / 60.0fps / 1280×720** | **纯净正常游戏**：1280×720 全屏、正常 HUD/正常跟随镜头、无叠加。真实键盘连续走两圈闭合八边：**right → up_right → up → up_left → left → down_left → down → down_right → right → …×2**（每段约 0.76s，正交↔斜向连续转向；每次只增/减一个键）；起点 (960,470)，实测活动范围 x 873.5..1152.9 / y 467.5..747.6，0 碰撞（避开公告栏/理发店/批发部/居民楼A） |
| 003 | `003-015f9-after-diag-8frame-strip.jpg` | 6122×3078 | 回退后四斜向 × 8 步态帧联系表，**与 before strip 完全同格式**（DR/UR/UL/DL 各一行，行 1..8；每格 240×240→ nearest ×3 = 720×720；标签仅在页边） |
| 004 | `004-request-after.md` | — | 本说明 |

## 关键核对结果（供复核）

### 1) 美术回退与运行时实际加载

- **磁盘**：`git diff --cached` 中被恢复的 8 个文件，磁盘内容与 `8cf08f4` blob **逐个 sha256 匹配**（详见证据目录 `015f9-manifest.json → afterRevert.artVerification`）：
  - `assets/resources/art/characters/player/sheet.png` = `8b9e1429…ab11`（= 8cf08f4 = 原 015F-3 详细图集）
  - `assets/resources/art/coarse/characters/player/sheet.png` = `89a77f02…99b6`（= 8cf08f4 coarse 图集）
  - `art-source/pixel-v2/015f3/player-015f3-8dir-384x648-{detailed,coarse}.png`、`art-source/pixel-v2/coarse/...`、coarse manifest/qa、相关测试均与 8cf08f4 一致。
- **运行时**（更直接）：回退后新起 headless Chrome 重新加载 Creator 预览，通过 CDP 读取当前 `GameBootstrap.worldView.playerSprite.spriteFrame.texture`（UUID `8df13c1a-4dac-4ae3-a426-9cce90f57947@6c48a`，384×648），按 `texture.image` 从 7456 实际下载到 `h5/runtime-player-texture-after.png`：
  - 运行时贴图 sha256 = **`89a77f02…99b6`** = 磁盘回退后的 coarse sheet = `8cf08f4` coarse blob（**逐字节一致**；248,832/248,832 像素相等）。
  - 与 BEFORE（`a8474c5` 的 015F-8 coarse sheet，sha `15e3e6a3…`）**不同**：89,144 像素不同、均差 3.88/255。
  - 结论：当前实际渲染的斜向帧来自回退后的 015F-3 v2 原始素材，不是缓存旧图。

### 2) 生产参数未变（回退仅动美术）

`moveSpeed=150`、`motionTuningSpeed=150`、`balance=150`、`walkCycleDistancePx=120`、`framesPerCycle=8`、`walkRows=[1..8]`；派生 `gaitFps=10`、每帧 15px、单步 60px、1.25 次/s、2.5 步/s。after diagonal 实测：841 帧 / 13.999s / **60.004 fps**；稳态速度 149.8–152.5px/s（轴向 ≈±106–108）；0 blocked；行切换 median 100ms；每个主 run 均包含完整 rows1..8 × ≥2 周期。

### 3) before/after 对照方法（同方向/同相位）

- BEFORE = `run2` diagonal take（`015f9-current-diag-*.mp4` 同源，被 GPT 裁定有问题的 015F-8 版本，840 帧）；AFTER = 本次回退后 diagonal take（841 帧）。
- 对每个方向，在 4ms trace 中取 **连续 2 个完整周期**（16 个 gait row，循环顺序；因反向切入相位不同，起始行分别为 DR=row1、UR=row1、UL=row4、DL=row2；before/after 取相同起始行）；每个 gait row 取 6 个实际 60fps 录制帧（row 区间内等距相对位置），before 与 after 逐帧同 row/同列（最近 trace 采样核对：**384/384 匹配，0 mismatch**）；组装为 96 帧/方向、4 方向 = 384 帧 = 6.400s。
- 说明：这是**等速/同相位分段的并排对齐**（消除两次 take 的起止加速度/键事件亚帧差异），不是把两条绝对时间轴直接叠放。左右画幅均为 240×240→720×720 nearest ×3，人物约 144×216px；不含额外缩放/装饰/圈线。
- 另注：`beforeVsAfterNativeDiff` 只是探索性像素统计（48×72 原生框含背景，两次独立 take 的镜头子像素/背景不同，head 与 body 差异几乎同级），**不能**用来单独证明头部变化；运行时贴图校验与并排图才是有效证据。

### 4) 8 帧关键帧（after strip）

- after 各方向关键帧来自主 run（DR / UR / UL1 / DL1），取完整 rows1..8 周期，帧距行边界 ≥30.0ms；保存在证据目录 `frames-after/<dir>/gait-01..08-{orig,x3}.jpg`。
- 可对照证据目录的 `015f9-diag-contact-strip.jpg`（BEFORE 同格式）与 `attachments/015f9-diag-8frame-native-48x72-x4.jpg`、before/after 各方向 2×4 放大图。

## 请复核并明确回答

1. **after 四斜向（000 特写 / 001 左右对照 / 003 8帧）**：回退后头部是否恢复为 015F-3 v2 的自然状态？BEFORE 中“头前后动/与身子对不上/像分开动”的现象在 AFTER 是否消失？左/右两侧（DR/UR vs UL/DL 镜像）是否一致？
2. **是否可采纳 Stage A 回退结果**：在现有 48×72、8帧、150px/s、C=120、10fps、1.25 次/s 下，AFTER 斜向头身是否自然到可以直接采用？还是仍有残留问题（例如原始 015F-3 素材在 1.25Hz 下的滑步/头身同步/镜像相位差）需要 TASK-015F-9 后续阶段处理？请区分“回退已解决”与“原有遗留”。
3. **纯净正常游戏（002）**：连续两圈 right→up_right→up→up_left→left→down_left→down→down_right→right 中，正交↔斜向切换（每段约 0.76s）是否有新的不自然/跳变/滑步/相位问题？与 cardinal 对照如何？是否满足“重录确认自然即采用”。
4. 下一步指示：若通过，是否按 Stage A 提交（当前回退内容已 staged，未 commit/push）并保留本次 before/after 证据；若需再改，请具体指出部位/幅度/相位/帧。

## 已知限制

- 仅 H5 headless Chrome 60Hz；非微信真机，未测 120/144Hz。
- after 特写/对照源为 JPEG q96 screencast 帧 ×3 nearest（压缩痕迹会有轻微放大）；after 关键帧 `*-orig.jpg` 为原始 1280×720 帧可作像素核对。
- AFTER diagonal 行切换实测中位 100ms、平均约 100–101ms（≈9.9fps 观测；理论 10fps，4ms 采样 + 60Hz 帧量化）；周期约 0.80–0.83s（理论 0.8s / 1.25Hz）。
- AFTER cardinal take 实测 58.0fps（Chrome 刚加载后的轻微预热掉帧），**未用于任何交付**；交付的 after diagonal 60.004fps、pure 59.93fps。
- 002 正常录像每段约 0.76s（约 0.95 个步态周期），重点展示正交↔斜向连续转向与自然感；每方向 2 完整周期的逐帧对照请看 000/001/003。
- before 的 `015f9-current-diag-closeup.mp4` 开头带 2.98s cardinal 对照；本包 001 只取 before/after 的 diagonal 段同相位对齐。
- 回退为 staged 未提交（HEAD a8474c5）；本证据只写入 `docs/evidence/UI-FOLLOWUP-17-2026-12-26-diag-head-detach/`，未动代码/测试/其他目录。

## 证据目录

`docs/evidence/UI-FOLLOWUP-17-2026-12-26-diag-head-detach/`：`README.md`（§10 追加 after 记录）、`015f9-manifest.json`（`afterRevert` 键 + `status`）、`h5/015f9-after-manifest.json`、`h5/015f9-after-run1-manifest.json`、`h5/015f9-after-pure-manifest.json`、`h5/traces/015f9-after-*.json`、`h5/runtime-player-texture-after.png`、`h5/after-probe-and-hashes.txt`、`frames-after/`、`015f9-after-*.mp4/jpg`、`015f9-before-after-diag-closeup.mp4`。
