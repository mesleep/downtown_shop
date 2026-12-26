> **REJECTED（2026-12-26 18:18）**：GPT 6.2 Sol 极高裁定本目录的独立头摆方案不通过；TASK-015F-9 已完整撤回，详见 [TASK-015F-9](../../tasks/TASK-015F-9.md) 与 [architect-reply-015f9.md](../UI-FOLLOWUP-17-2026-12-26-diag-head-detach/architect-reply-015f9.md)。本目录仅作历史证据，`build_diag_head_sway.py` 已废弃勿运行。

# UI-FOLLOWUP-16 — 斜向头部摆动修复 + 频率1.25次/秒（TASK-015F-8）

> 状态（2026-12-26 11:15）：已直接改完，**不录制新视频/2D证据**（遵循用户之前“不需要再录制”）。预览已刷新到新构建可直接试。
> 用户：斜向移动时只有身子动、头部没有自然摆动，请修复；频率从1秒一次稍微加快到1.2–1.3次左右。

## 1. 头部摆动修复（仅斜向四列，现有美术局部）
- 源斜向列 `up_right(col5)`、`down_right(col7)` 的走帧头部几乎静帧；镜像列 `down_left(col1)`、`up_left(col3)` 同样。
- 对 col5/col7 的 rows1..8：把头部区域 **y<34** 按 8 帧横向摆动 `dx=[0,+1,+2,+1,0,-1,-2,-1]`（dy=0；y≥34 领口/肩线以下不动，无接缝）；**不动身体/腿脚/靴/脚掌锚点/正左右背四列**。
- 按 015F-3 原规则重建镜像：col1=mirror(col7)+偏移4；col3=mirror(col5)+偏移4；重新生成 coarse（staging+runtime 同步，manifest/QA hash 更新）。
- 量化：
  | 列 | 修复前 头部(y<32)差异px/行均值 | 修复后 | 头部质心X摆幅 修复后 |
  |---|---:|---:|---:|
  | down_left | 113 | **337** | **4.35px** |
  | down_right | 113 | **337** | **4.35px** |
  | up_left | 252 | **302** | **3.42px** |
  | up_right | 252 | **302** | **3.42px** |
  （对照：左/右358、正面400；修复后四斜向头部随步左右摆动；“背面”列本次未在用户点名范围，未改动。）
- 复现脚本：`h5/build_diag_head_sway.py`；对比图：`attachments/015f8-headsway-down_right-before-after.jpg`、`015f8-headsway-up_right-before-after.jpg`、`015f8-8dir-headsway-sheet-x2.jpg`。
- 测试：`CharacterAnimationSheets` 新增 **TASK-015F-8 斜向头部横向摆动**（四斜向头部质心X摆幅≥2.5px、头部变化px均值≥250），13/13通过；coarse 4/4；全身/接触/alpha/镜像测试全过。

## 2. 频率 1.0→1.25 次/秒（速度不变150）
| 项目 | 上一版 E | **本版 F** |
|---|---:|---:|
| 移动速度 | 150px/s | **150px/s（不变）** |
| 动画帧率 / 周期帧数 | 8fps / 8帧 | **10fps / 8帧** |
| 完整左右摆频率 | 1.0次/秒 | **1.25次/秒**（0.8s/周期） |
| 步频 | 2步/秒 | **2.5步/秒** |
| 周期 C / 单步 | 150 / 75px | **120 / 60px** |
| 每帧位移 | 18.75px | **15px** |

- `PLAYER_GAIT_PRODUCTION_PROFILE = F-150-8f-10fps`；上一版 E 及 D/C/B/A/legacy 保留开发回退；balance 仍150，fingerprint 不变 `fnv1a64:f915b3af5fda77fc`。
- 未录制 H5/视频/2D证据。滑步仍在（单步60px vs 现有美术≈16–17px），比75px版略轻；要无滑步需放宽美术/帧率/速度之一。
- 全量 **120文件/868项**通过、tsc0、validate3/3。
