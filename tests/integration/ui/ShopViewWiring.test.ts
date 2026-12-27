import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const read = (relative: string): string => readFileSync(resolve(ROOT, relative), "utf8");
const exists = (relative: string): boolean => existsSync(resolve(ROOT, relative));

const NEW_MODULES = [
  "assets/scripts/presentation/shop/ShopThemeTokens.ts",
  "assets/scripts/presentation/shop/ShopLayout.ts",
  "assets/scripts/presentation/shop/ShopUiPrimitives.ts",
  "assets/scripts/presentation/shop/ShopFilterBar.ts",
  "assets/scripts/presentation/shop/ShopProductRow.ts",
  "assets/scripts/presentation/shop/ShopEmptyState.ts",
  "assets/scripts/presentation/shop/ShopQuantityEditor.ts",
  "assets/scripts/presentation/shop/ShopCartPanel.ts",
  "assets/scripts/presentation/shop/ShopShelfDetailPanel.ts",
  "assets/scripts/presentation/ui/ShopSliderControl.ts",
];

describe("TASK-009G 采购/补货/定价组件化接线（源码真实消费，不弱化）", () => {
  it("新组件都有成对 .meta（typescript，唯一 uuid）且被 ShopView 实际 import", () => {
    const uuids = new Set<string>();
    for (const modulePath of NEW_MODULES) {
      expect(exists(modulePath), `${modulePath} 缺失`).toBe(true);
      const metaPath = `${modulePath}.meta`;
      expect(exists(metaPath), `${metaPath} 缺失`).toBe(true);
      const meta = JSON.parse(read(metaPath)) as { importer?: string; imported?: boolean; uuid?: string };
      expect(meta.importer).toBe("typescript");
      expect(meta.imported).toBe(true);
      expect(meta.uuid).toMatch(/^[0-9a-f-]{36}$/);
      expect(uuids.has(meta.uuid ?? ""), `重复 uuid ${meta.uuid}`).toBe(false);
      uuids.add(meta.uuid ?? "");
    }
    const view = read("assets/scripts/presentation/shop/ShopView.ts");
    for (const imported of [
      "addPurchaseProductRow",
      "addShelfProductRow",
      "addShopCartPanel",
      "addPurchaseDrawer",
      "addShelfRestockDetail",
      "addShelfPriceDetail",
      "addShopEmptyState",
      "addShopChipBar",
      "addShopButton",
      "addShopLabel",
      "addShopScrollArea",
      "computeShopLayout",
      "resolveShelfDetailMode",
    ]) {
      expect(view, `ShopView 未消费 ${imported}`).toContain(imported);
    }
    // ModalController.addSlider 委托统一滑条控件（库存/正式收银进度条等旧调用面保持兼容）。
    const modal = read("assets/scripts/presentation/ui/ModalController.ts");
    expect(modal).toContain('from "./ShopSliderControl"');
    expect(modal).toContain("return addShopSlider(this.body, {");
    expect(modal).toContain("public get bodyRoot(): Node");
    // 新滑条组件自身：12px 轨道 / 28px 旋钮 / 55% 禁用 / 统一绘制逻辑。
    const slider = read("assets/scripts/presentation/ui/ShopSliderControl.ts");
    expect(slider).toContain("shopSliderGeometry(");
    expect(slider).toContain("SHOP_SLIDER_TOKENS");
    expect(slider).toContain("addShopSlider");
  });

  it("ShopView 旧 navy/cyan/酒红常量已清除：不再有内联 new Color 或旧 RGB 字面量；行色只由 resolveShopRowStyle 决定", () => {
    const view = read("assets/scripts/presentation/shop/ShopView.ts");
    expect(view).not.toContain("new Color(");
    for (const legacy of ["22, 43, 58", "88, 58, 34", "140, 220, 255", "36, 104, 86", "54, 40, 30"]) {
      expect(view, `遗留颜色 ${legacy}`).not.toContain(legacy);
    }
    expect(view).not.toContain("ROW_FILL = new");
    expect(view).toContain('shopColor("warmWhite")');
    expect(view).toContain('shopColor("coralStatus")');
    // 行样式（含缺货不整行珊瑚、选中深木底、4px 条）统一由纯模块决定。
    const rows = read("assets/scripts/presentation/shop/ShopProductRow.ts");
    expect(rows).toContain("resolveShopRowStyle(");
    const tokens = read("assets/scripts/presentation/shop/ShopThemeTokens.ts");
    expect(tokens).toContain("export function resolveShopRowStyle");
    expect(tokens).toContain("coralOnSelectedRow");
    expect(tokens).toContain("strip: out ? SHOP_TOKEN_HEX.coralStatus : null");
    // 4px 珊瑚条：只画在行内左侧（roundRect 宽 4），不铺整行。
    expect(rows).toContain("graphics.roundRect(innerLeft, -rowHeight / 2 + 4, 4, Math.max(4, rowHeight - 8), 2);");
    expect(rows).toContain("if (style.strip !== null) {");
    expect(rows).toContain("StockTagPill");
  });

  it("采购页真实消费：摘要独占一行 + 7 分类 chip + 固定抽屉 + 独立购物车 + footer 三件套；不把编辑条插进列表", () => {
    const view = read("assets/scripts/presentation/shop/ShopView.ts");
    const block = view.slice(view.indexOf("private renderPurchase"), view.indexOf("private renderInventory"));
    expect(block).toContain("addShopChipBar");
    expect(block).toContain("addPurchaseProductRow({");
    expect(block).toContain("addPurchaseDrawer(root, {");
    expect(block).toContain("addShopCartPanel({");
    expect(block).toContain('name: "PurchaseClearDraft"');
    expect(block).toContain('"PurchaseFooterHint"');
    expect(block).toContain('name: "PurchaseConfirm"');
    expect(block).toContain("PurchaseListEmpty");
    expect(block).toContain("采购数量 ${view.draftQuantity} 件 · 仓库占用 ${view.warehouseUsed}/${view.warehouseCapacity}");
    expect(block).toContain("本次合计 ${formatYuan(v.draftTotalCents)}");
    expect(block).toContain("预计剩余 ${formatYuan(v.projectedBalanceCents)}");
    // 抽屉回调直接转发到 controller（语义与旧 UI 一致）。
    for (const call of [
      "stepPurchaseQuantity(itemId, delta)",
      "stepPurchaseQuantity(itemId, value)",
      "setPurchaseQuantity(itemId, 0)",
      "setPurchaseQuantityFromSlider(itemId, fraction)",
      "openPurchaseQuantityEditor(itemId)",
      "selectPurchaseItem(line.itemId)",
      "setPurchaseCategoryFilter(key)",
      "clearPurchaseDraft()",
      "submitPurchase()",
    ]) {
      expect(block, `采购操作缺失 ${call}`).toContain(call);
    }
    // TASK-017：右列库存进度行点击 → 选中商品并打开底部抽屉（数量编辑仍走抽屉，不再有旧购物车 −/+/移除按钮）。
    expect(block).toContain("onSelectItem: (itemId) => this.act(() => this.controller.selectPurchaseItem(itemId))");
    expect(block).not.toContain("onRemove: (itemId)");
    // TASK-016：行位置由 resolvePurchaseRowMetrics 的 rowPitch / index 决定（全部 10 项压缩到 38px 步进全显）；抽屉在列表之外单独绘制。
    expect(block).toContain("resolvePurchaseRowMetrics(view.visibleLines.length, listHeight, p.rowHeight, p.rowGap)");
    expect(block).toContain("contentHeight / 2 - index * rowMetrics.rowPitch - rowMetrics.rowPitch / 2");
    expect(block).toContain("rowHeight: rowMetrics.rowBoxHeight");
    expect(block).toContain("if (selectedLine !== null) {");
    expect(block).toContain("addPurchaseDrawer(root, {");
    expect(block).toContain("p.list.bottomWithDrawer");
  });

  it("补货/定价页真实消费：双层筛选 + 独立详情 + 空/满/无选择状态；去定价页调用 setShelfTab('price')；不渲染 disabled 控件堆", () => {
    const view = read("assets/scripts/presentation/shop/ShopView.ts");
    const block = view.slice(view.indexOf("private renderShelf"), view.indexOf("private renderCheckout"));
    expect(block).toContain("addShelfProductRow({");
    expect(block).toContain("addShelfRestockDetail(root, layout, view, detail, callbacks)");
    expect(block).toContain("addShelfPriceDetail(root, layout, view, detail, callbacks)");
    expect(block).toContain("resolveShelfDetailMode({");
    expect(block).toContain("SHELF_STATUS_FILTERS");
    expect(block).toContain("SHELF_CATEGORY_FILTERS");
    expect(block).toContain("mode === \"full\"");
    expect(block).toContain("mode === \"empty\"");
    expect(block).toContain("货架已满");
    expect(block).toContain("当前没有可补货空间");
    expect(block).toContain("货架已满，暂无可补货位");
    expect(block).toContain("当前筛选没有可补货商品");
    expect(block).toContain("请切换“已上架”或“全部”查看商品");
    expect(block).toContain("下架未预留商品后可释放货架位置");
    expect(block).toContain("去定价页");
    // 满态/空态/去定价页全部走真实 tab 切换；不依赖隐藏的禁用按钮。
    expect(block).toContain("const switchTab = (tab: \"restock\" | \"price\"): void =>");
    expect(block).toContain("this.controller.setShelfTab(tab)");
    expect(block).toContain("onClick: () => switchTab(\"price\")");
    // 操作回调完整转给 controller（滑条/±/10/20/填满草稿/一键补满/输入数量/补货上架/策略/定价）。
    for (const call of [
      "setShelfTab(tab)",
      "setShelfFilter(key as ShelfFilter)",
      "setShelfCategoryFilter(key)",
      "selectShelfItem(item.itemId)",
      "setShelfQuantity(Math.max(0, Math.min(d.maxRestockQuantity, d.restockDraftQuantity + delta)))",
      "setShelfQuantity(Math.min(d.maxRestockQuantity, quantity))",
      "setShelfQuantity(d.maxRestockQuantity)",
      "setShelfQuantityFromSlider(fraction)",
      "fillShelfToCapacity()",
      "openRestockQuantityEditor()",
      "restockSelected()",
      "setShelfPriceFromSlider(fraction)",
      "previewShelfPrice(cents)",
      "nudgeShelfPrice(delta)",
      "openPriceEditor()",
      "removeAllAvailableSelected()",
      "confirmShelfPrice()",
      "executeStoreAutoRestock()",
      "toggleAutoRestockPricingMode()",
      "getAutoRestockPricingMode()",
    ]) {
      expect(block, `补货/定价操作缺失 ${call}`).toContain(call);
    }
    // 全店策略：单一主按钮 + 轻量文字切换（保留 toggleAutoRestockPricingMode 语义）。
    expect(block).toContain('name: "ShelfAutoRestock"');
    expect(block).toContain('name: "ShelfToggleAutoRestockMode"');
    expect(block).toContain('tone: "link"');
  });

  it("详情面板：空/满状态组件隐藏数量控件与滑条；详情内统一使用 addShopSlider（12/28 金/薄荷）；满态只给“去定价页”一个主操作", () => {
    const panel = read("assets/scripts/presentation/shop/ShopShelfDetailPanel.ts");
    const empty = read("assets/scripts/presentation/shop/ShopEmptyState.ts");
    expect(panel).toContain("disabled: !canRestock");
    // 空/满态由 ShopView 的纯映射分派到 EmptyState，不进入详情面板（所以不会生成任何 disabled 数量控件/滑条）。
    const view = read("assets/scripts/presentation/shop/ShopView.ts");
    const shelfBlock = view.slice(view.indexOf("private renderShelf"), view.indexOf("private renderCheckout"));
    expect(shelfBlock).toContain("if (mode === \"full\") {");
    expect(shelfBlock.indexOf("if (mode === \"full\")")).toBeLessThan(shelfBlock.indexOf("addShelfRestockDetail(root, layout, view, detail, callbacks)"));
    expect(panel).toContain("addShopSlider(");
    expect(panel).toContain('name: "RestockSlider"');
    expect(panel).toContain('name: "PriceSlider"');
    expect(panel).toContain('tone: "mint"');
    expect(panel).toContain('tone: "gold"');
    expect(panel).toContain("priceCentsToSliderFraction(detail.proposedPriceCents, detail.priceSliderMinCents, detail.priceSliderMaxCents)");
    expect(panel).toContain("callbacks.onPriceSlider(fraction)");
    expect(panel).toContain("拟设零售价");
    expect(panel).toContain("预计单件毛利");
    expect(panel).toContain("当前售价");
    expect(panel).toContain("下架未预留");
    expect(panel).toContain("确认定价");
    expect(panel).toContain("补货上架");
    expect(panel).toContain("一键补满");
    expect(panel).toContain("填满草稿");
    expect(panel).toContain("参考价+20%");
    expect(panel).toContain("进货价");
    // 空/满态由独立组件绘制（无滑条/无 disabled 堆叠）。
    expect(empty).toContain("addShopEmptyState");
    expect(empty).toContain("addShopButton");
    expect(empty).toContain("emphasis");
    // 文案在映射到的渲染块（空态只由 ShopEmptyState 显示，不是详情面板的 disabled 控件堆）。
    expect(view).toContain("当前筛选没有可补货商品");
    expect(view).toContain("addShopEmptyState(root, {");
  });

  it("真实 1280×559 触发 compact：ShopView 读取 view.getFrameSize() 的真实高度，不只看 1280×720 设计尺寸", () => {
    const view = read("assets/scripts/presentation/shop/ShopView.ts");
    expect(view).toContain("view.getFrameSize()");
    expect(view).toContain("frameHeight < 640");
    expect(view).toContain("computeShopLayout(this.viewport.width, height, compact)");
    expect(view).toContain("this.resolveLayout()");
    expect(view).toMatch(/squished/);
    // 所有页面都从 this.layout 取安全区（采购/补货/定价/库存/收银），不再硬编码 720 坐标。
    const layoutUses = view.match(/this\.layout/g)?.length ?? 0;
    expect(layoutUses).toBeGreaterThanOrEqual(4);
    expect(view).not.toContain("modal.height / 2 - 78");
    expect(view).not.toContain("this.layout = computeShopLayout(1280, 720)");
  });

  it("所有触摸节点都有 UITransform（TASK-009G 实拍发现：chip 缺 UITransform 会让 PointerEventDispatcher 报 cameraPriority null）", () => {
    const chip = read("assets/scripts/presentation/shop/ShopFilterBar.ts");
    expect(chip).toContain('import { EventTouch, Node, UITransform } from "cc";');
    expect(chip).toContain("node.addComponent(UITransform).setContentSize(item.box.width, item.box.height);");
    const primitives = read("assets/scripts/presentation/shop/ShopUiPrimitives.ts");
    const slider = read("assets/scripts/presentation/ui/ShopSliderControl.ts");
    const rows = read("assets/scripts/presentation/shop/ShopProductRow.ts");
    for (const [name, source] of [["primitives", primitives], ["slider", slider], ["rows", rows], ["chip", chip]] as const) {
      expect(source, `${name} 触摸监听前应设置 UITransform`).toContain("addComponent(UITransform).setContentSize(");
      expect(source, `${name} 注册触摸事件`).toContain(".on(Node.EventType.TOUCH_");
    }
    // 逐文件核对：凡出现 .on(Node.EventType.TOUCH 的文件，必须 import UITransform。
    for (const modulePath of NEW_MODULES) {
      const source = read(modulePath);
      if (source.includes(".on(Node.EventType.TOUCH") || source.includes(".on(Node.EventType.MOUSE_WHEEL")) {
        expect(source, `${modulePath} 缺少 UITransform import`).toContain("UITransform");
      }
    }
  });

  it("范围守卫：未改 ShopUiController / domain / save / settings / 其它 view；仅演示层 + 测试 + 文档证据", () => {
    const controller = read("assets/scripts/presentation/shop/ShopUiController.ts");
    // 控制器语义保持原样（本任务只改表现层）：核心方法的签名/结算入口均存在且未被改成 UI 状态机。
    expect(controller).toContain("public openPurchase(supplierId: string): boolean");
    expect(controller).toContain("public restockSelected(): boolean");
    expect(controller).toContain("public confirmShelfPrice(): boolean");
    expect(controller).toContain("public submitPurchase(): boolean");
    expect(controller).not.toContain("TASK-009G");
    // 不再引用已删除的旧 UI 常量名。
    expect(controller).not.toContain("ShopView.Row");
    // 新组件不直接调用领域层/存档/设置。
    for (const modulePath of NEW_MODULES) {
      const source = read(modulePath);
      expect(source, `${modulePath} 越权调用 domain`).not.toMatch(/from ["'][^"']*(domain|application\/save|application\/settings)/);
    }
  });

  it("TASK-016 采购滚动方向回归：content 随 offset 增大向上移动（+ offset），旧 - offset 会让顶部留空、末条滚不进来", () => {
    const primitives = read("assets/scripts/presentation/shop/ShopUiPrimitives.ts");
    expect(primitives).toContain("content.setPosition(0, spec.height / 2 - contentHeight / 2 + offset, 0)");
    expect(primitives).not.toContain("content.setPosition(0, spec.height / 2 - contentHeight / 2 - offset, 0)");
    // 滚动条 thumb 仍按 offset/max 自上而下移动（offset 0=顶部）。
    expect(primitives).toContain("const thumbTop = spec.height / 2 - 4 - travel * (offset / max);");
  });

  it("TASK-017 采购 UI：左列去缺货改 仅剩库存+已选；右列全库存进度条（当前薄荷/本次购买金）+ 图例 + 全条目", () => {
    const rows = read("assets/scripts/presentation/shop/ShopProductRow.ts");
    const panel = read("assets/scripts/presentation/shop/ShopCartPanel.ts");
    const view = read("assets/scripts/presentation/shop/ShopView.ts");
    const controller = read("assets/scripts/presentation/shop/ShopUiController.ts");
    expect(rows).not.toContain("availabilityLabel");
    expect(rows).not.toContain("procurement_total");
    expect(rows).toContain("仅剩库存 ${line.ownedQuantity}${line.unit}");
    expect(rows).toContain("已选 ${line.selectedQuantity}");
    expect(rows).toContain("resolveShopRowStyle(undefined, selected)");
    expect(panel).toContain("库存进度 · 已选 ${view.cartLines.length} 种 ${view.draftQuantity} 件");
    expect(panel).toContain("view.lines.forEach");
    expect(panel).toContain("StockBarCurrent");
    expect(panel).toContain("StockBarAdded");
    expect(panel).toContain("现有 ${line.ownedQuantity} → 购后 ${after}${line.unit}");
    expect(panel).toContain("当前库存");
    expect(panel).toContain("本次购买");
    expect(panel).toContain("按总容量 ${scale} 件计");
    expect(panel).toContain("onSelectItem");
    expect(panel).not.toContain("CartMinus");
    expect(panel).not.toContain("PurchaseCartEmptyTitle");
    expect(view).toContain("onSelectItem");
    expect(controller).toContain("stockReferenceQuantity: procurementReference");
  });
});
