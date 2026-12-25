# TASK-015C — 可拖动镜头：follow / free / layout（P0，依赖 015A）

状态：**IMPLEMENTED_PENDING_REVIEW**。

## 实现
- 新增纯 TS `assets/scripts/application/world/CameraRig.ts`；`presentation/world/CameraController.ts` 只把 center 应用到 `WorldView.root` = `(-center.x,-center.y)`；不改玩家逻辑坐标/碰撞/存档。
- **follow**：死区 96×64px（半宽 48/半高 32）；玩家在死区内镜头不动；超出后指数平滑（半衰期 80ms，`alpha=1-2^(-dt/0.08)`，0.5px 内贴合）；地图小于视口时居中；新局/读档/切场景 `snapToPlayer` 立即定位。
- **free**：空白左键拖拽/单指拖动超过 8px（点击/拖拽二选一，拖后抑制门/顾客点击）；中/右键未新增绑定（语义留给后续）；IJKL 平移 480px/s；F 回到主角；玩家实际移动 >0.01px 自动恢复 follow；地图小于视口仍允许 ±96px 观察偏移。`CameraRig.panByScreen` 拖右→中心左移，世界根同步，点击世界经既有 `screenToWorld` 读取当前 root，故门前/顾客/装修拖拽自动统一，无重复扣相机。
- **layout**：进入装修 `enterLayout`（装修默认四周 96px 余量；地图更小时按视口差追加余量，店铺 960<1280 时水平范围 224..736），保持原 follow 中心起点；退出 `exitLayout` 立即跟随主角并禁残留。**装修面板存在时游戏不暂停**（见 015D 移除暂停令牌与 `interactionMode=layoutEditor`）；`HudShopExteriorToggle` 进入编辑器；编辑器新增「移动视角 / 视角 ✓」手形工具（`InteriorMoveCamera`/`ExteriorMoveCamera`），开启时世界拖动只平移镜头，不放置/拖动家具；再点按钮或取消/确认退出。
- 空白拖拽进入 free/layout 时 `debugView` 提示操作；HUD「营业中 ▾」等营业入口见 015D。
- 镜头状态不入存档；后台/失焦清拖拽；窗口变化后 `CameraRig.configure` 重算边界（`CameraController` 当前由移动/快照路径配置；H5 1280×720 与视口 1280×673 实测）。
- 未新增滚轮/双指缩放；`CameraRig` 未存 zoom（数据模型仍可加字段扩展）。

## 验收
- `tests/unit/world/CameraRig.test.ts`（5 项）：死区/平滑/小图居中、free ±96、layout 余量（小店/老街）、键盘/拖拽/F/recenter、视口变化与切场景无残留。
- H5 `camera-015c-keyboard-drag.json`：follow center(480,352) → 拖拽 free (384,388) → L 键 280ms → x≈512 (+128px) → F 回 follow (480,352)；截图 `015c-free-after-drag.png`、`015c-follow-after-f.png`、`015d-07-interior-hand-camera.png`：layout 模式手形拖动 center 480,336.5→360,356.5，玩家坐标不变、编辑器仍 `interior`。
- **补录（015E 自动轮）**：三场景（店/老街/市场）镜头已实拍：`scenes-camera-015e.json`、`shots/015e-scene-01..06`（店 follow→free→F；老街 E 切场景立即 follow、死区后平滑跟随、free→F；真实步行+点击批发部门→市场 follow→free→F）；1280×559 已补拍。装修确认→保存→刷新→开门→新客新路线→真实收银的完整闭环见 `full-loop-015e.json`（刷新后镜头回 follow 并定位玩家）。
- **未做/限制**：中键/右键拖拽未绑定（架构师列为可选）；1280×559 仅补 HUD/装修/手形，未在 559 下重放整条经营+收银闭环；第三方手柄未支持。
