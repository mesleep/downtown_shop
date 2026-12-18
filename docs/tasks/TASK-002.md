# TASK-002 — 统一游戏时钟、游戏会话与确定性随机系统

| 字段 | 内容 |
|---|---|
| 任务 ID | TASK-002 |
| 状态 | **DONE**（实施、独立检查、H5 与微信开发者工具模拟器验证完成；2026-12-17 项目架构师审查通过并接受，随后另行授权 TASK-003） |
| 日期 | 2026-12-17（Asia/Hong_Kong） |
| 前置 | TASK-001A/B/C；架构师已在“游戏开发入门建议”对话中正式验收 B/C，M0 完成；真机测试保留为后续待办 |
| 授权来源 | 用户要求与项目架构师确认下一步；架构师正式下发 TASK-002。当前授权范围仅为 TASK-002，完成后回传审查，不自动进入 TASK-003 |

## 1. 目标与实际范围

建立独立于 Cocos 引擎的纯 TypeScript 运行基础：统一游戏时钟、统一日历、多令牌暂停、后台生命周期防离线推进、确定性随机数、游戏会话与基础快照，以及真实 Cocos 3.8.8 最小接入和临时调试 HUD；同时修复 TASK-001B 的 Canvas/Label 结构债。

未开发：角色移动/碰撞、经营/库存/收银、NPC 日程、实际天气生成、通用 ECS/事件总线、完整存档、后端、新第三方依赖；未上传/发布。

## 2. 实际变更文件与模块结构

```text
assets/scripts/
├── domain/
│   ├── time/
│   │   ├── GameTime.ts              # GameTime、copyGameTime
│   │   ├── GameCalendar.ts          # CalendarConfig/Date、SeasonId、默认配置、校验与推导
│   │   ├── PauseTokens.ts           # PauseController、PauseTokens、PauseError
│   │   └── WorldClock.ts            # 时钟推进、毫秒余量、跨日/跨季、TimeSpeed
│   └── random/
│       └── DeterministicRandom.ts   # RandomState、xorshift32-v1、seed/状态校验
├── application/session/
│   ├── SessionSnapshot.ts           # sessionFormatVersion 1、SessionConfig、SessionSnapshot
│   └── GameSession.ts               # 新会话/恢复、时钟/日历/RNG/暂停协调、快照
├── presentation/debug/
│   └── ClockDebugView.ts            # Cocos 只读 HUD 与暂停按钮（运行时子节点）
└── bootstrap/
    └── GameBootstrap.ts             # 唯一帧驱动器、生命周期、输入与 HUD 装配
```

- Cocos Editor 自动为上述脚本/目录生成并维护了相邻 `.meta`；未手写或伪造 `.meta`、`.scene`。
- `assets/scene.scene` 在 Editor 中更新：Canvas 的 `cc.Label` 已移除；新增独立 `TitleLabel` 子节点（Label 文本 `小城有间店 — Development Build`、fontSize 40、y=205）；Canvas 上挂载 `GameBootstrap`（脚本 uuid `4e4053fc-4ab4-42ee-ab3c-104249de0eb5`）。Editor 保存后场景标题无 `*`。
- 自动化测试新增：`tests/unit/time/GameCalendar.test.ts`、`tests/unit/time/WorldClock.test.ts`、`tests/unit/random/DeterministicRandom.test.ts`、`tests/unit/session/GameSession.test.ts`、`tests/unit/architecture/coreIndependence.test.ts`。
- 更新：`tests/unit/initialization.test.ts`（真实层级/启动组件断言、允许 DATA_SCHEMA 随任务演进）、`tests/fixtures/initialization-manifest.json`、`docs/ROADMAP.md`、`docs/DECISIONS.md`（ADR-008～011）、`docs/DATA_SCHEMA.md`（会话快照 v1）、`docs/tasks/TASK-001B/C.md`（架构师验收 DONE）、`README.md`。
- 未新增 npm 依赖，未改 `package.json`/`package-lock.json` 依赖；未改引擎版本/UUID。

## 3. 最终公开接口与设计决策

### 3.1 时间/日历（纯 TS）

- `GameTime = { readonly dayIndex: number; readonly minuteOfDay: number }`；默认新档 `{dayIndex:0, minuteOfDay:480}`（第 1 天 08:00）。
- `GameCalendar`：默认 `minutesPerDay=1440`、`daysPerSeason=28`、`seasonsPerYear=4`、`seasonOrder=['spring','summer','autumn','winter']`；`getDate(time)` 返回 `{year, seasonId, dayOfSeason, hour, minute}`，用户-facing `year/dayOfSeason` 从 1 开始；季节/年不单独存状态，完全从时间推导。支持经 `parseCalendarConfig` 校验的自定义配置。
- `WorldClock`：`getTime()`、`advanceRealTime(ms)`、`advanceGameMinutes(minutes)`、`isPaused()`、`getAccumulatedMilliseconds()`、`getTimeSpeed()`、`acquirePause(reason)`、`releasePause(token)`、`getPauseCount()`。
- `ClockAdvanceResult = {from,to,elapsedGameMinutes,crossedDays,crossedSeasons}`；from/to 为独立副本。`crossedDays` 是跨过的午夜数，`crossedSeasons` 是跨过的季边界数；多日推进由一次绝对分钟计算保留真实边界，不丢信息。
- 默认 `DEFAULT_TIME_SPEED = {realMillisecondsPerGameMinute:625}`；`parseTimeSpeed` 要求正安全整数。毫秒余量使用整数 `0..msPerMinute-1`；`advanceGameMinutes` 不改变余量。
- 非法输入（负数、NaN、Infinity、非整数、非安全整数、目标溢出、非法配置/时间）抛带错误码的 `ClockError`/`CalendarError`/`PauseError`，先校验/计算再提交，不改变状态。

### 3.2 暂停与生命周期

- `PauseTokens` 使用 `Map<token, reason>`；每个 `acquirePause(reason)` 返回唯一令牌，`isPaused` 仅在活动令牌数为 0 时 false；释放未知/已释放令牌是幂等无操作，不影响其他令牌。
- 暂停时 `advanceRealTime` 返回零推进结果，不累积现实时间，保留暂停前已有的毫秒余量；`advanceGameMinutes` 抛 `CLOCK_PAUSED`。显式推进的 0 值仍校验参数，暂停时拒绝。
- 快照不保存暂停令牌，恢复会话默认未暂停；后台令牌只存在运行期。
- `GameBootstrap` 用安装版 3.8.8 声明中存在的 `Game.EVENT_HIDE/Game.EVENT_SHOW`：隐藏时获取 `app-background` 令牌、清零帧小数余量并标记丢弃下一帧；显示时释放该令牌并丢弃恢复后的首帧 delta。`update(deltaTime)` 只在未暂停时把秒换算成整数毫秒，保留小于 1ms 的小数余量供下一帧合并；Cocos Component 内不计算游戏分钟/日历/随机。
- 静态活动实例保护确保同一运行只存在一个 `GameBootstrap` 驱动器；重复组件不创建会话、不注册监听、不推进时钟。

### 3.3 确定性随机（纯 TS）

- `xorshift32-v1`：32 位无符号状态，移位 13/17/5；`RandomState = {algorithm:'xorshift32-v1', state:number}`；`XorShift32Random.fromSeed(seed)`、`fromSnapshot(snapshot)`、`nextUint32()`、`nextFloat()`、`snapshot()`。
- 拒绝零种子（`ZERO_SEED`）、非 0..0xFFFFFFFF 整数种子（`INVALID_SEED`）、零/越界/非整数状态（`INVALID_RANDOM_STATE`）、未知算法（`UNSUPPORTED_RANDOM_ALGORITHM`）。恢复状态不重播种；读取快照、查询算法、调试渲染不消耗序列。
- 固定测试向量（`nextUint32` 前 8 项）：
  - seed `1` → `[270369, 67634689, 2647435461, 307599695, 2398689233, 745495504, 632435482, 435756210]`
  - seed `0x12345678` → `[2274908837, 358294691, 1210119364, 2176035992, 1882851208, 698933837, 2311737117, 3306712617]`
- `nextFloat = nextUint32 / 4294967296`，范围 `[0,1)`。

### 3.4 GameSession 与会话快照

- `GameSession.createNew(options?)`：options 支持 `calendarConfig`、`timeSpeed`、`initialTime`、`randomSeed`；默认随机种子 `0x9e3779b9`，默认从第 1 天 08:00 开始。
- `GameSession.restore(snapshot: unknown)`：校验并重建新会话，返回的会话不受输入快照后续修改影响。
- 查询/命令：`getTime()`、`getDate()`、`getConfig()`、`getSnapshot()`、`advanceRealTime()`、`advanceGameMinutes()`、`acquirePause()`、`releasePause()`、`isPaused()`、`getPauseCount()`、`nextRandomUint32()`、`nextRandomFloat()`、`getRandomAlgorithm()`。
- `SessionSnapshot` v1 含 `sessionFormatVersion`、`config.calendar`、`config.timeSpeed`、`clock.time`、`clock.accumulatedMilliseconds`、`random`；**自描述配置**，恢复完全按快照配置，不依赖当前默认值，避免配置改变导致快照含义漂移。完整 JSON 示例见 `docs/DATA_SCHEMA.md` 8.1。
- 无效/缺字段/越界快照抛 `SessionError`：未知版本为 `UNSUPPORTED_SESSION_FORMAT_VERSION`，结构/范围/核心校验失败统一为 `INVALID_SESSION_SNAPSHOT`。快照/配置/查询返回的新对象或数组与内部隔离。
- 会话快照不是完整游戏存档；不读写文件/平台存储/网络，不做完整迁移（留 TASK-012）。

## 4. 自动化测试验收（实际执行）

| 编号 | 覆盖内容 | 实际测试位置/结果 |
|---|---|---|
| T01 | 初始化时间第1天08:00 | WorldClock / GameSession 测试，通过 |
| T02 | 625ms 推进1游戏分钟 | WorldClock 测试，通过 |
| T03 | 多次短时间累积与余量 | WorldClock（1000ms→余375；+250ms→再1分钟），通过 |
| T04 | 分段与一次推进同总时长等价 | WorldClock 2880 分钟分段，通过 |
| T05 | 23:59 跨天 | WorldClock，通过 |
| T06 | 春季最后一天跨季 | WorldClock + GameCalendar，通过 |
| T07 | 冬季最后一天跨年 | WorldClock + GameCalendar，通过 |
| T08 | 一次推进多日，跨日/跨季计数正确 | WorldClock 推进229天，通过 |
| T09 | 暂停期间现实时间不推进/不累积 | WorldClock 与 GameSession，通过 |
| T10 | 多暂停令牌，部分释放仍暂停 | WorldClock / GameSession，通过 |
| T11 | 后台/恢复不补算 | WorldClock 纯逻辑 + H5 窗口最小化实测，通过 |
| T12 | 同一种子 RNG 序列相同 | DeterministicRandom，通过 |
| T13 | 不同种子产生不同序列 | DeterministicRandom，通过 |
| T14 | 保存并恢复 RNG 后续序列相同 | DeterministicRandom，通过 |
| T15 | 会话快照 JSON 往返时间/RNG一致 | GameSession，通过 |
| T16 | 无效快照明确拒绝 | GameSession 多字段变异，通过 |
| T17 | 外部修改快照/查询不影响内部 | GameSession，通过 |
| T18 | 非法时间/RNG输入拒绝且不改状态 | WorldClock/GameSession/Random，通过 |
| T19 | 自定义速度与日历 | GameCalendar/WorldClock/GameSession（含恢复），通过 |
| T20 | 核心模块无 Cocos/微信依赖 | architecture/coreIndependence.test.ts 静态扫描，通过 |

实际命令（2026-12-17，项目根）：

- `npm.cmd run typecheck:core` → 退出码 **0**。
- `npm.cmd run test:core` → 退出码 **0**，**6 个测试文件、48/48 用例通过**（包含初始化结构测试 9 项、新时间/随机/会话/独立性测试等；固定向量测试已钉住）。

## 5. 实际 Cocos H5 验证（通过）

- Editor 中已实际加载/编译全部脚本，控制台 0 errors；保存后的场景为 Canvas→Camera、TitleLabel 子节点，Canvas 上挂 GameBootstrap。
- 点击 Browser 预览，Chrome `http://localhost:7456` 渲染黑底调试 HUD：标题 `小城有间店 — Development Build`；`第 1 年 · 春季第 1 天`；时间、`Running/Paused`、`RNG: xorshift32-v1`、`1 min = 625 ms`、提示文字与 `暂停（空格）/恢复（空格）`按钮；HUD 显示 60 FPS，Draw call 9。
- 正常推进实测：08:40→09:05（约25s现实，按默认625ms/游戏分钟对应约40游戏分钟，实际观察符合持续递增），随后运行至09:31。
- 暂停实测：点击 HUD 按钮后显示 **09:31 / Paused / 恢复（空格）**；再等待 2.5s 仍为 **09:31 / Paused**，时间冻结。
- 恢复实测：再次点击后显示 **09:36 / Running / 暂停（空格）**，2.6s 后时间继续推进。
- 后台生命周期实测：用 Win32 最小化 Chrome 6 秒并恢复；PowerShell `PrintWindow` 捕获前后（实际墙钟 7621ms）HUD 从 **12:57 Running → 12:59 Running**，只增加约2游戏分钟（正常7.6s约12游戏分钟），未补算后台跨度。
- 未把 H5 60 FPS 外推到微信/真机。

## 6. 实际微信小游戏构建与模拟器验证（通过）

- Cocos Creator 3.8.8 Build 历史中，WeChat Mini Game（wechatgame）**2026-12-17 20:15:08 success**；`build/wechatgame/game.json` 仍为 `"deviceOrientation":"landscapeRight"`；构建产物约 3.08 MB、31 文件。
- 构建生成的 `assets/main/index.js` 含 `GameBootstrap`/`ClockDebugView`/`xorshift32-v1`；`assets/main/import/92/92fb6728-757a-4af1-8e2b-8e00f7dd19d3.json` 含标题与 `4e405P8SrRC7qs8EEJJ3g61` 组件类型；Canvas 上的启动组件与 Editor 脚本一致。
- Creator Rebuild 会把已忽略的 `build/wechatgame/project.config.json` 重置为默认 `widelyUsed` 与 `wx6ac3f5090a6b99c5`；本次仅在忽略副本重设 `libVersion:"3.15.3"`、官方测试号 `wx7cd3c41341aab1e9`，未写入跟踪源码/文档配置。
- 首次在 DevTools 重编译时遇到 `Error 3817 ... Arguments: Canvas, 3`（脚本组件被移除、HUD 未出现）；检查发现构建场景/脚本类注册匹配，判定为 DevTools 项目编译缓存仍使用旧脚本包。**清除该项目专属编译缓存目录（`WeappCompileCache/d42666d1...`）并重启 DevTools 后**，同一构建无需修改业务代码即正常显示；不是 TASK-002 代码错误。
- 最终微信开发者工具 Stable 2.02.2612010 小游戏模拟器：横屏黑底显示完整 HUD（标题、`第 1 年 · 春季第 1 天`、时间、`Running`、`RNG: xorshift32-v1`、`1 min = 625 ms`、提示、`暂停（空格）`按钮）。实测 08:32→09:03 推进；点击按钮后 **10:05 / Paused / 恢复（空格）** 冻结至少 2.5s；再次点击（激活窗口后）→ **10:08 / Running** 继续推进。调试器底部 0 个红色 error；显示 1 条 warning（此前已知为非阻塞的 `gamecaches/checklist.json` 读取提示，场景运行正常），3 条隐藏日志；未声称 0 warnings。
- 模拟器在清理缓存后重编译运行；真机运行/性能/安全区/横竖屏切换仍未验证。未上传、未审核、未发布。

## 7. 遗留问题、技术债与未验证

- **Canvas 序列化尺寸历史值**：Editor 中 Canvas 的 UITransform 内容尺寸仍为 `597.96875×50.4`（Inspector 锁定；TASK-002 时 H5/微信模拟器布局正常）。Label 已移出 Canvas，新的 Label 不再改变 Canvas 尺寸；此显示债已记录 ADR-011。架构师在验收中要求下一任务继续修复，TASK-003 已改为在运行时按 `view.getVisibleSize()` 对齐 Canvas 与响应式 HUD/镜头，见 `TASK-003.md` 与 ADR-014。
- **DevTools 缓存**：本次清理的是本项目生成的编译缓存，不改源码；重新构建/升级工具后若再次出现 3817 应优先清理项目编译缓存并核对构建与 `_RF` 类型 ID。未把缓存目录或测试号写入跟踪文件。
- **真机/性能**：真机、微信模拟器/真机 FPS、内存、安全区、横竖屏切换未验证；H5 的 60 FPS 仅桌面浏览器调试 HUD 读数。
- **快照边界**：仅会话级基础快照 v1，不是完整存档，不负责经营/人物/任务状态和迁移；TASK-012 再扩展。
- **未提交**：B/C 已由架构师验收但用户尚未授权 commit/push；TASK-002 修改也未提交。生成物 `build/`、`library/`、`temp/`、`profiles/`、`node_modules/`、`*.key`、`project.private.config.json` 未跟踪。

## 8. 人工验收步骤

1. 用 Cocos Creator 3.8.8 打开 `D:\aiworkplace\gamedev\town-shop\assets\scene.scene`，确认层级为 Canvas→Camera、TitleLabel，Canvas 上挂 GameBootstrap；`TitleLabel.string` 为 `小城有间店 — Development Build`。
2. 点击 Browser 预览，在 `http://localhost:7456` 观察 HUD：时间持续从 08:00 增加；点击“暂停（空格）”或按空格变 Paused 且时间冻结；再点击/按空格变 Running 继续；切到后台再回来不补算。
3. 运行 `npm.cmd run typecheck:core` 和 `npm.cmd run test:core`，应为退出码 0、48/48 通过。
4. 如复验微信：Creator Rebuild 后按 README 重设基础库 3.15.3/官方测试号；若遇旧脚本缓存 3817，清除该项目的 DevTools 编译缓存并重启；预期横屏 HUD、可暂停/恢复。
5. 审阅 `docs/tasks/TASK-002.md`、DECISIONS ADR-008～011 与暂存/工作区差异，由架构师审查后决定是否接受、是否提交。

## 9. 待确认问题与 Git 状态

- **架构师验收**：2026-12-17 项目架构师在“游戏开发入门建议”对话中回复审查通过并接受 TASK-002 为 **DONE**；其结论基于工程代理提交的报告（架构师说明尚未直接审阅本地源码）。Canvas 尺寸问题被纳入下一任务修复；真机/性能/安全区继续留作后续待办。架构师随后正式下发并授权 TASK-003，本记录不把 TASK-003 的成果计入 TASK-002。
- **待用户确认**：是否授权 Git 提交以及提交信息。当前仅有 TASK-001A 首次提交 `926a2e1`；TASK-001B/C 的暂存内容已保留，TASK-002 的修改保留在工作区并随后一并暂存供审阅，**无新提交、无 push**。

## 10. 下一步建议

TASK-002 已验收 DONE。后续 TASK-003 已获单独授权并实施，记录见 `docs/tasks/TASK-003.md`；等待架构师审查 TASK-003，完成后由架构师决定是否进入 TASK-004。不自动开始 TASK-004。
