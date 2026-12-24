# H5 实机脚本与结果（TASK-012A–D）

所有脚本通过 `/tmp/cdp-lib.mjs` 连接本机 Chrome CDP 9223，对 `http://127.0.0.1:7456/` 的 Creator 预览页面操作（真实鼠标/键盘/触摸输入 + `cc.director.getScene()` 只读断言），不改游戏状态；新游戏会覆盖浏览器本地测试存档。复现前确保 Creator 预览与 CDP 端口就绪，然后：

```bash
cd /Users/a1-6/aiworkplace/downtown_shop
node docs/evidence/UI-FOLLOWUP-3-2026-12-25/h5/test-012-town.mjs   # 街区/门/柜台
node docs/evidence/UI-FOLLOWUP-3-2026-12-25/h5/test-012-ext.mjs    # 店面自定义/存档/紧凑
node docs/evidence/UI-FOLLOWUP-3-2026-12-25/h5/test-012-touch.mjs  # 触摸门（承接 ext 存档）
```

- `town-run.json`：15 步，`ok:true`，`errors:[]`。覆盖：新局店内门 E→街；点击自店门→店；E→街；键盘走中央十字→批发部门前；点击门→市场；走到柜台点击打开采购 UI(`modal:"purchase"`)；返回室内门点击→老街；走回自店前。
- `ext-run.json`：15 步，`ok:true`，`errors:[]`。覆盖：外立面 4 槽实时替换；前坪添加花盆(16,2)；鼠标拖动长椅(1,0)→(5,2)；R 旋转 90°；堵门 preview `LAYOUT_FRONTAGE_DOOR_CLEARANCE` + `ext_pot_plant_preview` 红显；释放拒绝；取消回滚默认；重新编辑并确认 → `saved/SAVE_OK`；刷新继续 `same:true`；1280×559 设备视口（canvas 1280×521）面板完整。
- `touch-run.json`：`ok:true`，`errors:[]`。CDP `Emulation.setTouchEmulationEnabled` + `Input.dispatchTouchEvent` 点自店门 → 进入 `scene_shop`。
- 截图 `shots/town-*.png`、`ext-*.png`。Creator 预览工具栏占高导致 canvas 实际高度 673（720 设备）或 521（559 设备），宽 1280；不是合图。
- 说明：`touch-run.json` 中进入新场景后第一步 `doorId` 字段读取到切换前值（表现层 `nearbyDoorId` 新场景尚未完成首帧 sync 的采样时序），截图 `town-11-touch-door-entered-shop.png` 与后续提示显示实际为店内回街门“E 回到老街”；不影响交互与场景。 
