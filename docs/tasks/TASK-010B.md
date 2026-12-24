# TASK-010B 四季与昼夜视觉变化（P1，Codex 架构师授权）

- **任务 ID**：TASK-010B（紧随 TASK-010A 天气系统；复用既有 28 日/季日历与天气权威状态）
- **状态**：**H5 实机视觉已补（2026-12-24 19:30 解锁后）+ 素材/纯解析/渲染接入/单测/接线测试完成；待最终评审**（不要求用户验收）
- **设计边界**：纯表现层。季节读取 `GameSession.getDate().seasonId`（既有日历权威），天气读取 `GameRuntime.getCurrentWeather().kind`（TASK-010A 天气权威）；不建第二份季节/天气/时间状态；不写存档/随机/玩法；不重画地图，仅在既有底图上叠加可复用补丁、光照与粒子。
- **相关**：[TASK-010A](TASK-010A.md)（天气权威）、[TASK-010C](TASK-010C.md)（经营联动）、[TASK-009F](TASK-009F.md)（世界层排序兼容装饰层）、素材说明 [docs/evidence/TASK-010B/art/README.md](../evidence/TASK-010B/art/README.md)、证据 [docs/evidence/TASK-010B/README.md](../evidence/TASK-010B/README.md)

## 1. 美术素材（pixel-artist 交付，pixel-v3，pixel-v1 调色板）

- 源/预览/清单：`art-source/pixel-v3/`（`season_art.py` + `generate_seasons.py`、`manifest.json`、`preview/qa-report.json` 417 项 0 失败，约 0.8s 可重复生成，无外链/无 AI/无文字烧录）；原有三张场景底图 SHA 未变。
- 正式资产 `assets/resources/art/environment/seasons/`（11 PNG + 11 .png.meta + 目录 meta，共 19.8KB）：
  - 4 张可复用 patches（128×64 RGBA，透明底 3px 边框、alpha 烘焙，可散点/flipX）：`season_spring_patch`（新绿/粉花/落瓣）、`season_summer_patch`（浓绿三叶/金花/叶影）、`season_autumn_patch`（金橙红落叶/枯枝/橡子）、`season_winter_patch`（雪堆/薄雪/枯草/红果）。
  - 7 枚粒子（透明底单帧）：`particle_spring_petal`(12×12)、`particle_summer_pollen`(16×16)、`particle_summer_leaf`(16)、`particle_autumn_leaf`(16)、`particle_winter_snow`(16)、`particle_rain_drop`(4×12)、`particle_heat_shimmer`(16)。
  - meta 为健康 image/texture/sprite-frame 结构、Nearest、uuid5；尚未经 Creator 实际导入（锁屏）；运行时按 `art/environment/seasons/<name>/spriteFrame` 路径加载，不硬编码 UUID。
- 预览：`docs/evidence/TASK-010B/previews/`（`season_patches_x4`、`season_patches_on_floors`、`particles_x4/x6`、`overlay_shop_spring`、`overlay_market_summer`、`overlay_old_street_autumn`、`overlay_shop_winter`、`overlay_scenes_seasons`）。

## 2. 运行时实现

新增 `assets/scripts/presentation/environment/`（新增目录/文件均带健康 `.meta`）：

| 文件 | 职责 |
|---|---|
| `WorldEnvironment.ts`（纯 TS，无 cc/无随机/无时钟/无存储） | `resolveWorldEnvironment({seasonId, minuteOfDay, weatherKind}) → EnvironmentVisualState`：季节 tint（春嫩绿/夏明绿/秋暖琥珀/冬冷蓝）、昼夜相位（dawn 05–07 / day 07–17 / dusk 17–19 / night 19–05 分钟边界）、环境叠加（黎明暖粉 alpha30 / 黄昏橙红 alpha44 / 夜晚深蓝 alpha112）、天气叠加（多云灰、小雨蓝灰、暴雨深蓝、高温暖橙、降雪冷白）、粒子清单（季节花瓣/花粉/落叶/雪 + 天气雨/雪；同 kind 合并数量）、patch key、isDim；`environmentDayPhase`、`environmentSeasonForDayIndex`（28日季）、`environmentPatchBudget`（shop 4 / market 6 / old_street 8 / 缺省6）、`environmentParticleUnit`（纯装饰哈希，非游戏 RNG） |
| `EnvironmentVisualView.ts`（Cocos 表现层） | ① Canvas 子节点 `WorldEnvironmentOverlay` 紧随 WorldView 之后、HUD/弹窗之下：按状态绘制昼夜+天气全屏色罩；用纯装饰哈希+内部 `timeSeconds` 绘制像素粒子（雨丝、雪、花瓣、花粉、落叶；高温额外柔光热浪带）；`deltaSeconds=0` 冻结漂移。② WorldView 根内 `SeasonDecorationLayer`（背景之后、标签/角色之前）按区域预算放置 pixel-v3 patch sprites（`resources.load` 可选加载、有限重试；缺图回退 Graphics 手绘季节小簇），alpha 178/210 轻叠；不做旋转/非整数缩放；不改变底图源文件。③ 对 `PixelSceneBackground` 施加温和季节 tint（Sprite.color 乘法，不破坏原始资产、不改角色/标签/HUD）。④ 加载失败/资源缺失不抛错、照常运行；销毁清理节点与缓存；不触碰导航/会话/存档/随机 |

接入 `GameBootstrap`（在天气/事件推进与顾客同步之后）：
- `refreshWorldEnvironment(deltaSeconds)`：`runtime.session.getDate().seasonId` + `session.getTime().minuteOfDay` + `runtime.getCurrentWeather().kind` → 纯解析 → `EnvironmentVisualView.refresh(state, dt, currentRegion.id)`；天气查询异常只在视觉层只读兜底为无天气，不改变天气校验/状态。
- 生命周期：`initializeScene` 在 WorldView 与相机后创建环境视图，结束处刷新一次；普通活动帧传真实 `deltaTime`（粒子/缓动继续）；暂停与 `discardNextFrame` 分支传 0（冻结漂移、不补算）；切场景/销毁时 `environmentView.destroy()` 重建/清理；`onDestroy` 清理。
- 与 TASK-009F 排序兼容：`WorldDepthOrder` 将 `SeasonDecorationLayer` 归入 background 层（保持 `PixelSceneBackground → SeasonDecorationLayer → 角色(y排序) → 标签 → 其它`）；补充纯测试。
- 与 TASK-010A 顺序：`worldEvents.advanceTo → weather.advanceTo → customerSimulation...` 后环境刷新读取最新权威天气；不修改该顺序。TASK-010C 后续新增的事件→天气对账在 010C 处理。

## 3. 验收对照（Codex TASK-010B）

| 要求 | 落地 |
|---|---|
| 复用既有 28 日/季日历 | 直接读 `session.getDate().seasonId`；纯辅助 `environmentSeasonForDayIndex` 同 28 日季并有边界测试 |
| 春季绿植/夏季浓绿及炎热/秋季暖黄落叶/冬季枯树积雪 | patch 4 季（春绿花/夏浓绿/秋金橙叶/冬雪+枯草松枝）、季节 tint、季节粒子；冬季叠加降雪场景；未重画地图 |
| 白天/黄昏/夜晚光照变化 | 州 dawn/day/dusk/night 全屏色罩与 isDim；分钟边界单测 0/299/300/419/420/1019/1020/1139/1140/1439 |
| 复用素材/光照层而非每季重画 | 单张地图底图不变；复用 4 patches + 7 particles + 纯代码光照/粒子/回退；三场景底图 SHA 未变（417 checks） |
| 与天气权威一致 | 仅读 `GameRuntime.getCurrentWeather().kind`（六值同名）；不建第二天气状态；暂停不推进 |
| 旧存档兼容 | 010B 不新增存档字段/不升 schema（仍 v3 来自 010A）；展示状态按当前日历/天气/时间即时推导，无需迁移 |
| H5 实际运行 | **待补**（桌面锁屏；Creator 尚未导入新素材/执行新代码） |

## 4. 自动测试

新增：
- `tests/unit/environment/WorldEnvironment.test.ts`（5）：28 日季映射/跨年、四季节 tint/patch/粒子差异、确定性；昼夜边界与色罩差异/isDim；六天气叠加/粒子合并/未知安全；区域 patch 预算；纯装饰哈希确定性与分布。
- `tests/integration/environment/EnvironmentWiring.test.ts`（3）：11 个 pixel-v3 PNG/尺寸/RGBA/健康 meta；GameBootstrap 读取权威日历+天气并接入 env view、pause/discard dt0、destroy、无第二天气写；渲染器加载路径/缺图回退/无玩法写/无 Math.random；纯解析无 cc/存储/随机。
- 既有 `WorldDepthOrder.test.ts` 增加装饰层归类断言（文件仍 6 项）。
- 全量：见最终报告；截至本文件集成后 `80 文件 / 480 项通过`（009F/010A 合并后）；`typecheck:core` 0、`validate:content` 3/3。

## 5. 未验证/限制/风险

- **H5/Creator 未验证**：pixel-v3 手写 meta 未实际导入；`resources.load` 路径/透明度/覆盖密度/色罩强度/性能未实机确认；待解锁后需重启 Creator 导入 → 检查 `[PixelArt]` 无资源失败 → 实图核对四季×三场景、昼夜四相位、六天气、暂停冻结/场景切换、与 009F 控件/009E 动画兼容。
- 每季仅 1 张 patch + flipX/数量/粒子变化（无四季独立地图/狐树重绘；冬季枯树主要靠 patch+底图，若验收要求更显著可在后续追加前景层）。
- `shop` 为室内，春/夏草地 patch 仅少量靠边；如 H5 观感突兀可下调预算/alpha（纯视觉调参，不改玩法）。
- 底图单张烘焙无前景遮挡层，角色在建筑后仍不被遮挡（009F 已登记）；季节 patch 为地面装饰不改变碰撞。
- 粒子为 Graphics 硬边像素近似（与 pixel-v3 单帧粒子同调色板/概念但不逐像素复用图片）；可选后续切换为粒子 Sprite 池。
- 天气/季节只影响观感；经营联动在 TASK-010C。


## 6. 解锁后的 H5 复验（2026-12-24 19:30）

- Creator 3.8.8 正常启动项目并导入新素材/手写 metas（Creator 更新了 6 张动画 sheet 与 7 张 seasons PNG 的 trim/尺寸 import 元数据；`importer:"*"` 0 个）；Preview 启动正常，真实加载 pixel-v3 patch。
- CDP 9223 + `/tmp/visual-capture2.mjs` 采集 11 张 1280×720 实图并保存至 [docs/evidence/TASK-010B/h5/](../evidence/TASK-010B/h5/)：春晨/黄昏/夜/黎明、六种天气（high_heat/light_rain/heavy_rain/snow 经合法 `applyInfluence`；sunny/cloudy 自然）、夏/秋/冬。
- 结果：四季 patch 与 tint 明显不同；夜晚深蓝压暗、黄昏暖橙、黎明暖粉可见；小雨/暴雨强度差异、高温暖橙+热浪、雪粒均可见；环境层与 HUD/角色/标签/事件横幅共存；无缺图回退迹象。运行时推进到冬季 dayIndex84，天气/预报有效。
- 未做/限制：H5 手动存档→刷新恢复视觉一致性的专项复验；微信真机/多分辨率；`heat_shimmer` 暖木亮底偏淡、雪粒较稀；详见 evidence README §5。


**补充（19:33）**：H5 实测冬季 day84 自然 `snow` 存档（真实 SaveSlotStore）→ 刷新 → 继续游戏 → 时间实时推进 3 分钟、当前仍 `snow`、forecast 按新分钟重算，截图 `docs/evidence/TASK-010B/h5/13-save-reload-continue-winter.png`；此前“H5 手动存档→刷新恢复”专项已部分补齐；手动 UI 保存按钮/旧 v1/v2 H5 夹具迁移/微信真机仍未测。
