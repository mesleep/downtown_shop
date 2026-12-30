import {Color,Label,Node} from "cc";
import type {CameraViewport} from "../../application/world/WorldNavigation";
import type {PreparedFoodService,FoodVisitStatus} from "../../application/prepared-food/PreparedFoodService";
import type {ShopEconomy} from "../../domain/shop/ShopEconomy";
import type {GameConfigRegistry} from "../../domain/config/ConfigRegistry";
import {ModalController} from "../ui/ModalController";
import {buildPreparedFoodDashboard,type FoodDashboardSpatial} from "./PreparedFoodDashboard";

type Page="overview"|"menu"|"service"|"accounts";
const CREAM=new Color(246,231,197),MUTED=new Color(206,191,159),GREEN=new Color(49,107,89),WARM=new Color(239,196,117),RED=new Color(235,153,127);
const money=(cents:number):string=>"¥"+(cents/100).toFixed(2);
const statusNames:Readonly<Record<FoodVisitStatus,string>>={queued:"等待制作",cooking:"正在制作",ready:"待结账",await_pickup:"已付·待取餐",await_seat:"等待座位",walking_to_seat:"前往座位",dining:"堂食中",finished:"已结束",cancelled:"已取消"};
export interface PreparedFoodManagementActions{readonly openDecoration?:()=>void;readonly openEmployees?:()=>void}

export class PreparedFoodManagementView {
  private readonly modal:ModalController;
  private page:Page="overview";
  public constructor(parent:Node,viewport:CameraViewport,private readonly service:PreparedFoodService,private readonly economy:ShopEconomy,
    private readonly config:GameConfigRegistry,private readonly spatial:FoodDashboardSpatial,
    private readonly dayIndex:number,onClose:()=>void,private readonly actions:PreparedFoodManagementActions={}) {
    this.modal=new ModalController(parent,viewport,"热食经营",onClose,undefined,{width:1050,height:650});this.render();
  }
  public get root():Node{return this.modal.root;}
  public destroy():void{this.modal.destroy();}
  public refresh():void{this.render();}
  private render():void{
    const data=buildPreparedFoodDashboard(this.service,this.economy,this.config,this.spatial,this.dayIndex);
    this.modal.clearBody();
    const w=this.modal.width,h=this.modal.height,inner=w-44,top=h/2-106,step=Math.max(32,(h-165)/7);
    const label=(id:string,text:string,row:number,color=CREAM,size=19,x=0,width=inner)=>this.modal.addLabel(id,text,size,x,top-row*step,width,Math.max(30,step),color,Label.HorizontalAlign.CENTER,true);
    const button=(text:string,x:number,row:number,width:number,onClick:()=>void,active=false,disabled=false)=>this.modal.addButton({x,y:top-row*step,width,height:Math.min(42,step-3),text,onClick,fontSize:Math.max(13,Math.min(19,width/10)),disabled,...(active?{fill:GREEN}:{})});
    const tabs:readonly {id:Page;text:string}[]=[{id:"overview",text:"总览"},{id:"menu",text:"菜单与食材"},{id:"service",text:"服务进度"},{id:"accounts",text:"餐饮账目"}];
    const tw=(inner-24)/4;tabs.forEach((t,i)=>button(t.text,-inner/2+tw/2+i*(tw+8),0,tw,()=>{this.page=t.id;this.render();},this.page===t.id));
    if(this.page==="overview"){
      label("FoodFacilities",`热食柜 ${data.stations} 台  ·  空位 ${data.availableSeats} / 可达 ${data.seats}${data.nominalSeats===null?"":` / 设计 ${data.nominalSeats}`}`,1,data.nominalSeats!==null&&data.seats<data.nominalSeats?RED:data.stations?WARM:RED,21);
      label("FoodWorkers",`实际到岗 ${data.workersAtPoint}  人 / 已配置 ${data.workers}  人    ·    可制作 ${data.menu.filter(m=>m.portions>0).length}  款`,2,data.workersAtPoint?WARM:RED,21);
      label("FoodActive",`等待 ${data.counts.queued}    ·    制作 ${data.counts.cooking}    ·    待结账 ${data.counts.ready}    ·    堂食 ${data.counts.dining}`,3,CREAM,21);
      label("FoodGuideSpace",data.stations===0?"① 打烊后进入装修，换型/摆放热食柜，再放餐桌或吧台。":data.nominalSeats!==null&&data.seats<data.nominalSeats?`① ${data.nominalSeats-data.seats} 个设计座位被阻挡，装修时留出相邻通道。`:"① 热食柜已就绪。可选餐桌/吧台提升堂食空间。",4,MUTED,17);
      label("FoodGuideStock","② 去小镇批发部采购原料；热食按单制作，不需上架成品。",5,MUTED,17);
      label("FoodGuideStaff",data.workersAtPoint===0?"③ 员工管理 → 分配制作岗位；实际到工位才开始做餐。":"③ 制作员工已到岗，按真实订单开始制作。",6,MUTED,17);
      const bw=(inner-10)/2;
      button("打开装修",-inner/2+bw/2,7,bw,()=>this.actions.openDecoration?.(),false,!this.actions.openDecoration);
      button("员工管理",inner/2-bw/2,7,bw,()=>this.actions.openEmployees?.(),false,!this.actions.openEmployees);
    }else if(this.page==="menu"){
      label("FoodMenuHeader","餐品 / 售价 / 可制作份数 / 配方库存",1,WARM,19);
      data.menu.forEach((m,i)=>{
        const name=`${m.name} · ${money(m.priceCents)} · ${m.portions} 份`;
        label("FoodMenu"+i,name,i+2,m.portions>0?CREAM:RED,17,-inner*.25,inner*.48);
        label("FoodStock"+i,m.ingredients.map(r=>`${r.name} ${r.available}/${r.perPortion}`).join("  ·  "),i+2,MUTED,16,inner*.25,inner*.49);
      });
      label("FoodMenuHint","数量为仓库可用 / 每份要求；成品以真实订单与库存为准。",7,MUTED,16);
    }else if(this.page==="service"){
      label("FoodServiceCounts",`等单 ${data.counts.queued}  制作 ${data.counts.cooking}  待付 ${data.counts.ready}  待取 ${data.counts.await_pickup}  候座 ${data.counts.await_seat+data.counts.walking_to_seat}  堂食 ${data.counts.dining}`,1,WARM,19);
      const active=data.activeVisits.slice(0,5);
      if(active.length===0)label("FoodNoOrders","暂无真实热食订单 · 等待顾客到点单位置",3,MUTED,22);
      active.forEach((v,i)=>label("FoodVisit"+i,`${v.recipeName}  ·  ${statusNames[v.status]}  ·  ${money(v.lockedPriceCents)}${v.status==="cooking"?`  ·  剩余约 ${v.remainingMinutes} 游戏分钟`:""}`,i+2,v.status==="cooking"?WARM:CREAM,19));
      label("FoodServiceFooter",`当前 ${data.activeVisits.length} 单${data.activeVisits.length>5?" · 仅列前5单":""}  ·  座位占用 ${data.seats-data.availableSeats}/${data.seats} 可达${data.nominalSeats===null?"":` / ${data.nominalSeats} 设计`}`,7,MUTED,16);
    } else {
      label("FoodRevenue",`热食已结账 ${data.soldMeals} 份  ·  收入 ${money(data.foodRevenue)}`,1,WARM,23);
      label("FoodCost",`实际已售原料成本 −${money(data.foodCost)}`,2,CREAM,20);
      label("FoodWaste",`已发生制餐损耗 −${money(data.foodWaste)}`,3,data.foodWaste?RED:CREAM,20);
      label("FoodContribution",`餐饮直接贡献 ${money(data.foodRevenue-data.foodCost-data.foodWaste)}`,4,WARM,23);
      label("FoodShopNet",`全店当日净收益 ${money(data.shopNet)}`,5,CREAM,20);
      label("FoodAccountingNote","此处餐饮分项只含已结账热食与损耗；未分摊工资/房租，不含附加商品。",6,MUTED,17);
      label("FoodAccountingNote2","全店净收益已含实际经营费用和餐饮损耗。",7,MUTED,16);
    }
  }
}
