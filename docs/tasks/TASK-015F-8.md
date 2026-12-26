# TASK-015F-8 — 斜向头部摆动修复 + 摆动频率微调（1.25次/秒）

状态（2026-12-26 18:18）：**已被 GPT 6.2 Sol 极高裁定不通过；TASK-015F-9 已完整撤回其独立头摆（恢复 8cf08f4 原始斜向素材），GPT 阶段 A 最终审核通过（采用回退，不启动阶段 B），任务关闭**。原记录：已直接改完（不录制新视频/2D证据）。用户 11:11：
> “人物在上下左右移动的时候没有问题，但是在八项移动中的斜向移动的时候，发现只有身子在动，但是头部没有对应的摆动……把这个也修复一下。然后把目前的频率，现在是一秒动一次，你可以再稍微快一点点，可以一秒一点二或者一点三次左右。”

## 1. 斜向头部摆动修复（美术局部）
- **根因**：斜向源列 up_right(col5)/down_right(col7) 的 9 帧里头部几乎不动；镜像列 down_left(col1)/up_left(col3) 同样。修复前头部区域(y<32)与 idle 的差异像素均值：down_left/down_right≈113、up_left/up_right≈252（上下左右为358–400，背面自身亦低但未在本次范围）。
- **改动**（现有美术，不重绘整人）：对 **col5 up_right、col7 down_right** 的 rows1..8，把头部区域 **y<34** 横向平移 8 帧自然摆动
  `dx = [0,+1,+2,+1,0,-1,-2,-1]`（dy=0；y34 为领口/肩线以下不动，无接缝）。身体、腿脚、靴子、正/左/右/背四列均未改。
  然后按 015F-3 原规则重建镜像：down_left(col1)=mirror(col7)+相位偏移4；up_left(col3)=mirror(col5)+相位偏移4。
- 产出：`art-source/pixel-v2/015f3/player-015f3-8dir-384x648-{detailed,coarse}.png`、`assets/resources/art/characters/player/sheet.png`、`assets/resources/art/coarse/characters/player/sheet.png` 同步；coarse staging/manifest/QA hash 更新。
- **修复后**（头部 y<32 与 idle 差异像素均值）：down_left **337**、down_right **337**、up_left **302**、up_right **302**（修复前113/113/252/252）；头部轮廓质心 X 摆幅：down_left4.35、down_right4.35、up_left3.42、up_right3.42px（修复前约0.4–1.0px）→ 四斜向与左右左右(1.91–2.82px)、正面(2.82px) 同量级/更明显，头部随步伐左右摆动。
- 复现脚本：`docs/evidence/UI-FOLLOWUP-16-2026-12-26-diag-head-sway/h5/build_diag_head_sway.py`；对比图 `attachments/015f8-headsway-{down_right,up_right}-before-after.jpg`、`015f8-8dir-headsway-sheet-x2.jpg`。
- 回归：`CharacterAnimationSheets` 新增 **TASK-015F-8 斜向头部横向摆动**测试（四斜向 sway≥2.5px + 头部变化像素≥250/行均值），13/13通过；coarse 4/4通过；全部脚掌/alpha/镜像相位/2D 接触锚点测试保持通过。

## 2. 摆动频率：1.0 → 1.25 次/秒
- 上一版 E：150px/s、8帧/周期@8fps → 1.0次左右摆/秒、2步/秒、C150、每帧18.75px、单步75px。
- 本版 F：**150px/s 不变**；**8帧/周期@10fps → 1.25次左右摆/秒**（在用户1.2–1.3范围）、**2.5步/秒**；**C=120px**、**每帧15px**、**单步60px**（周期从1.0s→0.8s；步幅比75略小）。
- 生产 profile `F-150-8f-10fps`；上一版 E、D、C、B、A、legacy 全部保留为开发回退；balance 仍150，config fingerprint 不变（`fnv1a64:f915b3af5fda77fc`）；`PlayerMotionTuning` 未变。
- 未录制新 H5/视频（按用户之前“不需要再录制”）；滑步仍因现有美术步幅≈16–17px vs 单步60px 而存在（比75px版略轻），如需无滑步需放宽美术/帧率/速度之一。
- 全量 **120文件/868项**通过、tsc0、validate3/3。
