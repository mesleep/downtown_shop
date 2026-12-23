# TASK-010B 证据索引（四季与昼夜视觉）

- 任务记录：[TASK-010B](../../tasks/TASK-010B.md)；素材说明：[art/README.md](art/README.md)；素材源/清单：`art-source/pixel-v3/`。
- 状态：**IMPLEMENTED_PENDING_H5_REVIEW**。素材/纯解析/渲染接入/自动测试完成；**H5 与 Creator 实际导入截图未完成**（2026-12-24 00:00 起 macOS 桌面锁屏，禁止桌面 UI/禁用 Creator 运行）。以下只列已落盘真实产物，不把离线预览当作 H5 截图。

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
