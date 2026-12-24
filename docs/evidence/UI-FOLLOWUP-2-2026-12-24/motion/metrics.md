# 2026-12-24 23:12–23:18 H5 实测（默认 coarse，1280×720，headless Chrome 60fps，CDP rAF 逐帧）

## 录制文件
- `customers-walk.gif` / `customers-contact-sheet.png`：08:47–08:53 顾客行走（2 名）；默认 coarse；未动玩家。
- `player-walk.gif` / `player-contact-sheet.png`：玩家 A 向左 0.72s（x480→342.4），停 0.16s，D 向右 0.72s（x342.4→476.8）；相机在店内固定。
- `checkout-progress.gif` / `progress-counter-crops.png` / `progress-curve.png`：员工收银active 568→580 分钟（¥3.00? total=300? 注：本次 total=300 cents；HUD) 记录 3.4s；实际记录窗口进度0→0.5。
- 原始逐帧 trace：`trace-A-customers.json`、`trace-B-player.json`、`trace-C-progress.json`、`frame-meta.json`。

## 逐帧数值（unique timestamp，60.0fps）
### 顾客（customer_000002 walking_to_browse；customer_000001 leaving）
- 常规速度：**102.4 px/s**（1.70–1.72 px/帧）；无整帧瞬移。
- 每 625ms 逻辑 tick 到达目标时会有 **1 帧半速**（0.85px，≈51px/s）；随后立刻继续。
- **拐角/短段停顿**：customer_000002 在 t=1.983s 到达逻辑中间点 (534,330)，t=2.0–2.05s 共 **5 帧(83ms) 完全静止**（仍 walking_to_browse），t=2.067s 才收到下一 minute 目标继续走。→ 视觉“卡一下/一顿一顿”。原因：线性 glide 追上当前逻辑目标后只能等下一 625ms tick 的新目标；若该段从中间抵达就会静止。
- 动画：4 行走行(row1..4)每 **~117–133ms** 换一帧（≈7.5–8.5fps）；状态从 walking→browsing 时切 idle。
- leave 顾客无停顿；动画帧同上。

### 玩家（KeyA/KeyD）
- 移动速度 **192.0 px/s**，每帧 3.19–3.23px；开始/停止响应同帧；无位置停顿/瞬移。
- 行走动画 4 帧每 **~133ms** 换帧（7.5fps），idle 切回 row0；方向列正确（左=col2, 右=col6）。
- 相机 root 在店内固定（x=-480,y=-336.5），玩家屏幕位移=世界位移。
- 待 GPT 看视频判断：是否动画帧率/步态与滑行速度不匹配导致“滑步/僵硬”，或只是顾客拐角停顿/粗像素观感。

### 收银进度（CheckoutProgressAnimation，当前实现）
- target = progressBps/10000，**每625ms跳一次 +0.0833**（本次 total=12 game minutes）。
- displayed（当前 view）：每次 target 跳变后约 **12帧(0.20s) 快速缓动填满**，随后约 **18–19帧(0.30s) 完全静止**；每 625ms 重复一次。
- 实测 3.3s 中 busy 帧：movingFrames=57，stagnantFrames=141（81% 静止）；target jumps at 0.18/0.80/1.42/2.05/2.67/3.30s。
- 曲线见 `progress-curve.png`：明显阶梯；这就是用户“一跳一跳”的原因。
- 建议方向（待架构师确认）：presentation 用真实帧时间做连续进度：`effectiveMinute = view.currentMinute + fractionalMilliseconds / realMsPerGameMinute`（或等价的会话相位），`continuousProgress = clamp((effectiveMinute - active.startedAtMinute)/(active.completesAtMinute - active.startedAtMinute),0,1)`；玩家/员工收银、暂停/恢复、跨日、读档、场景切换、总时长0保护；不改领域/存档（fractionalMilliseconds 已存在于 GameBootstrap）。这样 0→100% 在 12 游戏分钟(7.5s) 内线性平滑，≥80%转金，完成满条保持/flash，不跳步。
