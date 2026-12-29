/**
 * TASK-011A / TASK-012D / TASK-025 — default-store-layout.json（schemaVersion 3）的内置 TS 镜像（fallback）。
 *
 * 唯一内容来源仍是 resources/configs/default-store-layout.json；本镜像只在资源未随配置加载
 * （旧构建/纯 Node 单测）时回退，并由 tests/unit/layout/StoreLayoutDefaults.test.ts 断言与 JSON 完全一致。
 *
 * 室内（area=interior, spaceId=shop_floor）默认坐标沿用 TASK-011A（16px 网格；world 960×704 = 60×44 格）：
 * - 现有 baked 货架 y=420..480（高 60）。取 4 行 = 64px、gridY=26 → 世界 y=416..480；
 *   交互点 y = 416 - 26 = 390，与 locations.json 的烘焙交互点 y=390 相同。
 * - 零食货架 13×4、gridX=9 → x=144..352（烘焙 140..360）；日用品 14×4、gridX=30 → x=480..704（烘焙 480..700）；
 *   文具 10×4、gridX=47 → x=752..912（烘焙 760..910）。默认 rotation=0、level=1。
 * - 墙、收银台、库存区矩形逐值复制 locations.json；入口 rect 取南墙门洞 x=400..560 向店内延伸 6 格；
 *   entrance.accessPoint 对齐 TASK-012B 室内门锚点 (480,104,r56)（圆心在 rect 外 8px，交互圆覆盖门口）。
 *
 * 店外（TASK-012D，schemaVersion 3；世界 2048×1536，y 向上，16px 网格）：
 * - 自店外立面 base 320×192：x=544..864, y=896..1088；前坪 384×128：x=512..896, y=768..896（24×8 格，origin (512,768)）；
 *   主路 y=640..768 紧邻前坪南侧 → 前坪边界本身保证模块不进入主路。门锚点/站位 (704,880)。
 * - 门净空（禁止前坪模块占用）：x=656..752, y=768..896 整列 96×128（含门锚点，覆盖门前 96×96 净空）。
 * - facade 固定槽位（世界 rect；facade 实例 gridX/gridY = floor(rect.x/16), floor(rect.y/16) 作为规范锚点，rotation 恒 0）：
 *   signboard (640,1024,128,32)；awning (624,936,160,64)；doorlamp (648,936,32,32)；
 *   window_left (560,936,64,64)；window_right (784,936,64,64)；door_mat (680,880,48,16)。
 *   window_left / window_right 共享候选 ext_window_goods / ext_window_flowers（catalog.slotIds 同时列两槽）。
 * - 前坪默认模块（gridX/gridY 相对 origin (512,768)；均在净空列 x=656..752 之外）：
 *   ext_default_plant ext_pot_plant 2×3 gx=1,gy=3 → x528..560,y816..864；
 *   ext_default_bench ext_bench 4×2 gx=1,gy=0 → x528..592,y768..800；
 *   ext_default_bike ext_bike 4×3 gx=20,gy=2 → x832..896,y800..848。
 * - 前坪 6 种 catalog 均允许 0/90/180/270（90/270 占格互换）；facade 槽位不旋转。
 * - 店外装饰效果（TASK-012E；由纯解析器 StoreLayoutEffects.resolveExterior 消费，不改变下方几何）：
 *   招牌三类 footfall_weight 500；门灯两类 shop_attraction 300；门垫/盆栽 shop_attraction 100；长椅 200；
 *   菜单牌 shop_attraction 400；花箱 first_purchase_intent 200；饮料桶 first_purchase_intent 400；
 *   自行车 footfall_weight 100；雨棚（红/米色）与橱窗（杂货/花艺）保持 effects=[] 纯外观。
 *   所有店外效果 radiusCells=8；attraction 系 capBps=1500，first_purchase_intent capBps=500。
 */
import type { StoreLayoutDefinition } from "./StoreLayoutTypes";
import { validateStoreLayoutResource } from "./StoreLayoutRules";

/** 与 default-store-layout.json 逐字段一致的原始镜像（未校验的 JSON 数据）。 */
export const BUILTIN_STORE_LAYOUT_RESOURCE: unknown = {
  "schemaVersion": 3,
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
        "y": 104,
        "radius": 56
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
  "extensions": [
    {
      "id": "north_bay",
      "displayName": "北侧扩建区",
      "rect": {
        "x": 384,
        "y": 576,
        "width": 192,
        "height": 96
      },
      "costCents": 12000,
      "legacyGranted": true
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
      },
      "area": "interior",
      "spaceId": "shop_floor",
      "shelfCapacity": 40,
      "shelfSpecCostCents": 0,
      "shelfEnforceCategories": false,
      "artKey": "shelf_snacks"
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
      },
      "area": "interior",
      "spaceId": "shop_floor",
      "shelfCapacity": 40,
      "shelfSpecCostCents": 0,
      "shelfEnforceCategories": false,
      "artKey": "shelf_daily"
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
      },
      "area": "interior",
      "spaceId": "shop_floor",
      "shelfCapacity": 40,
      "shelfSpecCostCents": 0,
      "shelfEnforceCategories": false,
      "artKey": "shelf_stationery"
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
      ],
      "area": "interior",
      "spaceId": "shop_floor",
      "artKey": "deco_plant"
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
      ],
      "area": "interior",
      "spaceId": "shop_floor",
      "artKey": "deco_warm_lamp"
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
      ],
      "area": "interior",
      "spaceId": "shop_floor",
      "artKey": "deco_flower_stand"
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
      "effects": [],
      "area": "interior",
      "spaceId": "shop_floor",
      "artKey": "deco_signboard"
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
      "effects": [],
      "area": "interior",
      "spaceId": "shop_floor",
      "artKey": "deco_rug"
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
      ],
      "area": "interior",
      "spaceId": "shop_floor",
      "artKey": "deco_drink_display"
    },
    {
      "id": "ext_pot_plant",
      "kind": "decoration",
      "displayName": "盆栽绿植",
      "footprint": {
        "cellsX": 2,
        "cellsY": 3
      },
      "spriteAssetId": "deco_pot_plant",
      "rotatable": true,
      "area": "exterior",
      "spaceId": "shop_frontage",
      "tags": [
        "exterior",
        "frontage",
        "plant"
      ],
      "effects": [
        {
          "kind": "shop_attraction",
          "targetTags": [
            "customer"
          ],
          "radiusCells": 8,
          "valueBps": 100,
          "capBps": 1500
        }
      ],
      "artKey": "ext_pot_plant"
    },
    {
      "id": "ext_pot_flower",
      "kind": "decoration",
      "displayName": "盆栽鲜花",
      "footprint": {
        "cellsX": 2,
        "cellsY": 3
      },
      "spriteAssetId": "deco_pot_flower",
      "rotatable": true,
      "area": "exterior",
      "spaceId": "shop_frontage",
      "tags": [
        "exterior",
        "frontage",
        "flower"
      ],
      "effects": [
        {
          "kind": "first_purchase_intent",
          "targetTags": [
            "customer"
          ],
          "radiusCells": 8,
          "valueBps": 200,
          "capBps": 500
        }
      ],
      "artKey": "ext_pot_flower"
    },
    {
      "id": "ext_bench",
      "kind": "decoration",
      "displayName": "木长椅",
      "footprint": {
        "cellsX": 4,
        "cellsY": 2
      },
      "spriteAssetId": "deco_bench",
      "rotatable": true,
      "area": "exterior",
      "spaceId": "shop_frontage",
      "tags": [
        "exterior",
        "frontage",
        "bench"
      ],
      "effects": [
        {
          "kind": "shop_attraction",
          "targetTags": [
            "customer"
          ],
          "radiusCells": 8,
          "valueBps": 200,
          "capBps": 1500
        }
      ],
      "artKey": "ext_bench"
    },
    {
      "id": "ext_bike",
      "kind": "decoration",
      "displayName": "自行车",
      "footprint": {
        "cellsX": 4,
        "cellsY": 3
      },
      "spriteAssetId": "deco_bike",
      "rotatable": true,
      "area": "exterior",
      "spaceId": "shop_frontage",
      "tags": [
        "exterior",
        "frontage",
        "bike"
      ],
      "effects": [
        {
          "kind": "footfall_weight",
          "targetTags": [
            "shop"
          ],
          "radiusCells": 8,
          "valueBps": 100,
          "capBps": 1500
        }
      ],
      "artKey": "ext_bike"
    },
    {
      "id": "ext_menu_board",
      "kind": "decoration",
      "displayName": "菜单牌",
      "footprint": {
        "cellsX": 2,
        "cellsY": 3
      },
      "spriteAssetId": "deco_menu_board",
      "rotatable": true,
      "area": "exterior",
      "spaceId": "shop_frontage",
      "tags": [
        "exterior",
        "frontage",
        "menu_board"
      ],
      "effects": [
        {
          "kind": "shop_attraction",
          "targetTags": [
            "customer"
          ],
          "radiusCells": 8,
          "valueBps": 400,
          "capBps": 1500
        }
      ],
      "artKey": "ext_menu_board"
    },
    {
      "id": "ext_drink_barrel",
      "kind": "decoration",
      "displayName": "饮料桶",
      "footprint": {
        "cellsX": 2,
        "cellsY": 3
      },
      "spriteAssetId": "deco_drink_barrel",
      "rotatable": true,
      "area": "exterior",
      "spaceId": "shop_frontage",
      "tags": [
        "exterior",
        "frontage",
        "drink_barrel"
      ],
      "effects": [
        {
          "kind": "first_purchase_intent",
          "targetTags": [
            "customer"
          ],
          "radiusCells": 8,
          "valueBps": 400,
          "capBps": 500
        }
      ],
      "artKey": "ext_drink_barrel"
    },
    {
      "id": "ext_sign_warm",
      "kind": "decoration",
      "displayName": "暖色木招牌",
      "footprint": {
        "cellsX": 8,
        "cellsY": 2
      },
      "spriteAssetId": "shop_sign_warm",
      "rotatable": false,
      "area": "exterior",
      "spaceId": "shop_facade",
      "slotIds": [
        "signboard"
      ],
      "tags": [
        "facade",
        "signboard",
        "warm"
      ],
      "effects": [
        {
          "kind": "footfall_weight",
          "targetTags": [
            "shop"
          ],
          "radiusCells": 8,
          "valueBps": 500,
          "capBps": 1500
        }
      ],
      "artKey": "ext_sign_warm"
    },
    {
      "id": "ext_sign_lightbox",
      "kind": "decoration",
      "displayName": "灯箱招牌",
      "footprint": {
        "cellsX": 8,
        "cellsY": 2
      },
      "spriteAssetId": "shop_sign_lightbox",
      "rotatable": false,
      "area": "exterior",
      "spaceId": "shop_facade",
      "slotIds": [
        "signboard"
      ],
      "tags": [
        "facade",
        "signboard",
        "lightbox"
      ],
      "effects": [
        {
          "kind": "footfall_weight",
          "targetTags": [
            "shop"
          ],
          "radiusCells": 8,
          "valueBps": 500,
          "capBps": 1500
        }
      ],
      "artKey": "ext_sign_lightbox"
    },
    {
      "id": "ext_sign_cloth",
      "kind": "decoration",
      "displayName": "布艺招牌",
      "footprint": {
        "cellsX": 8,
        "cellsY": 2
      },
      "spriteAssetId": "shop_sign_cloth",
      "rotatable": false,
      "area": "exterior",
      "spaceId": "shop_facade",
      "slotIds": [
        "signboard"
      ],
      "tags": [
        "facade",
        "signboard",
        "cloth"
      ],
      "effects": [
        {
          "kind": "footfall_weight",
          "targetTags": [
            "shop"
          ],
          "radiusCells": 8,
          "valueBps": 500,
          "capBps": 1500
        }
      ],
      "artKey": "ext_sign_cloth"
    },
    {
      "id": "ext_awning_red",
      "kind": "decoration",
      "displayName": "红色雨棚",
      "footprint": {
        "cellsX": 10,
        "cellsY": 4
      },
      "spriteAssetId": "shop_awning_red",
      "rotatable": false,
      "area": "exterior",
      "spaceId": "shop_facade",
      "slotIds": [
        "awning"
      ],
      "tags": [
        "facade",
        "awning",
        "red"
      ],
      "effects": [],
      "artKey": "ext_awning_red"
    },
    {
      "id": "ext_awning_cream",
      "kind": "decoration",
      "displayName": "米色雨棚",
      "footprint": {
        "cellsX": 10,
        "cellsY": 4
      },
      "spriteAssetId": "shop_awning_cream",
      "rotatable": false,
      "area": "exterior",
      "spaceId": "shop_facade",
      "slotIds": [
        "awning"
      ],
      "tags": [
        "facade",
        "awning",
        "cream"
      ],
      "effects": [],
      "artKey": "ext_awning_cream"
    },
    {
      "id": "ext_lamp_lantern",
      "kind": "decoration",
      "displayName": "灯笼门灯",
      "footprint": {
        "cellsX": 2,
        "cellsY": 2
      },
      "spriteAssetId": "shop_lamp_lantern",
      "rotatable": false,
      "area": "exterior",
      "spaceId": "shop_facade",
      "slotIds": [
        "doorlamp"
      ],
      "tags": [
        "facade",
        "doorlamp",
        "lantern"
      ],
      "effects": [
        {
          "kind": "shop_attraction",
          "targetTags": [
            "shop"
          ],
          "radiusCells": 8,
          "valueBps": 300,
          "capBps": 1500
        }
      ],
      "artKey": "ext_lamp_lantern"
    },
    {
      "id": "ext_lamp_sconce",
      "kind": "decoration",
      "displayName": "壁式门灯",
      "footprint": {
        "cellsX": 2,
        "cellsY": 2
      },
      "spriteAssetId": "shop_lamp_sconce",
      "rotatable": false,
      "area": "exterior",
      "spaceId": "shop_facade",
      "slotIds": [
        "doorlamp"
      ],
      "tags": [
        "facade",
        "doorlamp",
        "sconce"
      ],
      "effects": [
        {
          "kind": "shop_attraction",
          "targetTags": [
            "shop"
          ],
          "radiusCells": 8,
          "valueBps": 300,
          "capBps": 1500
        }
      ],
      "artKey": "ext_lamp_sconce"
    },
    {
      "id": "ext_window_goods",
      "kind": "decoration",
      "displayName": "杂货橱窗",
      "footprint": {
        "cellsX": 4,
        "cellsY": 4
      },
      "spriteAssetId": "shop_window_goods",
      "rotatable": false,
      "area": "exterior",
      "spaceId": "shop_facade",
      "slotIds": [
        "window_left",
        "window_right"
      ],
      "tags": [
        "facade",
        "showcase",
        "goods"
      ],
      "effects": [],
      "artKey": "ext_window_goods"
    },
    {
      "id": "ext_window_flowers",
      "kind": "decoration",
      "displayName": "花艺橱窗",
      "footprint": {
        "cellsX": 4,
        "cellsY": 4
      },
      "spriteAssetId": "shop_window_flowers",
      "rotatable": false,
      "area": "exterior",
      "spaceId": "shop_facade",
      "slotIds": [
        "window_left",
        "window_right"
      ],
      "tags": [
        "facade",
        "showcase",
        "flowers"
      ],
      "effects": [],
      "artKey": "ext_window_flowers"
    },
    {
      "id": "ext_door_mat",
      "kind": "decoration",
      "displayName": "欢迎门垫",
      "footprint": {
        "cellsX": 3,
        "cellsY": 1
      },
      "spriteAssetId": "shop_door_mat",
      "rotatable": false,
      "area": "exterior",
      "spaceId": "shop_facade",
      "slotIds": [
        "door_mat"
      ],
      "tags": [
        "facade",
        "door_mat"
      ],
      "effects": [
        {
          "kind": "shop_attraction",
          "targetTags": [
            "customer"
          ],
          "radiusCells": 8,
          "valueBps": 100,
          "capBps": 1500
        }
      ],
      "artKey": "ext_door_mat"
    },
    {
      "id": "shelf_snacks_small",
      "kind": "shelf",
      "displayName": "零食小架",
      "footprint": {
        "cellsX": 8,
        "cellsY": 4
      },
      "spriteAssetId": "art/store/modules/shelf_snacks",
      "artKey": "shelf_snacks",
      "rotatable": true,
      "productCategories": [
        "category_snacks"
      ],
      "shelfContainerId": "shop_shelf_snacks",
      "interactionPoint": {
        "x": 64,
        "y": -26,
        "radius": 70
      },
      "shelfCapacity": 24,
      "shelfSpecCostCents": 3000,
      "shelfEnforceCategories": true,
      "area": "interior",
      "spaceId": "shop_floor"
    },
    {
      "id": "shelf_snacks_large",
      "kind": "shelf",
      "displayName": "零食大架",
      "footprint": {
        "cellsX": 14,
        "cellsY": 5
      },
      "spriteAssetId": "art/store/modules/shelf_snacks",
      "artKey": "shelf_snacks",
      "rotatable": true,
      "productCategories": [
        "category_snacks"
      ],
      "shelfContainerId": "shop_shelf_snacks",
      "interactionPoint": {
        "x": 112,
        "y": -26,
        "radius": 70
      },
      "shelfCapacity": 60,
      "shelfSpecCostCents": 8500,
      "shelfEnforceCategories": true,
      "area": "interior",
      "spaceId": "shop_floor"
    },
    {
      "id": "shelf_snacks_special",
      "kind": "shelf",
      "displayName": "零食专架",
      "footprint": {
        "cellsX": 10,
        "cellsY": 4
      },
      "spriteAssetId": "art/store/modules/shelf_snacks",
      "artKey": "shelf_snacks",
      "rotatable": true,
      "productCategories": [
        "category_snacks"
      ],
      "shelfContainerId": "shop_shelf_snacks",
      "interactionPoint": {
        "x": 80,
        "y": -26,
        "radius": 70
      },
      "shelfCapacity": 40,
      "shelfSpecCostCents": 6000,
      "shelfEnforceCategories": true,
      "area": "interior",
      "spaceId": "shop_floor"
    },
    {
      "id": "shelf_daily_small",
      "kind": "shelf",
      "displayName": "日用品小架",
      "footprint": {
        "cellsX": 8,
        "cellsY": 4
      },
      "spriteAssetId": "art/store/modules/shelf_daily",
      "artKey": "shelf_daily",
      "rotatable": true,
      "productCategories": [
        "category_drinks",
        "category_food"
      ],
      "shelfContainerId": "shop_shelf_daily",
      "interactionPoint": {
        "x": 64,
        "y": -26,
        "radius": 70
      },
      "shelfCapacity": 24,
      "shelfSpecCostCents": 3000,
      "shelfEnforceCategories": true,
      "area": "interior",
      "spaceId": "shop_floor"
    },
    {
      "id": "shelf_daily_large",
      "kind": "shelf",
      "displayName": "日用品大架",
      "footprint": {
        "cellsX": 14,
        "cellsY": 5
      },
      "spriteAssetId": "art/store/modules/shelf_daily",
      "artKey": "shelf_daily",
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
      },
      "shelfCapacity": 60,
      "shelfSpecCostCents": 8500,
      "shelfEnforceCategories": true,
      "area": "interior",
      "spaceId": "shop_floor"
    },
    {
      "id": "shelf_daily_special",
      "kind": "shelf",
      "displayName": "日用品专架",
      "footprint": {
        "cellsX": 10,
        "cellsY": 4
      },
      "spriteAssetId": "art/store/modules/shelf_daily",
      "artKey": "shelf_daily",
      "rotatable": true,
      "productCategories": [
        "category_drinks",
        "category_food"
      ],
      "shelfContainerId": "shop_shelf_daily",
      "interactionPoint": {
        "x": 80,
        "y": -26,
        "radius": 70
      },
      "shelfCapacity": 40,
      "shelfSpecCostCents": 6000,
      "shelfEnforceCategories": true,
      "area": "interior",
      "spaceId": "shop_floor"
    },
    {
      "id": "shelf_stationery_small",
      "kind": "shelf",
      "displayName": "文具小架",
      "footprint": {
        "cellsX": 8,
        "cellsY": 4
      },
      "spriteAssetId": "art/store/modules/shelf_stationery",
      "artKey": "shelf_stationery",
      "rotatable": true,
      "productCategories": [
        "category_stationery"
      ],
      "shelfContainerId": "shop_shelf_stationery",
      "interactionPoint": {
        "x": 64,
        "y": -26,
        "radius": 70
      },
      "shelfCapacity": 24,
      "shelfSpecCostCents": 3000,
      "shelfEnforceCategories": true,
      "area": "interior",
      "spaceId": "shop_floor"
    },
    {
      "id": "shelf_stationery_large",
      "kind": "shelf",
      "displayName": "文具大架",
      "footprint": {
        "cellsX": 14,
        "cellsY": 5
      },
      "spriteAssetId": "art/store/modules/shelf_stationery",
      "artKey": "shelf_stationery",
      "rotatable": true,
      "productCategories": [
        "category_stationery"
      ],
      "shelfContainerId": "shop_shelf_stationery",
      "interactionPoint": {
        "x": 112,
        "y": -26,
        "radius": 70
      },
      "shelfCapacity": 60,
      "shelfSpecCostCents": 8500,
      "shelfEnforceCategories": true,
      "area": "interior",
      "spaceId": "shop_floor"
    },
    {
      "id": "shelf_stationery_special",
      "kind": "shelf",
      "displayName": "文具专架",
      "footprint": {
        "cellsX": 10,
        "cellsY": 4
      },
      "spriteAssetId": "art/store/modules/shelf_stationery",
      "artKey": "shelf_stationery",
      "rotatable": true,
      "productCategories": [
        "category_stationery"
      ],
      "shelfContainerId": "shop_shelf_stationery",
      "interactionPoint": {
        "x": 80,
        "y": -26,
        "radius": 70
      },
      "shelfCapacity": 40,
      "shelfSpecCostCents": 6000,
      "shelfEnforceCategories": true,
      "area": "interior",
      "spaceId": "shop_floor"
    }
  ],
  "exterior": {
    "world": {
      "width": 2048,
      "height": 1536
    },
    "storefront": {
      "x": 544,
      "y": 896,
      "width": 320,
      "height": 192
    },
    "frontage": {
      "x": 512,
      "y": 768,
      "width": 384,
      "height": 128
    },
    "doorApproach": {
      "x": 704,
      "y": 880
    },
    "doorClearance": {
      "x": 656,
      "y": 768,
      "width": 96,
      "height": 128
    },
    "facadeSlots": [
      {
        "id": "signboard",
        "displayName": "招牌",
        "rect": {
          "x": 640,
          "y": 1024,
          "width": 128,
          "height": 32
        },
        "defaultCatalogId": "ext_sign_warm",
        "allowedCatalogIds": [
          "ext_sign_warm",
          "ext_sign_lightbox",
          "ext_sign_cloth"
        ],
        "gridX": 40,
        "gridY": 64
      },
      {
        "id": "awning",
        "displayName": "雨棚",
        "rect": {
          "x": 624,
          "y": 936,
          "width": 160,
          "height": 64
        },
        "defaultCatalogId": "ext_awning_red",
        "allowedCatalogIds": [
          "ext_awning_red",
          "ext_awning_cream"
        ],
        "gridX": 39,
        "gridY": 58
      },
      {
        "id": "doorlamp",
        "displayName": "门灯",
        "rect": {
          "x": 648,
          "y": 936,
          "width": 32,
          "height": 32
        },
        "defaultCatalogId": "ext_lamp_lantern",
        "allowedCatalogIds": [
          "ext_lamp_lantern",
          "ext_lamp_sconce"
        ],
        "gridX": 40,
        "gridY": 58
      },
      {
        "id": "window_left",
        "displayName": "左橱窗",
        "rect": {
          "x": 560,
          "y": 936,
          "width": 64,
          "height": 64
        },
        "defaultCatalogId": "ext_window_goods",
        "allowedCatalogIds": [
          "ext_window_goods",
          "ext_window_flowers"
        ],
        "gridX": 35,
        "gridY": 58
      },
      {
        "id": "window_right",
        "displayName": "右橱窗",
        "rect": {
          "x": 784,
          "y": 936,
          "width": 64,
          "height": 64
        },
        "defaultCatalogId": "ext_window_goods",
        "allowedCatalogIds": [
          "ext_window_goods",
          "ext_window_flowers"
        ],
        "gridX": 49,
        "gridY": 58
      },
      {
        "id": "door_mat",
        "displayName": "门垫",
        "rect": {
          "x": 680,
          "y": 880,
          "width": 48,
          "height": 16
        },
        "defaultCatalogId": "ext_door_mat",
        "allowedCatalogIds": [
          "ext_door_mat"
        ],
        "gridX": 42,
        "gridY": 55
      }
    ]
  },
  "defaultLayout": {
    "schemaVersion": 3,
    "unlockedRegions": [],
    "instances": [
      {
        "id": "ext_default_bench",
        "catalogId": "ext_bench",
        "kind": "decoration",
        "area": "exterior",
        "spaceId": "shop_frontage",
        "slotId": null,
        "gridX": 1,
        "gridY": 0,
        "rotation": 0,
        "level": 1
      },
      {
        "id": "ext_default_bike",
        "catalogId": "ext_bike",
        "kind": "decoration",
        "area": "exterior",
        "spaceId": "shop_frontage",
        "slotId": null,
        "gridX": 20,
        "gridY": 2,
        "rotation": 0,
        "level": 1
      },
      {
        "id": "ext_default_plant",
        "catalogId": "ext_pot_plant",
        "kind": "decoration",
        "area": "exterior",
        "spaceId": "shop_frontage",
        "slotId": null,
        "gridX": 1,
        "gridY": 3,
        "rotation": 0,
        "level": 1
      },
      {
        "id": "facade_awning",
        "catalogId": "ext_awning_red",
        "kind": "decoration",
        "area": "exterior",
        "spaceId": "shop_facade",
        "slotId": "awning",
        "gridX": 39,
        "gridY": 58,
        "rotation": 0,
        "level": 1
      },
      {
        "id": "facade_door_mat",
        "catalogId": "ext_door_mat",
        "kind": "decoration",
        "area": "exterior",
        "spaceId": "shop_facade",
        "slotId": "door_mat",
        "gridX": 42,
        "gridY": 55,
        "rotation": 0,
        "level": 1
      },
      {
        "id": "facade_doorlamp",
        "catalogId": "ext_lamp_lantern",
        "kind": "decoration",
        "area": "exterior",
        "spaceId": "shop_facade",
        "slotId": "doorlamp",
        "gridX": 40,
        "gridY": 58,
        "rotation": 0,
        "level": 1
      },
      {
        "id": "facade_signboard",
        "catalogId": "ext_sign_warm",
        "kind": "decoration",
        "area": "exterior",
        "spaceId": "shop_facade",
        "slotId": "signboard",
        "gridX": 40,
        "gridY": 64,
        "rotation": 0,
        "level": 1
      },
      {
        "id": "facade_window_left",
        "catalogId": "ext_window_goods",
        "kind": "decoration",
        "area": "exterior",
        "spaceId": "shop_facade",
        "slotId": "window_left",
        "gridX": 35,
        "gridY": 58,
        "rotation": 0,
        "level": 1
      },
      {
        "id": "facade_window_right",
        "catalogId": "ext_window_goods",
        "kind": "decoration",
        "area": "exterior",
        "spaceId": "shop_facade",
        "slotId": "window_right",
        "gridX": 49,
        "gridY": 58,
        "rotation": 0,
        "level": 1
      },
      {
        "id": "shelf_daily_main",
        "catalogId": "shelf_daily",
        "kind": "shelf",
        "area": "interior",
        "spaceId": "shop_floor",
        "slotId": null,
        "gridX": 30,
        "gridY": 26,
        "rotation": 0,
        "level": 1
      },
      {
        "id": "shelf_snacks_main",
        "catalogId": "shelf_snacks",
        "kind": "shelf",
        "area": "interior",
        "spaceId": "shop_floor",
        "slotId": null,
        "gridX": 9,
        "gridY": 26,
        "rotation": 0,
        "level": 1
      },
      {
        "id": "shelf_stationery_main",
        "catalogId": "shelf_stationery",
        "kind": "shelf",
        "area": "interior",
        "spaceId": "shop_floor",
        "slotId": null,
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
