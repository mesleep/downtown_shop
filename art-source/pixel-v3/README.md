# pixel-v3 · 季节视觉素材包（TASK-010B）

本目录为 TASK-010B 季节/昼夜美术子任务的源码、预览与清单；正式资产在：

- `assets/resources/art/environment/seasons/*.png`（4 patches + 7 particles）
- `assets/resources/art/environment/seasons/*.png.meta` + `assets/resources/art/environment/seasons.meta`
- 交付说明 / 接入建议 / 校验记录：`docs/evidence/TASK-010B/art/README.md`

## 文件

| 文件 | 作用 |
|---|---|
| `generate_seasons.py` | 唯一入口：写正式 PNG → 9 张预览 → 写/保留 Cocos meta → 417 项校验 → `manifest.json` + `preview/qa-report.json` |
| `season_art.py` | 纯绘制模块（patch / particle 构建函数）；可独立 `python3 season_art.py` 只输出到 `preview/_debug/`（调试用，默认交付前清理） |
| `manifest.json` | 文件/尺寸/sha256/用途/季节与天气映射/放置建议/预览与 overlay 坐标/meta UUID/校验结果 |
| `preview/` | 预览（x4/x6、地板兼容、4 场景 overlay、4×3 矩阵）与 `qa-report.json` |

## 重新生成

```bash
cd /Users/a1-6/aiworkplace/downtown_shop
PYTHONDONTWRITEBYTECODE=1 /Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3 \
  art-source/pixel-v3/generate_seasons.py
```

- ~0.8s；确定性（固定种子）；仅用 bundled Python + Pillow/numpy；离线；无外部字体/图片/AI 素材。
- 复用 `../pixel-v1/palette.py` 调色板与 `pixelkit.outlined`，不修改 pixel-v1 / pixel-v2。
- 不修改已有场景 PNG 或已有 `.meta`、不改 TS / 配置。已存在的 meta 不覆盖（若 Creator 之后重导入刷新 meta，以其磁盘为准）。
- 预览中的 overlay 只是对现有场景的**只读裁片 + 内存叠加**，不会写回底图。
- 校验结果应显示 `checks: 417 passed=417 failed=0`；失败时脚本返回非 0。

## 快速映射

- seasons：`spring → season_spring_patch + particle_spring_petal`；`summer → season_summer_patch + particle_summer_pollen (+ particle_summer_leaf)`；`autumn → season_autumn_patch + particle_autumn_leaf`；`winter → season_winter_patch + particle_winter_snow`。
- weather 提示：`light_rain/heavy_rain → particle_rain_drop`；`high_heat → particle_heat_shimmer`；`sunny → particle_summer_pollen`；`snow → particle_winter_snow`。
- 运行时接入与 H5 验收尚未进行（由主代理后续完成）；详见 `docs/evidence/TASK-010B/art/README.md`。
