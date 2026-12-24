/**
 * TASK-011A — default-store-layout.json 的内置 TS 镜像（fallback）。
 *
 * 唯一内容来源仍是 resources/configs/default-store-layout.json；本镜像只在资源未随配置加载
 * （旧构建/纯 Node 单测）时回退，并由 tests/unit/layout/StoreLayoutDefaults.test.ts 断言与 JSON 完全一致。
 *
 * 默认布局坐标推导（16px 网格；gridX/gridY 为占地外接矩形左下角格；world 960×704 = 60×44 格）：
 * - 现有 baked 货架 y=420..480（高 60）。取 4 行 = 64px、gridY=26 → 世界 y=416..480，
 *   保留底边贴齐 420→480 区间；交互点 y = 416 - 26 = 390，与 locations.json 的烘焙交互点 y=390 相同。
 * - 零食货架 baked x=140..360（宽 220，中心 250）→ 13 列=208px、gridX=9 → x=144..352，中心 248。
 * - 日用品货架 baked x=480..700（宽 220，中心 590）→ 14 列=224px、gridX=30 → x=480..704，中心 592。
 * - 文具货架 baked x=760..910（宽 150，中心 835）→ 10 列=160px、gridX=47 → x=752..912，中心 832。
 *   三组默认摆放的占地中心与烘焙中心偏差均 ≤3px、边缘偏差 ≤12px，且彼此/与固定区域不重叠。
 * - 墙、收银台、库存区矩形逐值复制 locations.json；入口 rect 取南墙门洞 x=400..560（宽 10 格）
 *   向店内延伸 6 格（y=0..96，覆盖出口交互半径 55 的最远端 y=87），入口 accessPoint = 出口位置 (480,32)。
 * - 默认 rotation 全为 0、level 全为 1；6 种装饰只进目录，不预置到新局。
 */
import type { StoreLayoutDefinition } from "./StoreLayoutTypes";
import { validateStoreLayoutResource } from "./StoreLayoutRules";

/** 与 default-store-layout.json 逐字段一致的原始镜像（未校验的 JSON 数据）。 */
export const BUILTIN_STORE_LAYOUT_RESOURCE: unknown = {
  "schemaVersion": 1,
  "gridSize": 16,
  "world": {
    "width": 960,
    "height": 704
  },
  "fixedRegions": [
    {
      "id": "wall_top",
      "kind": "wall",
      "displayName": "北侧墙体",
      "rect": {
        "x": 0,
        "y": 680,
        "width": 960,
        "height": 24
      }
    },
    {
      "id": "wall_left",
      "kind": "wall",
      "displayName": "西侧墙体",
      "rect": {
        "x": 0,
        "y": 0,
        "width": 24,
        "height": 704
      }
    },
    {
      "id": "wall_right",
      "kind": "wall",
      "displayName": "东侧墙体",
      "rect": {
        "x": 936,
        "y": 0,
        "width": 24,
        "height": 704
      }
    },
    {
      "id": "wall_bottom_left",
      "kind": "wall",
      "displayName": "南侧左墙",
      "rect": {
        "x": 0,
        "y": 0,
        "width": 400,
        "height": 24
      }
    },
    {
      "id": "wall_bottom_right",
      "kind": "wall",
      "displayName": "南侧右墙",
      "rect": {
        "x": 560,
        "y": 0,
        "width": 400,
        "height": 24
      }
    },
    {
      "id": "entrance",
      "kind": "entrance",
      "displayName": "入口",
      "rect": {
        "x": 400,
        "y": 0,
        "width": 160,
        "height": 96
      },
      "accessPoint": {
        "x": 480,
        "y": 32,
        "radius": 55
      }
    },
    {
      "id": "checkout_counter",
      "kind": "checkout",
      "displayName": "收银台",
      "rect": {
        "x": 640,
        "y": 110,
        "width": 230,
        "height": 70
      },
      "accessPoint": {
        "x": 755,
        "y": 85,
        "radius": 70
      }
    },
    {
      "id": "storage_rack",
      "kind": "storage",
      "displayName": "库存区",
      "rect": {
        "x": 120,
        "y": 120,
        "width": 180,
        "height": 130
      },
      "accessPoint": {
        "x": 210,
        "y": 95,
        "radius": 70
      }
    }
  ],
  "modules": [
    {
      "id": "shelf_snacks",
      "kind": "shelf",
      "displayName": "零食货架",
      "footprint": {
        "cellsX": 13,
        "cellsY": 4
      },
      "spriteAssetId": "art/store/modules/shelf_snacks",
      "rotatable": true,
      "productCategories": [
        "category_snacks"
      ],
      "shelfContainerId": "shop_shelf_snacks",
      "interactionPoint": {
        "x": 104,
        "y": -26,
        "radius": 70
      }
    },
    {
      "id": "shelf_daily",
      "kind": "shelf",
      "displayName": "日用品货架",
      "footprint": {
        "cellsX": 14,
        "cellsY": 4
      },
      "spriteAssetId": "art/store/modules/shelf_daily",
      "rotatable": true,
      "productCategories": [
        "category_drinks",
        "category_food"
      ],
      "shelfContainerId": "shop_shelf_daily",
      "interactionPoint": {
        "x": 112,
        "y": -26,
        "radius": 70
      }
    },
    {
      "id": "shelf_stationery",
      "kind": "shelf",
      "displayName": "文具货架",
      "footprint": {
        "cellsX": 10,
        "cellsY": 4
      },
      "spriteAssetId": "art/store/modules/shelf_stationery",
      "rotatable": true,
      "productCategories": [
        "category_stationery"
      ],
      "shelfContainerId": "shop_shelf_stationery",
      "interactionPoint": {
        "x": 80,
        "y": -26,
        "radius": 70
      }
    },
    {
      "id": "deco_plant",
      "kind": "decoration",
      "displayName": "绿植",
      "footprint": {
        "cellsX": 2,
        "cellsY": 2
      },
      "spriteAssetId": "art/store/modules/deco_plant",
      "rotatable": false,
      "tags": [
        "green",
        "nature"
      ],
      "effects": [
        {
          "kind": "local_patience_bonus",
          "targetTags": [
            "snack",
            "drink"
          ],
          "radiusCells": 3,
          "valueBps": 1000,
          "capBps": 2000
        }
      ]
    },
    {
      "id": "deco_warm_lamp",
      "kind": "decoration",
      "displayName": "暖灯",
      "footprint": {
        "cellsX": 1,
        "cellsY": 1
      },
      "spriteAssetId": "art/store/modules/deco_warm_lamp",
      "rotatable": false,
      "tags": [
        "light",
        "warm"
      ],
      "effects": [
        {
          "kind": "local_price_multiplier",
          "targetTags": [
            "drink"
          ],
          "radiusCells": 4,
          "valueBps": 500,
          "capBps": 1500
        }
      ]
    },
    {
      "id": "deco_flower_stand",
      "kind": "decoration",
      "displayName": "花架",
      "footprint": {
        "cellsX": 2,
        "cellsY": 2
      },
      "spriteAssetId": "art/store/modules/deco_flower_stand",
      "rotatable": true,
      "tags": [
        "flower",
        "nature"
      ],
      "effects": [
        {
          "kind": "local_purchase_weight",
          "targetTags": [
            "drink",
            "snack"
          ],
          "radiusCells": 3,
          "valueBps": 1000,
          "capBps": 2000
        }
      ]
    },
    {
      "id": "deco_signboard",
      "kind": "decoration",
      "displayName": "招牌",
      "footprint": {
        "cellsX": 4,
        "cellsY": 1
      },
      "spriteAssetId": "art/store/modules/deco_signboard",
      "rotatable": true,
      "tags": [
        "sign",
        "brand"
      ],
      "effects": []
    },
    {
      "id": "deco_rug",
      "kind": "decoration",
      "displayName": "地毯",
      "footprint": {
        "cellsX": 4,
        "cellsY": 3
      },
      "spriteAssetId": "art/store/modules/deco_rug",
      "rotatable": true,
      "tags": [
        "rug",
        "floor",
        "cozy"
      ],
      "effects": []
    },
    {
      "id": "deco_drink_display",
      "kind": "decoration",
      "displayName": "饮料陈列",
      "footprint": {
        "cellsX": 2,
        "cellsY": 3
      },
      "spriteAssetId": "art/store/modules/deco_drink_display",
      "rotatable": true,
      "tags": [
        "drink",
        "display"
      ],
      "effects": [
        {
          "kind": "local_purchase_weight",
          "targetTags": [
            "drink"
          ],
          "radiusCells": 3,
          "valueBps": 1000,
          "capBps": 2000
        }
      ]
    }
  ],
  "defaultLayout": {
    "schemaVersion": 1,
    "instances": [
      {
        "id": "shelf_daily_main",
        "catalogId": "shelf_daily",
        "kind": "shelf",
        "gridX": 30,
        "gridY": 26,
        "rotation": 0,
        "level": 1
      },
      {
        "id": "shelf_snacks_main",
        "catalogId": "shelf_snacks",
        "kind": "shelf",
        "gridX": 9,
        "gridY": 26,
        "rotation": 0,
        "level": 1
      },
      {
        "id": "shelf_stationery_main",
        "catalogId": "shelf_stationery",
        "kind": "shelf",
        "gridX": 47,
        "gridY": 26,
        "rotation": 0,
        "level": 1
      }
    ]
  }
};

let builtinDefinition: StoreLayoutDefinition | null = null;

/**
 * 内置镜像回退：default-store-layout.json 未加载时使用；config 层会记录
 * STORE_LAYOUT_RESOURCE_MISSING_BUILTIN_FALLBACK 诊断，不静默。
 * 与 JSON 资源的一致性由测试保证（canonicalJson 逐字段相等）。
 */
export function getBuiltinStoreLayoutDefinition(): StoreLayoutDefinition {
  if (builtinDefinition === null) {
    const result = validateStoreLayoutResource(BUILTIN_STORE_LAYOUT_RESOURCE);
    if (result.definition === null) {
      const detail = result.issues.map((item) => `${item.code}@${item.path}: ${item.message}`).join("; ");
      throw new Error(`BUILTIN_STORE_LAYOUT_INVALID: ${detail}`);
    }
    builtinDefinition = result.definition;
  }
  return builtinDefinition;
}
