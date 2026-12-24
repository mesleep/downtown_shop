# TASK-010B 证据索引（四季与昼夜视觉）

- 任务记录：[TASK-010B](../../tasks/TASK-010B.md)；素材说明：[art/README.md](art/README.md)；素材源/清单：`art-source/pixel-v3/`。
- 状态：**H5 实机视觉已补（2026-12-24 19:30 解锁后，Creator 3.8.8 Preview）**；素材/纯解析/渲染接入/自动测试/H5 实图完成；仍待最终评审。以下区分离线预览与真实 H5 截图。

## 1. 已落盘

| 路径 | 内容 |
|---|---|
| `docs/evidence/TASK-010B/previews/*.png`（9 张） | pixel-artist 离线预览副本：`season_patches_x4`、`season_patches_on_floors`、`particles_x4`、`particles_x6`、`overlay_shop_spring`、`overlay_market_summer`、`overlay_old_street_autumn`、`overlay_shop_winter`、`overlay_scenes_seasons`（来源 `art-source/pixel-v3/preview/`，仅预览，游戏 PNG 不含文字） |
| `docs/evidence/TASK-010B/art/README.md` | 11 个素材尺寸/用途/配色/meta/放置建议/417 项 QA 结果（素材子代理实测） |
| `art-source/pixel-v3/manifest.json`、`preview/qa-report.json` | 资产 SHA-256/尺寸/覆盖/预览/场景底图前后哈希；417 checks passed、0 failed；确定性重建字节一致 |
| `assets/resources/art/environment/seasons/` | 4 patches (128×64) + 7 particles + 11 `.png.meta` + `seasons.meta`（手写健康 image/texture/sprite-frame meta，Nearest；**未 Creator 导入验证**） |
| `assets/scripts/presentation/environment/WorldEnvironment.ts`、`EnvironmentVisualView.ts` + metas | 纯解析 + 渲染视图；`GameBootstrap` 接入（读取权威日历季节 / 天气 kind）；`WorldDepthOrder` 装饰层分类兼容 |
| `tests/unit/environment/WorldEnvironment.test.ts`（5）、`tests/integration/environment/EnvironmentWiring.test.ts`（3） | 解析边界/天气叠加/区域预算/确定性；11 素材契约、meta、接入/暂停冻结/无第二天气状态/缺图回退源码契约 |

## 2. 已验证（自动/离线）

- `qa-report.json`：417 项 0 失败；三张底图（scene_shop / scene_market / scene_old_street）未被修改。
- 纯解析：四季节 tint/patch/粒子互异；昼夜相位边界；六天气 overlay/粒子；冬季+降雪雪粒叠加；未知季节/天气/NaN 安全；区域 patch 预算 shop4/market6/oldstreet8/缺省6；纯装饰哈希确定且非游戏 RNG。
- 集成：`GameBootstrap` 从 `session.getDate().seasonId` + `runtime.getCurrentWeather().kind` 生成解析态并调用环境视图；普通帧传 dt，暂停/discard 传 0；销毁清理；环境层 `WorldEnvironmentOverlay` 在 WorldView 之上、HUD 之下；`SeasonDecorationLayer` 在 WorldView 根内背景之后、标签/角色之前（WorldDepthOrder background 层）。
- 缺图：`resources.load` 有限重试后返回 null → 季节 patch 用 Graphics 回退小簇，色罩/粒子仍工作；不阻断玩法。
- 全量：集成后 `80 文件 / 480 项通过`、`typecheck:core` exit 0、`validate:content` 3/3。

## 3. 未完成 / H5 验收步骤（解锁后）

1. 重启 Creator 让新 seasons PNG/meta 导入；检查控制台无 seasons `[PixelArt]`/resources 失败（失败会走回退，需确认素材实际加载）。
2. 新游戏/读档实图：春/夏/秋/冬（可推进日期或临时存档种子）三场景 patch/tint/粒子；dawn/day/dusk/night 四时刻色罩；六天气（尤其 high_heat 热浪、heavy_rain 雨幕、snow）与 HUD/角色/标签可读性。
3. 暂停：粒子/天气视觉冻结；恢复不补算；切场景后重建；与 009F 摇杆/按钮/商品图标/标签层叠加无遮挡冲突。
4. 与 010A 存档：刷新/继续后季节+天气+环境视觉一致；旧 v2 档升级后展示正确。
5. 截图/GIF 补入本目录并回填任务文档，当前**不宣称 H5 通过**。

## 4. 仅美术范围的限制（详见 art/README.md）

- 每季单 patch 变体（flipX/密度/粒子变化）；粒子单帧；shop 室内草地 patch 宜稀疏靠边（运行时预算已设 4）；无前景遮挡层；底图 old_street 自带少量半透明 alpha 未改；`heat_shimmer` 在亮底偏淡。


## 5. 解锁后的 H5 实机证据（2026-12-24 19:30–19:31）

环境：Creator 3.8.8 正常启动项目并导入新 assets/metas → Preview `127.0.0.1:7456`（无缺图告警，季节 patch 真实加载；控制台/截图可见无回退小点被用作主体）→ headless Chrome CDP 9223；`/tmp/visual-capture2.mjs` 在新局/统一服务推进后截图；日志 [h5/capture-log.txt](h5/capture-log.txt)，状态 [h5/info.json](h5/info.json)。

| 文件（`h5/`） | 时间/天气/季节（运行时实际） | 可见结果 |
|---|---|---|
| `01-spring-morning-game.png` | 春 1 日 10:58，自然晴 | 春季绿植/粉花 patch、飘瓣、暖色春 tint |
| `03-spring-dusk-1800.png` | 春 1 日 18:00 | 黄昏暖橙光照（室内整体偏暖暗） |
| `04-spring-night-2130.png` | 春 1 日 21:31 | 夜晚深蓝压暗，店员“收银·下班”、HUD/标签仍可读 |
| `05-spring-dawn-0530.png` | 春 2 日 05:30 | 黎明暖粉光照 |
| `06-weather-high-heat.png` | 春 2 日 10:02，`high_heat`（合法 `applyInfluence` evidence:heat） | 暖橙高温色罩+横向热浪 shimmer、春 patch；HUD 正常 |
| `07-weather-light-rain.png` | 春 2 日，`light_rain`（evidence:lightrain） | 细雨丝、轻蓝灰压暗 |
| `08-weather-heavy-rain.png` | 春 2 日，`heavy_rain`（evidence:heavyrain） | 更密更长雨丝 + 深蓝暴雨压暗，明显强于小雨 |
| `09-weather-snow.png` | 春 2 日，`snow`（evidence:snow） | 雪粒 overlay（非冬季自然雪；仅用于视觉检查） |
| `10-summer-1000.png` | 夏季 1 日（dayIndex28）10:02，自然 `light_rain` + 运行时自然事件“持续高温 剩2天21时” | 夏季浓绿/金花 patch、夏季 tint；HUD 事件横幅与天气叠加共存 |
| `11-autumn-1000.png` | 秋季 1 日（dayIndex56）10:03，自然晴 | 秋季金橙落叶 patch + 暖琥珀 tint |
| `12-winter-1000.png` | 冬季 1 日（dayIndex84）10:01，自然 `cloudy` | 冬季雪堆/枯枝 patch + 冷蓝 tint；多云压暗 |

- **六种天气全部在实际 H5 中被读取并驱动视觉**：sunny（01/11）、cloudy（12）、light_rain（07/10）、heavy_rain（08）、high_heat（06）、snow（09）；四季与四时刻均截图。
- 推进方式：统一服务（session/worldEvents/weather/syncEventWeatherInfluences/customer/consultation/employee/checkout/finance）一次推进到目标分钟，非只改显示时间；夜晚店员状态与事件横幅自然出现；无存档写入测试用数据；季节推进后正常运行。
- `EnvironmentVisualView` 真实加载 pixel-v3 patch（非 Graphics 回退）；`WorldEnvironmentOverlay` 节点存在（info `overlayNode:true`）；Spring/Summer/Autumn/Winter、dusk/night/dawn、rain/snow/high_heat 与截图对应。
- **未完成**：未做 H5 手动存档→刷新→恢复（天气/季节/视觉一致性）的专项复验（Node 测试已覆盖存档 v3/迁移）；未测高楼/移动端分辨率与微信真机；`heat_shimmer` 在亮木底较淡、`snow` 雪粒较稀（已登记为已知视觉限制）。

### 5.1 H5 存档→刷新→继续（2026-12-24 19:33）

- `h5/save-reload-continue-log.txt`、`h5/save-reload-continue-script.mjs`、`h5/13-save-reload-continue-winter.png`：冬季 day84 自然 `snow` 时调用 `GameBootstrap.autoSaveIfSafe(true)`（真实 SaveSlotStore）→ `tryLoad()` 成功且 weather section 完整（lastProcessedMinute 122163、windowSequence 387）→ `Page.reload(ignoreCache:true)` → 开始菜单真实点击“继续游戏” → 时间 day84 1203→1206 实时继续、当前天气仍 `snow`、预报按新分钟重算；20:34 截图仍为 winter + snow。**H5 v3 天气存档往返已实测**。
- 尚未 H5 实测：手动 UI “存档→立即保存”确认覆盖流程、旧 v1/v2 H5 夹具迁移、暂停冻结专项；Node 自动化已覆盖。
