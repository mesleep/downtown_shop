# UI-FOLLOWUP-9 — TASK-015H 修复前后 H5 对照（动画时钟/运动子步解耦 + 固定步渲染插值）

来源：[GPT 架构师 20:52 诊断/授权](../UI-FOLLOWUP-8-2026-12-25-motion-video/architect-reply-2052.md) → [TASK-015H](../../tasks/TASK-015H.md)。
**只修代码；不换素材、不改速度/参数、不新增玩法、不 push。** 修复前基线 = `1b44c88`（录制时 HEAD 为仅文档的 `420e117`，业务代码未变）；修复后 = 本目录所对应 TASK-015H 代码提交（见 git log）。

## 交付物（`attachments/`）
| 文件 | 说明 | 大小 / sha256（前16位） |
|---|---|---|
| `015h-before-after-side-by-side.mp4` | **并排对照主片**：左 BEFORE / 右 AFTER；24.72s、1280×408、60fps、H.264；同图集/同地图/同速度/同输入 | 27,412,115 B / `7e3ebdb2cce738a0` |
| `015h-before.mp4` | BEFORE 全画面：24.7s、1280×720、60fps | 24,928,027 B / `6ec59ca655994e3f` |
| `015h-after.mp4` | AFTER 全画面：24.68s、1280×720、60fps | 24,920,854 B / `780daf2fbb2c20c9` |
| `015h-before-after-contact-sheet.jpg` | 8 组同刻 BEFORE/AFTER 关键帧对照（固定镜头 1.0s/2.9s、八方向右/左、反向中、连续转弯、长距离跟随、NPC 同屏） | 1.67 MB |

- 原图集未改；仍为 `attachments`（见 UI-FOLLOWUP-8）的 `player-sheet-coarse-current.png`（sha256 `01c11a19…`）。
- 原始抓帧在 `/tmp/motionvid-015h/{before,after}/frames/`（约 2.6GB，不入库）；`h5/{before,after}-manifest.json` 记录每帧 timestamp、事件时间、起止位置/相机/输入。
- 成片由 `h5/build_comparison.py` 从原始抓帧按 timestamp 重采样到恒定 60fps 后合成；编码 `h5/encode_video.swift`（H.264，60fps）。

## 两段录像的共同条件
- 同一脚本 `h5/record-comparison.mjs`；同一输入序列；同一地图/位置/速度/图集/相机；仅代码版本不同。
- 录屏：Cocos Creator 3.8.8 H5 预览 + Chrome CDP `Page.startScreencast`（JPEG q92, 1280×720 页面）；`before` 用 fresh Chrome 9502，`after` 用 fresh Chrome 9503；均 `errors=[]`。
- 12 个 take、约 24.7s（按架构师“约 15–25s 清晰对照即可”，未重复 45s 完整诊断片）：

| 时间（约） | 段 | 内容 | 镜头 |
|---|---|---|---|
| 0.0–3.8s | ① 固定镜头连续右移 3.0s | 老街 (900,720) 长直道；按住右 3.0s → 松开 0.35s；**镜头冻结（诊断）** | fixed |
| 3.8–12.1s | ② 八方向 | 空旷点 (1536,1264)，右→右上→上→左上→左→左下→下→右下；每方向按住 0.5s → 松开；每个方向回同一起点 | fixed（诊断冻结） |
| 12.1–16.4s | ③ 起步/停止/反向/连续转弯 | 右 0.6s→停 0.3s→右 0.45s→立即反向左 0.65s→停 0.25s→八方向连续转弯（每段 140ms）→松开 | fixed（诊断冻结） |
| 16.4–20.0s | ④ 老街长距离镜头跟随 | 同 (900,720)：向右 2.8s → 松开 0.35s；**镜头 follow** | follow |
| 20.0–24.7s | ⑤ 主角 vs 顾客同屏（店内） | 真实备货 10 商品×10 件 → 真实等待约 17s 顾客到店 → 主角真实键盘行走（右/停/左/停/上/停/下/停/右/停/左/停）；蓝发为顾客，收银台后为店员 | follow（店内居中） |

- 诊断设置（两段一致，不改源码）：固定镜头段临时冻结 `cameraController.update`（正常玩法中玩家移动会自动回 follow）；位置传送仅用于把各段摆到同一起点；§⑤ 备货走 `ShopUiController` 真实入口、顾客真实等待到店；动作全为真实键盘 WASD。
- **诚实限制**：`before` 的 §⑤ 抓帧 56.83fps（其余 60.0）；`after` 的 §②-3 59.02fps（其余约 60）；帧率差异来自实时抓帧，不是行为差异。两段输入/速度/位置相同，但实际 rAF 时序会让起止位置差 ≤1 个子步（≤3.2px，如固定右移 before 1472.18 vs after 1475.38）；不是参数改动。`after` 记录于代码改动后、文档/提交前；`before` 记录于改代码前。
- 未在真实 120/144Hz 设备录屏；H02/H03 由 Node 模拟（60Hz 模拟 + 120/144Hz 渲染）。

## 修复后 H5 trace（`h5/trace-015h-after.json`、`trace-015h-summary.json`）
真实 H5 60Hz 循环，CDP 高频采样（~7ms；采样快于帧率，按连续相同状态去重后统计）：
| 指标 | 固定镜头 3s | 跟随 2.5s |
|---|---|---|
| 原始采样 / 去重状态 | 436 / 209 | 380 / 156 |
| 子步集合 | {0,1,2} | {0,1,2} |
| `substeps=0` 且速度>0 的状态 | 36 | 8 |
| 其中误判 idle（animationMoving=false 或 frame=-1） | **0** | **0** |
| 速度>1 而 animationMoving=false | **0** | **0** |
| 去重后 render 每状态位移 min/max | 0.0062 / 3.3984 px | 0.424 / 3.3984 px |
| 连续零 render 位移最大次数 | **0** | **0** |
| 权威位置 vs render 最大滞后 | 3.2 px（≤1 子步） | 3.2 px |
| 相机中心 | 900→900（固定） | 900→1314.61（跟随；移动 414.61） |
- 对照：修复前旧 trace（不同脚本/采样频率，仅辅助）：`trace-015a-keyboard.json` 1/1 个零子步+速度非零状态误判 idle；`trace-015a-reversal.json` 2/2；`joystick-015e.json` 11/11。主证据仍是同脚本 before/after 录屏 + Node H01–H12。
- 另：固定镜头 3s 的 after trace 从 (900,720) 起，未撞墙；原始 44.9s 诊断片 §1 的 open 点 (1536,1264) 3s 会撞右边界，所以 trace 改用与对照录像相同的 (900,720)。

## 自动化（TASK-015H）
- 新 `tests/unit/world/PlayerAnimationClock.test.ts`：13 项（H01 核心回归 + 控制器交替 1/0/2 契约 + H02 120Hz + H03 144Hz + H04 不规则 + H05 八方向 + H06 反向 + H07 摇杆慢速 + H08 松开→idle + H09 撞墙 blocked + H10 渲染插值 + H11 镜头同源+接线断言 + H12 传送/暂停）。
- 既有 `CharacterAnimationController.test.ts` / `PlayerMotion.test.ts` / `WorldNavigation.test.ts` / `CameraRig.test.ts` 等未删、全部保持通过。
- 结果见 [TASK-015H](../../tasks/TASK-015H.md)（全量 `118 文件 / 841 项`、`tsc core 0`、`validate:content 3/3`）。

## 复现命令
```bash
# 1) 录制（before/after 各一次；需 Creator H5 7456 对应版本代码 + fresh Chrome）
PHASE=before CDP_PORT=9502 node h5/record-comparison.mjs
PHASE=after  CDP_PORT=9503 node h5/record-comparison.mjs
# 2) 合成 + 联系表
python h5/build_comparison.py
# 3) 编码（swiftc -O h5/encode_video.swift -o /tmp/vidtest/encode）
/tmp/vidtest/encode /tmp/motionvid-015h/final/before 60 attachments/015h-before.mp4 9000000
/tmp/vidtest/encode /tmp/motionvid-015h/final/after 60 attachments/015h-after.mp4 9000000
/tmp/vidtest/encode /tmp/motionvid-015h/final/side 60 attachments/015h-before-after-side-by-side.mp4 10000000
# 4) after trace（fresh Chrome 9503）
CDP_PORT=9503 node h5/trace-015h-after.mjs
```
- 本目录新增脚本/JSON/视频；未修改 `assets/` 下任何素材或源码之外的资源；未改 `settings/`；未 push。

## 待用户确认
- H5 对照可看：先看 `015h-before-after-side-by-side.mp4`（或联系表）→ 重点观察 0–4s 固定镜头右移中是否还有“突然切站立帧”的抽搐；再试玩确认。
- 架构师明确“由制作者亲自试玩确认”；本文件只记录实现/自动化/H5 对照，不宣称最终验收。
