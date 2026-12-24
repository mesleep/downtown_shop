import { describe, expect, it } from "vitest";
import {
  applyWorldDepthOrder,
  buildWorldDepthOrder,
  classifyWorldNodeName,
  compareWorldDepth,
  normalizeWorldDepthY,
  type WorldDepthDecision,
  type WorldDepthEntry,
  type WorldDepthOrderableNode,
} from "../../../assets/scripts/presentation/world/WorldDepthOrder";

/** 轻量假节点：实现 applyWorldDepthOrder 所需的结构接口，并统计不必要的重排次数。 */
class FakeNode implements WorldDepthOrderableNode {
  public readonly position = { x: 0, y: 0, z: 0 };
  public siblings: FakeNode[] = [];
  public setSiblingIndexCalls = 0;
  public readonly name: string;

  public constructor(name: string, y: number) {
    this.name = name;
    this.position.y = y;
  }

  public getSiblingIndex(): number {
    const index = this.siblings.indexOf(this);
    if (index < 0) throw new Error(`${this.name} 未挂到假父节点`);
    return index;
  }

  public setSiblingIndex(index: number): void {
    this.setSiblingIndexCalls += 1;
    const current = this.getSiblingIndex();
    if (current === index) return;
    this.siblings.splice(current, 1);
    const bounded = Math.max(0, Math.min(index, this.siblings.length));
    this.siblings.splice(bounded, 0, this);
  }
}

function makeScene(): FakeNode[] {
  const children: FakeNode[] = [];
  const add = (name: string, y: number): FakeNode => {
    const node = new FakeNode(name, y);
    node.siblings = children;
    children.push(node);
    return node;
  };
  // 复刻 TASK-009F 前 WorldView.root 的实际初始顺序：底图 → 场景标签 → 玩家 → 员工/顾客已是后加。
  add("PixelSceneBackground", 0);
  add("shelf_snacks_label", 400);
  add("counter_label", 130);
  add("exit_door_label", 60);
  add("Player", 100);
  add("Employee", 210);
  add("Customer_c1", 160);
  add("Customer_c2", 60);
  add("Customer_c3", 260);
  add("PlayerLabel", 182);
  add("EmployeeLabel", 185);
  add("CustomerLabel_c1", 136);
  add("CustomerLabel_c2", 36);
  add("CustomerLabel_c3", 236);
  add("FutureOverlay", 10);
  return children;
}

describe("TASK-009F 世界层 z-order 纯排序（背景 < 角色按 y < 标签 < 其它）", () => {
  it("节点命名契约：底图 / 角色 / 标签 / 其它分类正确，CustomerLabel_ 不算角色", () => {
    expect(classifyWorldNodeName("PixelSceneBackground")).toBe("background");
    expect(classifyWorldNodeName("MapGraphics")).toBe("background");
    expect(classifyWorldNodeName("SeasonDecorationLayer")).toBe("background");
    expect(classifyWorldNodeName("Player")).toBe("character");
    expect(classifyWorldNodeName("Employee")).toBe("character");
    expect(classifyWorldNodeName("Customer_c1")).toBe("character");
    expect(classifyWorldNodeName("CustomerLabel_c1")).toBe("label");
    expect(classifyWorldNodeName("PlayerLabel")).toBe("label");
    expect(classifyWorldNodeName("EmployeeLabel")).toBe("label");
    for (const sceneLabel of ["shelf_snacks_label", "counter_label", "exit_door_label", "notice_board_label"]) {
      expect(classifyWorldNodeName(sceneLabel), sceneLabel).toBe("label");
    }
    expect(buildWorldDepthOrder([
      { name: "PixelSceneBackground", y: 0, order: 0 }, { name: "SeasonDecorationLayer", y: 0, order: 1 },
      { name: "Player", y: 100, order: 2 }, { name: "FutureOverlay", y: 0, order: 3 },
    ]).map((x) => x.name)).toEqual(["PixelSceneBackground", "SeasonDecorationLayer", "Player", "FutureOverlay"]);
    for (const other of ["", "WorldView", "Customer", "DebugHud", "FutureOverlay"]) {
      expect(classifyWorldNodeName(other), other).toBe("other");
    }
  });

  it("场景顺序：底图最底，角色按 y 从高到低（高 y 在后），所有标签在全部角色之上，其它节点最后", () => {
    const initial = makeScene();
    const names = initial.map((node) => node.name);
    const entries: WorldDepthEntry[] = names.map((name, order) => ({ name, y: initial[order]?.position.y ?? 0, order }));
    const ordered = buildWorldDepthOrder(entries);
    expect(ordered.map((entry) => entry.name)).toEqual([
      "PixelSceneBackground",
      // 角色：y 260 → 210 → 160 → 100 → 60
      "Customer_c3",
      "Employee",
      "Customer_c1",
      "Player",
      "Customer_c2",
      // 标签：保持创建顺序，与各自 y 无关
      "shelf_snacks_label",
      "counter_label",
      "exit_door_label",
      "PlayerLabel",
      "EmployeeLabel",
      "CustomerLabel_c1",
      "CustomerLabel_c2",
      "CustomerLabel_c3",
      // 未知层保持原顺序、留在最后
      "FutureOverlay",
    ]);
    // 原数组不被排序修改。
    expect(entries.map((entry) => entry.name)).toEqual(names);
    const kinds = ordered.map((entry) => entry.kind);
    expect(kinds[0]).toBe("background");
    expect(kinds.at(-1)).toBe("other");
  });

  it("标签永远在全部角色之后（与标签自身 y 无关）；角色间严格按 y 降序", () => {
    const initial = makeScene();
    const entries: WorldDepthEntry[] = initial.map((node, order) => ({
      name: node.name,
      y: node.position.y,
      order,
    }));
    const ordered = buildWorldDepthOrder(entries);
    const lastCharacter = ordered.map((entry) => entry.kind).lastIndexOf("character");
    const firstLabel = ordered.map((entry) => entry.kind).indexOf("label");
    expect(firstLabel).toBeGreaterThan(lastCharacter);
    const characters = ordered.filter((entry) => entry.kind === "character");
    for (let i = 1; i < characters.length; i += 1) {
      expect((characters[i - 1] as WorldDepthDecision).y).toBeGreaterThanOrEqual((characters[i] as WorldDepthDecision).y);
    }
    const labels = ordered.filter((entry) => entry.kind === "label").map((entry) => entry.name);
    expect(labels).toEqual([
      "shelf_snacks_label", "counter_label", "exit_door_label",
      "PlayerLabel", "EmployeeLabel", "CustomerLabel_c1", "CustomerLabel_c2", "CustomerLabel_c3",
    ]);
  });

  it("同 y 角色按原始兄弟顺序稳定；NaN y 归零后参与排序；含非法 y 不抛错", () => {
    const entries: WorldDepthEntry[] = [
      { name: "Player", y: 100, order: 0 },
      { name: "Customer_a", y: 100, order: 1 },
      { name: "Customer_b", y: 150, order: 2 },
      { name: "Customer_nan", y: Number.NaN, order: 3 },
      { name: "Customer_zero", y: 0, order: 4 },
    ];
    const ordered = buildWorldDepthOrder(entries);
    expect(ordered.map((entry) => entry.name)).toEqual(["Customer_b", "Player", "Customer_a", "Customer_nan", "Customer_zero"]);
    expect(normalizeWorldDepthY(Number.NaN)).toBe(0);
    expect(normalizeWorldDepthY(Number.POSITIVE_INFINITY)).toBe(0);
    expect(normalizeWorldDepthY(-12.5)).toBe(-12.5);
    // 比较器：高 y 是“更靠后”（负值 = 先画）。
    const high: WorldDepthDecision = { name: "Customer_high", y: 200, order: 0, kind: "character" };
    const low: WorldDepthDecision = { name: "Customer_low", y: 50, order: 1, kind: "character" };
    expect(compareWorldDepth(high, low)).toBeLessThan(0);
    expect(compareWorldDepth(low, high)).toBeGreaterThan(0);
  });

  it("applyWorldDepthOrder 就地把假节点列表排成契约顺序，且幂等（第二次不再 setSiblingIndex）", () => {
    const children = makeScene();
    applyWorldDepthOrder(children);
    expect(children.map((node) => node.name)).toEqual([
      "PixelSceneBackground",
      "Customer_c3",
      "Employee",
      "Customer_c1",
      "Player",
      "Customer_c2",
      "shelf_snacks_label",
      "counter_label",
      "exit_door_label",
      "PlayerLabel",
      "EmployeeLabel",
      "CustomerLabel_c1",
      "CustomerLabel_c2",
      "CustomerLabel_c3",
      "FutureOverlay",
    ]);
    // 第一次重排后每个节点下标一致。
    children.forEach((node, index) => expect(node.getSiblingIndex()).toBe(index));
    const callsAfterFirst = children.reduce((sum, node) => sum + node.setSiblingIndexCalls, 0);
    expect(callsAfterFirst).toBeGreaterThan(0);
    applyWorldDepthOrder(children);
    const callsAfterSecond = children.reduce((sum, node) => sum + node.setSiblingIndexCalls, 0);
    expect(callsAfterSecond).toBe(callsAfterFirst);
    expect(children.map((node) => node.name)).toEqual(children.map((node) => node.name));
  });

  it("空列表/单节点是 no-op；重排不改节点 y（锚点/位置）", () => {
    expect(() => applyWorldDepthOrder([])).not.toThrow();
    const only = new FakeNode("Player", 123);
    only.siblings = [only];
    applyWorldDepthOrder([only]);
    expect(only.getSiblingIndex()).toBe(0);
    expect(only.setSiblingIndexCalls).toBe(0);
    const children = makeScene();
    const before = children.map((node) => [node.name, node.position.y] as const);
    applyWorldDepthOrder(children);
    expect(new Map(children.map((node) => [node.name, node.position.y] as const))).toEqual(new Map(before));
  });
});

describe("TASK-012C 街区运行时立面/前坪装饰层级", () => {
  it("TownBase_ 作背景层、TownProp_ 与角色按 y 排序、TownUpper_ 在角色/标签之后", () => {
    expect(classifyWorldNodeName("TownBase_ShopFacade")).toBe("background");
    expect(classifyWorldNodeName("TownBase_Wholesale")).toBe("background");
    expect(classifyWorldNodeName("TownProp_ext_default_plant")).toBe("character");
    expect(classifyWorldNodeName("TownUpper_ShopDoor")).toBe("other");
    expect(classifyWorldNodeName("TownUpper_DoorHighlight")).toBe("other");
    const ordered = buildWorldDepthOrder([
      { name: "TownBase_ShopFacade", y: 992, order: 0 },
      { name: "Player", y: 800, order: 1 },
      { name: "TownProp_ext_default_bike", y: 800, order: 2 },
      { name: "TownProp_ext_default_plant", y: 816, order: 3 },
      { name: "TownUpper_ShopSign", y: 1040, order: 4 },
      { name: "TownUpper_DoorPrompt", y: 840, order: 5 },
    ]);
    expect(ordered.map((entry) => entry.name)).toEqual([
      "TownBase_ShopFacade",
      "TownProp_ext_default_plant", // y 816 higher → further back before Player y 800
      "Player",
      "TownProp_ext_default_bike", // same y 800, stable order: Player index1 before prop index2
      "TownUpper_ShopSign",
      "TownUpper_DoorPrompt",
    ]);
  });
});
