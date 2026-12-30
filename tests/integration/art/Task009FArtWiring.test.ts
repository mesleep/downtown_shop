import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");

function source(relativePath: string): string {
  return readFileSync(resolve(ROOT, relativePath), "utf8");
}

/** 去掉注释，避免源码扫描被说明文字误命中。 */
function code(relativePath: string): string {
  return source(relativePath).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

describe("TASK-009F 商品图标真实接线（纯文字回退、切帧 Nearest）", () => {
  it("PixelArtLibrary：新增 getProductIcon(itemId)，按登记表切 32×32 格、缓存并强制 Nearest；图集缺失/未知 item 返回 null", () => {
    const lib = code("assets/scripts/presentation/art/PixelArtLibrary.ts");
    expect(lib).toContain('from "./ProductIconRegistry"');
    expect(lib).toContain("public getProductIcon(itemId: string): SpriteFrame | null");
    expect(lib).toContain("getProductIconCell(itemId)");
    // TASK-009I 后商品图集路径按 pixelStyle 解析（coarse 默认走 art/coarse/shop/products）。
    expect(lib).toContain("const productPath = this.worldPath(PRODUCT_ICON_ATLAS.path);");
    expect(lib).toContain("const base = this.frames.get(productPath);");
    expect(lib).toContain("this.sliceCell(base, productCell.x, productCell.y, productCell.width, productCell.height)");
    expect(lib).toContain("applyNearestFilter(cell)");
    expect(lib).toContain("if (productCell === null) return null;");
    expect(lib).toContain("if (base === undefined) return null;");
    // 复用格共用同一缓存键（按风格+矩形而非 itemId），erasing/gum 不会重复切同格；coarse/detailed 不串缓存。
    expect(lib).toContain("product|${this.style}|${productCell.x}|${productCell.y}|${productCell.width}|${productCell.height}");
    // 缺图集 / 尺寸不符时把 null 写入缓存并返回 null，不抛错。
    expect(lib).toContain("this.cells.set(key, null);");
    expect(lib).toContain("return null;");
  });

  it("ModalController：按钮支持可选 productItemId，图标存在才启用布局并创建 Sprite；文字区使用 layoutProductIconButton 结果", () => {
    const modal = code("assets/scripts/presentation/ui/ModalController.ts");
    expect(modal).toContain('from "../art/ProductIconLayout"');
    expect(modal).toContain("layoutProductIconButton");
    expect(modal).toContain("readonly productItemId?: string");
    expect(modal).toContain("PixelArtLibrary.getCurrent()?.getProductIcon(spec.productItemId)");
    expect(modal).toContain("layoutProductIconButton(spec.width, spec.height)");
    expect(modal).toContain("iconLayout.showIcon");
    expect(modal).toContain("iconSprite.spriteFrame = iconFrame");
    expect(modal).toContain("hasIcon ? iconLayout.labelX : 0");
    expect(modal).toContain("hasIcon ? iconLayout.labelWidth : spec.width - 8");
    // 无 productItemId 的旧按钮：iconFrame = null，不创建图标、走原布局（向后兼容）。
    expect(modal).toContain("spec.productItemId === undefined");
    expect(modal).toContain("public addProductIcon(");
    expect(modal).toContain("PixelArtLibrary.getCurrent()?.getProductIcon(itemId) ?? null");
    expect(modal).toContain("if (frame === null || this.destroyed) return null;");
    // 图标节点位于按钮内（parent = node），且不加触摸监听（不改变触摸命中/冒泡）。
    expect(modal).toContain('const iconNode = new Node("ButtonProductIcon");');
    // 旧公开 API 保留。
    expect(modal).toContain("public addButton(spec: ModalButtonSpec): Node");
  });

  it("ShopView 真实消费（TASK-009G 组件化后语义不变）：采购行 + 货架行经 row helper 取图标；库存行 addProductIcon + 名称右移；缺图回退旧位置", () => {
    const view = code("assets/scripts/presentation/shop/ShopView.ts");
    const rows = code("assets/scripts/presentation/shop/ShopProductRow.ts");
    const primitives = code("assets/scripts/presentation/shop/ShopUiPrimitives.ts");
    expect(view).toContain('from "../art/ProductIconLayout"');
    expect(view).toContain("addPurchaseProductRow");
    expect(view).toContain("addShelfProductRow");
    // TASK-009G：行 helper 接收真实 item/line（内部按 itemId 取 32×32 SpriteFrame），不再走旧按钮 productItemId。
    const purchaseBlock = view.slice(view.indexOf("private renderPurchase"), view.indexOf("private renderInventory"));
    expect(purchaseBlock).toContain("addPurchaseProductRow({");
    expect(purchaseBlock).toContain("line, selected: line.itemId === view.selectedItemId, compact,");
    const shelfBlock = view.slice(view.indexOf("private renderShelf"), view.indexOf("private renderCheckout"));
    expect(shelfBlock).toContain("addShelfProductRow({");
    expect(shelfBlock).toContain("item, compact,");
    expect(rows).toContain("shopProductIconAvailable(line.itemId)");
    expect(rows).toContain("const layout = layoutPurchaseRow(rowWidth, hasIcon);");
    expect(rows).toContain("if (hasIcon) addShopProductIcon(node, line.itemId, layout.iconX, 0, 32);");
    expect(rows).toContain("shopProductIconAvailable(item.itemId)");
    expect(rows).toContain("const layout = layoutShelfRow(rowWidth, hasIcon);");
    expect(rows).toContain("if (hasIcon) addShopProductIcon(node, item.itemId, layout.iconX, 0, 32);");
    // 图标获取仍唯一走 PixelArtLibrary.getProductIcon；缺失返回 null → 行内 hasIcon=false 回退（名称 x+14）。
    expect(primitives).toContain("PixelArtLibrary.getCurrent()?.getProductIcon(itemId) ?? null");
    expect(primitives).toContain("if (frame === null) return null;");
    expect(primitives).toContain("return (PixelArtLibrary.getCurrent()?.getProductIcon(itemId) ?? null) !== null;");
    expect(rows).toContain("const hasIcon = shopProductIconAvailable(");
    // 库存两列 10 行：真实 Sprite + 名称布局（保持 TASK-009F 直接消费 ModalController.addProductIcon）。
    const inventoryBlock = view.slice(view.indexOf("private renderInventory"), view.indexOf("private renderShelf"));
    expect(inventoryBlock).toContain("modal.addProductIcon(`InventoryIcon_${line.itemId}`, line.itemId, iconLayout.iconX, iconLayout.iconY)");
    expect(inventoryBlock).toContain("const iconLayout = layoutInventoryProductIcon(left, cy);");
    expect(inventoryBlock).toContain("icon === null ? left + 120 : iconLayout.nameX");
    // 不出现 emoji/文字假图标：图标只能由 addProductIcon / addShopProductIcon 提供。
    expect(inventoryBlock).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(purchaseBlock).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(rows).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it("PixelArtLibrary 仍保留旧 API（角色切片/UI/图标/场景），未破坏 TASK-009E 调用面", () => {
    const lib = code("assets/scripts/presentation/art/PixelArtLibrary.ts");
    for (const api of [
      "public static async ensureLoaded(style: PixelArtStyle = DEFAULT_PIXEL_ART_STYLE)",
      "public getScene(regionId: string)",
      "public getUi(name:",
      "public getIcon(name: string)",
      "public getCharacterSheet(characterKey: string)",
      "public getCharacterSheetLayout(characterKey: string)",
      "public getCharacterCell(",
    ]) {
      expect(lib, api).toContain(api);
    }
    expect(lib).toContain("PIXEL_ART_CELL_WIDTH = 48");
    expect(lib).toContain("PIXEL_ART_CELL_HEIGHT = 72");
  });
});

describe("TASK-009F 摇杆/交互按钮真实接线（像素风 Graphics 层，触摸语义不变）", () => {
  it("VirtualJoystick：使用 PixelControlArt 分层绘制；保留 bind/reset、四类触摸事件、半径 68 与内容尺寸 190", () => {
    const joystick = code("assets/scripts/presentation/input/VirtualJoystick.ts");
    expect(joystick).toContain("from \"./PixelControlArt\"");
    expect(joystick).toContain("from \"./PixelControlPainter\"");
    expect(joystick).toContain("paintPixelControlLayers(graphics, buildJoystickBaseLayers())");
    expect(joystick).toContain("paintPixelControlLayers(knobGraphics, buildJoystickKnobLayers())");
    expect(joystick).toContain("transform.setContentSize(JOYSTICK_TOUCH_SIZE, JOYSTICK_TOUCH_SIZE)");
    expect(joystick).toContain("knobTransform.setContentSize(JOYSTICK_KNOB_SIZE, JOYSTICK_KNOB_SIZE)");
    expect(joystick).toContain("joystickVectorFromTouch(this.touchStart.x, this.touchStart.y, x, y, this.radius)");
    expect(joystick).toContain("this.state.setVector(vector.x, vector.y)");
    expect(joystick).toContain("this.knob.setPosition(vector.x * this.radius, vector.y * this.radius, 0)");
    expect(joystick).toContain("public bind(state: JoystickInputState): void");
    expect(joystick).toContain("public reset(): void");
    for (const event of ["TOUCH_START", "TOUCH_MOVE", "TOUCH_END", "TOUCH_CANCEL"]) {
      expect(joystick, event).toContain(`Node.EventType.${event}`);
    }
    // 旧的蓝青圆环/旋钮绘制已移除（不再是圆/描边）。
    expect(joystick).not.toContain("graphics.circle(");
    expect(joystick).not.toContain("RING_FILL");
    expect(joystick).not.toContain("KNOB_FILL");
  });

  it("VirtualInteractButton：暖木金边键帽 + 奶油色描边文字；保留 bind 与 TOUCH_END → queueInteract；内容尺寸 190×76", () => {
    const button = code("assets/scripts/presentation/input/VirtualInteractButton.ts");
    expect(button).toContain("paintPixelControlLayers(graphics, buildInteractButtonLayers())");
    expect(button).toContain("transform.setContentSize(INTERACT_TOUCH_WIDTH, INTERACT_TOUCH_HEIGHT)");
    expect(button).toContain("label.string = INTERACT_LABEL_TEXT");
    expect(button).toContain("label.fontSize = INTERACT_LABEL_FONT_SIZE");
    expect(button).toContain("label.lineHeight = INTERACT_LABEL_LINE_HEIGHT");
    expect(button).toContain("label.color = new Color(...PIXEL_CONTROL_COLORS.cream)");
    expect(button).toContain("label.enableOutline = true");
    expect(button).toContain("label.outlineColor = new Color(...PIXEL_CONTROL_COLORS.ink)");
    expect(button).toContain("label.outlineWidth = 2");
    expect(button).toContain("public bind(state: JoystickInputState): void");
    expect(button).toContain("this.node.on(Node.EventType.TOUCH_END, this.handleTouchEnd, this)");
    expect(button).toContain("this.state?.queueInteract()");
    expect(button).not.toContain("roundRect(");
    expect(button).not.toContain("BUTTON_FILL");
  });

  it("PixelControlPainter 只画轴对齐硬边矩形（rect + fill），不使用圆/圆角/描边；每层先 fill 再换色", () => {
    const painter = code("assets/scripts/presentation/input/PixelControlPainter.ts");
    expect(painter).toContain("graphics.clear()");
    expect(painter).toContain("graphics.rect(rect.x, rect.y, rect.width, rect.height)");
    expect(painter).toContain("graphics.fill()");
    expect(painter).not.toContain("graphics.circle(");
    expect(painter).not.toContain("graphics.roundRect(");
    expect(painter).not.toContain("graphics.stroke(");
    expect(painter).not.toContain("graphics.lineWidth");
  });
});

describe("TASK-009F 世界层排序接线（背景 < 角色按 y < 标签；HUD/标题不动；动画锚点不动）", () => {
  it("WorldView：PlayerLabel 提升到 root 标签层并随 updatePlayer 同步；构造末尾调用 applyWorldDepthOrder(root.children)", () => {
    const world = code("assets/scripts/presentation/world/WorldView.ts");
    expect(world).toContain('from "./WorldDepthOrder"');
    expect(world).toContain('const labelNode = new Node("PlayerLabel");');
    // PlayerLabel 的 parent 是 root（而非 playerNode）。
    const labelBlock = world.slice(world.indexOf('const labelNode = new Node("PlayerLabel");'), world.indexOf("this.playerLabel = labelNode;"));
    expect(labelBlock).toContain("labelNode.parent = root;");
    expect(labelBlock).not.toContain("labelNode.parent = playerNode;");
    expect(world).toContain("this.playerLabel.setPosition(position.x, position.y + this.playerLabelOffset(), 0);");
    expect(world).toContain("this.playerPrototype.profile.height + 10 : this.playerSprite !== null ? PIXEL_ART_CELL_HEIGHT + 10 : 0;");
    expect(world).toContain("applyWorldDepthOrder(this.root.children);");
    // TASK-009E 锚点保持不变。
    expect(world).toContain("spriteNode.setPosition(0, PIXEL_ART_CELL_HEIGHT / 2 - 4, 0);");
    expect(world).toContain("sprite.spriteFrame = art.getCharacterCell(\"player\", 0, 0);");
  });

  it("CustomerWorldView（TASK-009H 更新）：状态文字已移除，改由 CustomerStatusMarker 在 root 标签层显示头顶图标并随可见 glide 同步/重排", () => {
    const customer = code("assets/scripts/presentation/customer/CustomerWorldView.ts");
    expect(customer).toContain('from "../world/WorldDepthOrder"');
    expect(customer).toContain('import { CustomerStatusMarker } from "./CustomerStatusMarker";');
    expect(customer).toContain("private readonly markers = new Map<string, CustomerStatusMarker>();");
    expect(customer).toContain("new CustomerStatusMarker(this.parent, this.art, customer.id, this.prototypeBodies.get(customer.id)?.profile.height)");
    expect(customer).toContain("this.markers.get(customer.id)?.sync(customer.status, step.x, step.y, deltaSeconds)");
    expect(customer).toContain("marker.destroy()");
    expect(customer).toContain("applyWorldDepthOrder(this.parent.children);");
    // TASK-009H：脚底文字/文字名牌彻底移除，不回退文字。
    expect(customer).not.toContain("STATUS_LABEL");
    expect(customer).not.toContain("CustomerLabel_");
    expect(customer).not.toContain("addComponent(Label)");
    expect(customer).not.toContain("Label");
    expect(customer).not.toContain("step.y - 24");
    // 角色节点命名仍为 Customer_*（排序契约依赖），TASK-009E 锚点/glide/动画控制器保留。
    expect(customer).toContain("new Node(`Customer_${customer.id}`)");
    expect(customer).toContain("spriteNode.setPosition(0, PIXEL_ART_CELL_HEIGHT / 2 - 4, 0);");
    // TASK-009J：由 route buffer 消费完整剩余路线，不再追单个逻辑目标；动画仍由实际可见位移驱动。
    expect(customer).toContain("const step = buffer.sync({");
    expect(customer).toContain("journey: customer.journey,");
    expect(customer).toContain("routePoints: this.routePoints,");
    expect(customer).toContain("const pose = animator.update(column, moved, deltaSeconds, step.snapped ? Math.max(visualDistance, 121) : visualDistance);");
  });

  it("EmployeeWorldView：店员名牌独立为 root 标签层 EmployeeLabel，随 onDuty 显隐；保留 legacy 员工位置 (755,210)，物理模式按真实轨迹驱动步态", () => {
    const employee = code("assets/scripts/presentation/employee/EmployeeWorldView.ts");
    expect(employee).toContain('from "../world/WorldDepthOrder"');
    expect(employee).toContain('new Node("EmployeeLabel")');
    expect(employee).toContain("markerNode.parent = parent;");
    expect(employee).toContain("markerNode.setPosition(EMPLOYEE_NODE_X, EMPLOYEE_NODE_Y + (this.prototype ? this.prototype.profile.height+8 : EMPLOYEE_MARKER_OFFSET_Y), 0);");
    expect(employee).toContain("const EMPLOYEE_NODE_X = 755;");
    expect(employee).toContain("const EMPLOYEE_NODE_Y = 210;");
    expect(employee).toContain("const EMPLOYEE_MARKER_OFFSET_Y = -25;");
    expect(employee).toContain("this.markerNode.active = display.onDuty;");
    expect(employee).toContain("applyWorldDepthOrder(");
    expect(employee).toContain("this.animator.update(this.column, travel>0, deltaSeconds, travel)");
    expect(employee).toContain("spriteNode.setPosition(0, PIXEL_ART_CELL_HEIGHT / 2 - 4, 0);");
  });

  it("GameBootstrap 未改：世界根仍在 HUD 下方（sibling 0），标题仍在最上层；HUD 字号遵循 024 日期天气布局", () => {
    const bootstrap = code("assets/scripts/bootstrap/GameBootstrap.ts");
    expect(bootstrap).toContain("worldView.root.setSiblingIndex(0);");
    expect(bootstrap).toContain("titleNode.setSiblingIndex(this.node.children.length - 1);");
    expect(bootstrap).toContain("this.employeeWorldView = new EmployeeWorldView(worldView.root, pixelArt, runtime.config.getBalance().realMillisecondsPerGameMinute);");
    expect(bootstrap).toContain("this.customerWorldView = new CustomerWorldView(worldView.root, runtime.customerSimulation, pixelArt,runtime.consultationService");
    const hud = code("assets/scripts/presentation/debug/ClockDebugView.ts");
    expect(hud).not.toContain("WorldDepthOrder");
    expect(hud).not.toContain("PixelControlArt");
    // HUD 的可读性字号仍为 TASK-009F 复核过的既有值（本次未改）。
    for (const sizeLine of [
      "this.dateLabel.fontSize = 19;",
      "this.timeLabel.fontSize = 23;",
      "this.economyLabel.fontSize = 20;",
      "this.statusLabel.fontSize = 18;",
      "this.pauseButtonLabel.fontSize = 20;",
    ]) {
      expect(hud, sizeLine).toContain(sizeLine);
    }
  });
});

describe("TASK-009F 新增 TypeScript 资产的 Creator .meta 健康且 UUID 唯一", () => {
  const NEW_TS_FILES = [
    "assets/scripts/presentation/art/ProductIconRegistry.ts",
    "assets/scripts/presentation/art/ProductIconLayout.ts",
    "assets/scripts/presentation/input/PixelControlArt.ts",
    "assets/scripts/presentation/input/PixelControlPainter.ts",
    "assets/scripts/presentation/world/WorldDepthOrder.ts",
  ];

  it("每个新增 .ts 均有相邻 .meta（importer typescript、imported true、UUID 合法唯一）", () => {
    const uuids = new Set<string>();
    for (const file of NEW_TS_FILES) {
      expect(existsSync(resolve(ROOT, file)), file).toBe(true);
      const metaPath = resolve(ROOT, `${file}.meta`);
      expect(existsSync(metaPath), `${file}.meta`).toBe(true);
      const meta = JSON.parse(readFileSync(metaPath, "utf8")) as {
        ver?: string;
        importer?: string;
        imported?: boolean;
        uuid?: string;
        userData?: Record<string, unknown>;
      };
      expect(meta.importer, `${file}.meta`).toBe("typescript");
      expect(meta.imported).toBe(true);
      expect(meta.ver).toBe("4.0.24");
      expect(meta.userData).toEqual({});
      expect(meta.uuid, `${file}.meta`).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
      expect(uuids.has(meta.uuid as string), `${file}.meta UUID 重复`).toBe(false);
      uuids.add(meta.uuid as string);
    }
  });
});
