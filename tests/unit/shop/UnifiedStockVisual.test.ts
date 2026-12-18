import { describe, expect, it } from "vitest";
import {
  availabilityLabel,
  classifyAvailability,
  classifyContainerCapacity,
} from "../../../assets/scripts/presentation/shop/StockStatus";

describe("TASK-006B B14–B15 统一库存视觉语义", () => {
  it("有货/低库存/缺货共用集中阈值，充足不因达到阈值映射为容器满", () => {
    expect(classifyAvailability("procurement_total", 0, 40)).toBe("out");
    expect(classifyAvailability("procurement_total", 10, 40)).toBe("low");
    expect(classifyAvailability("procurement_total", 11, 40)).toBe("sufficient");
    expect(classifyAvailability("warehouse_available", 10, 40)).toBe("low");
    expect(classifyAvailability("warehouse_available", 11, 40)).toBe("sufficient");
    expect(classifyAvailability("warehouse_available", 40, 40)).toBe("sufficient");
    expect(classifyAvailability("shelf_sellable", 0, 40)).toBe("out");
    expect(classifyAvailability("shelf_sellable", 4, 40)).toBe("low");
    expect(classifyAvailability("shelf_sellable", 25, 40)).toBe("sufficient");
  });
  it("采购总库存、仓库、货架可售与容器容量分别表达，预留不显示为可售", () => {
    // 仓库10、货架0：总库存有货，但货架可售为缺货。
    expect(availabilityLabel(classifyAvailability("procurement_total", 10 + 0, 200), "procurement_total")).toBe("库存不足");
    expect(availabilityLabel(classifyAvailability("shelf_sellable", 0, 40), "shelf_sellable")).toBe("货架缺货");
    // 货架6、预留6：仍实际有货，但当前可售0；独立显示预留。
    expect(availabilityLabel(classifyAvailability("shelf_sellable", 6 - 6, 40), "shelf_sellable")).toBe("货架缺货");
    const reserved = { shelfQuantity: 6, reservedQuantity: 6 };
    expect(reserved.shelfQuantity - reserved.reservedQuantity).toBe(0);
    // 混放整架40/40仅容器满；水20、辣条15充足，饼干5不足。
    expect(classifyContainerCapacity(40, 40)).toBe("full");
    expect([20, 15, 5].map((q) => classifyAvailability("shelf_sellable", q, 40))).toEqual(["sufficient", "sufficient", "low"]);
    expect(classifyContainerCapacity(39, 40)).toBe("normal");
    expect(availabilityLabel("low", "warehouse_available")).toBe("库存不足");
  });
});
