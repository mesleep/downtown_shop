import {deriveCoarseShopDefinition} from "../../assets/scripts/domain/layout/CoarseShopSpace";
import {validateStoreLayoutResource} from "../../assets/scripts/domain/layout/StoreLayoutRules";
import rawLayout from "../../assets/resources/configs/default-store-layout.json";
import shops from "../../assets/resources/configs/shops.json";

type Category="display"|"checkout"|"storage"|"decoration"|"service";
type Status="existing"|"fixed-existing"|"planned";
type Port={x:number;y:number;purpose:string};
type Facility={id:string;category:Category;name:string;displayName:string;w:number;h:number;footprint:{cols:number;rows:number};rotations:number[];collisionPolicy:"solid";servicePorts:Port[];capability:Record<string,unknown>;prototypeStatus:Status;runtimeRef:string|null;visualKey:string;description:string;service:boolean;capacity?:number};
const checked=validateStoreLayoutResource(rawLayout);
if(!checked.definition)throw Error("invalid runtime layout");
const actual=deriveCoarseShopDefinition(checked.definition);
const cols=(n:number)=>n*actual.gridSize/actual.interiorPlacementGrid!.cellSize;
const front=(w:number,h:number,purpose:string)=>Array.from({length:w},(_,x)=>({x,y:h,purpose}));
const side=(w:number,h:number,purpose:string)=>Array.from({length:h},(_,y)=>({x:w,y,purpose}));
function entry(id:string,category:Category,name:string,w:number,h:number,visualKey:string,status:Status,runtimeRef:string|null,capability:Record<string,unknown>,description:string,servicePorts:Port[]=[]):Facility {
 return {id,category,name,displayName:name,w,h,footprint:{cols:w,rows:h},rotations:[0,90,180,270],collisionPolicy:"solid",servicePorts,capability,prototypeStatus:status,runtimeRef,visualKey,description,service:servicePorts.length>0,...(typeof capability.capacity==="number"?{capacity:capability.capacity}:{})};
}
function existing(id:string,ref:string,name:string,visual:string):Facility{
 const m=actual.modules.find(m=>m.id===ref);if(!m)throw Error(ref);
 const w=cols(m.footprint.cellsX),h=cols(m.footprint.cellsY);
 const cap=m.kind==="shelf"?{kind:"display",capacity:m.shelfCapacity,categoryRestricted:m.shelfEnforceCategories,allowedCategories:m.productCategories}:{kind:"decoration",effects:m.effects.map(e=>e.kind)};
 const description=m.kind==="shelf"?"正式版已有此规格；按当前配置基础容量，品类与库存走原经营系统。":"正式版已有装饰；实际效果按正式配置计算，沙盒不结算。";
 const result=entry(id,m.kind==="shelf"?"display":"decoration",name,w,h,visual,"existing",ref,cap,description,m.kind==="shelf"?front(w,h,"陈列服务"):[]);
 return {...result,rotations:m.rotatable?[0,90,180,270]:[0]};
}
function fixed(id:string,ref:string,name:string,category:"checkout"|"storage",cap:Record<string,unknown>):Facility{
 const m=actual.fixedRegions.find(m=>m.id===ref);if(!m)throw Error(ref);
 const w=m.rect.width/80,h=m.rect.height/80;
 return entry(id,category,name,w,h,id,"fixed-existing",ref,cap,"正式版现为固定设施；沙盒允许移动旋转，仅用于规划。",front(w,h,category==="checkout"?"收银服务":"取货"));
}
const planned=(id:string,category:Category,name:string,w:number,h:number,visual:string,desc:string,ports:Port[]=[])=>entry(id,category,name,w,h,visual,"planned",null,{kind:category,operatingEffect:"not-implemented"},desc,ports);
export const catalog:Facility[]=[
 existing("small","shelf_snacks_small","小型货架","shelf"),
 existing("large","shelf_snacks_large","大型货架","shelf"),
 existing("special","shelf_snacks_special","专用货架","special"),
 planned("island","display","中央陈列岛",2,2,"island","规划：双侧陈列空间；容量、收益均未实现。",[...front(2,2,"陈列"),...side(2,2,"陈列")]),
 planned("fridge","display","冷藏展示柜",2,1,"fridge","规划：冷藏展示；没有真实保鲜、耗电或库存规则。",front(2,1,"陈列")),
 fixed("cashier","checkout_counter","标准收银台","checkout",{kind:"checkout",stations:1}),
 planned("compact","checkout","紧凑收银台",1,2,"cashier","试验：占地更小；未实现正式替换或不同效率。",front(1,2,"收银")),
 planned("double","checkout","双工位柜台",3,2,"double","规划：两工位几何；不具备双台交易或调度。",front(3,2,"收银")),
 fixed("storage","storage_rack","基础仓储","storage",{kind:"storage",capacity:shops.shops[0]!.warehouseCapacity}),
 planned("bigstore","storage","大型仓储",2,2,"storage","规划：容量待定，无额外真实库存。",front(2,2,"取货")),
 existing("plant","deco_plant","绿植","plant"),
 existing("lamp","deco_warm_lamp","暖灯","lamp"),
 existing("flowers","deco_flower_stand","花架","flowers"),
 existing("sign","deco_signboard","招牌","sign"),
 existing("rug","deco_rug","地毯","rug"),
 planned("bench","decoration","休息长凳",2,1,"bench","规划：休息用途还未实现，不产生任何经营收益。"),
 planned("basket","service","篮筐架",1,1,"basket","规划：顾客取篮动线示意，无顾客AI或交易效果。",front(1,1,"取篮")),
];
