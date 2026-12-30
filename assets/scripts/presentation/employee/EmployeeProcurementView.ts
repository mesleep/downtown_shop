import { EventTouch, Label, Node } from "cc";
import type { CameraViewport } from "../../application/world/WorldNavigation";
import { ModalController } from "../ui/ModalController";
import { addShopBox, addShopButton, addShopLabel, addShopMeter, addShopProductIcon, addShopScrollArea, shopColor } from "../shop/ShopUiPrimitives";
import { ProcurementDraft, nextProcurementRequestId, PROCUREMENT_PHASE_LABELS, PROCUREMENT_STEPS, procurementPhaseIndex, procurementTerminal, procurementOrderRefreshKey, type EmployeeProcurementActions, type ProcurementOrderView } from "./EmployeeProcurementPanelModel";
export type { EmployeeProcurementActions } from "./EmployeeProcurementPanelModel";
const money=(n:number|null)=>n===null?"—":`¥${(n/100).toFixed(2)}`;
const time=(n:number|null|undefined)=>n==null?"—":`${Math.ceil(n)} 分`;
/** Single UI-only modal; runtime owns pause policy, actual order, clock, quote and transactions. */
export class EmployeeProcurementView {
  private readonly modal:ModalController;
  private readonly draft=new ProcurementDraft();
  private employeeId:string;
  private supplierId="";
  private page:"draft"|"orders"="draft";
  private selectedOnly=false;
  private offset=0;
  private orderOffset=0;
  private message="";
  private messageOk=true;
  private orderRefreshKey="";
  private readonly activeTouches=new Set<number|null>();
  private destroyed=false;
  public constructor(parent:Node,viewport:CameraViewport,private readonly actions:EmployeeProcurementActions,onClose:()=>void,initialEmployeeId?:string){
    this.employeeId=initialEmployeeId??actions.getEmployees()[0]?.id??"";
    this.supplierId=actions.getSuppliers()[0]?.id??"";
    this.modal=new ModalController(parent,viewport,"委派采购",()=>{this.destroy();onClose();});
    // Capture on the persistent overlay before child scroll controls consume drag-end events.
    this.modal.root.on(Node.EventType.TOUCH_START,(event:EventTouch)=>{this.activeTouches.add(event.getID());},undefined,true);
    const end=(event:EventTouch)=>{this.activeTouches.delete(event.getID());};
    this.modal.root.on(Node.EventType.TOUCH_END,end,undefined,true);
    this.modal.root.on(Node.EventType.TOUCH_CANCEL,end,undefined,true);
    if(actions.getOrders().some(o=>!procurementTerminal(o.phase)))this.page="orders";
    this.render();
  }
  public destroy():void {this.destroyed=true;this.activeTouches.clear();this.modal.destroy();}
  /** Root invokes after actual game-minute updates; never interrupts a gesture or re-quotes draft. */
  public refreshOrdersIfChanged():boolean {
    if(this.destroyed||this.page!=="orders"||this.activeTouches.size>0)return false;
    if(procurementOrderRefreshKey(this.actions.getOrders())===this.orderRefreshKey)return false;
    this.render();return true;
  }
  /** Call when actual state changed; do not run every frame or while dragging a list. */
  public render():void {
    const root=this.modal.clearBody(),w=this.modal.width,h=this.modal.height,compact=h<480;
    const top=h/2-73,bottom=-h/2+12,tabH=compact?29:38;
    const left=-w/2+18,right=w/2-18;
    const box=(x:number,y:number,width:number,height:number)=>({x,y,width,height});
    const label=(parent:Node,name:string,value:string,x:number,y:number,width:number,height:number,sz=16,color:"cream"|"goldText"|"mintStroke"|"coralStatus"|"mutedText"="cream",align=Label.HorizontalAlign.CENTER,wrap=false)=>addShopLabel(parent,name,value,sz,box(x,y,width,height),shopColor(color),align,wrap);
    const button=(parent:Node,text:string,x:number,y:number,width:number,height:number,fn:()=>void,disabled=false,tone:"primary"|"wood"|"ghost"="ghost")=>addShopButton(parent,{box:box(x,y,width,height),text,fontSize:compact?14:17,onClick:fn,disabled,tone});
    button(root,"采购清单",left+65,top,128,tabH,()=>{this.page="draft";this.message="";this.render();},this.page==="draft");
    const orders=this.actions.getOrders();
    button(root,`采购订单 ${orders.filter(o=>!procurementTerminal(o.phase)).length}`,left+200,top,136,tabH,()=>{this.page="orders";this.message="";this.render();},this.page==="orders");
    const contentTop=top-tabH/2-8;
    if(this.page==="orders"){
      this.orderRefreshKey=procurementOrderRefreshKey(orders);
      button(root,"刷新",right-42,top,80,tabH,()=>this.render());
      const listH=contentTop-bottom,rows=orders.slice().reverse(),rowH=compact?151:176,contentH=Math.max(listH,rows.length*rowH);
      if(!rows.length){label(root,"EmptyOrders","暂无采购订单",0,(contentTop+bottom)/2,w-60,40,22,"mutedText");return;}
      const scroll=addShopScrollArea(root,{name:"ProcurementOrders",x:0,y:(contentTop+bottom)/2,width:right-left,height:listH,contentHeight:contentH,initialOffset:this.orderOffset,onScroll:o=>{this.orderOffset=o;}});
      this.orderOffset=scroll.getOffset();
      rows.forEach((o,i)=>this.drawOrder(scroll.content,o,contentH/2-(i+.5)*rowH,right-left-22,rowH,compact));
      return;
    }
    const employees=this.actions.getEmployees(),suppliers=this.actions.getSuppliers();
    if(!employees.some(e=>e.id===this.employeeId))this.employeeId=employees[0]?.id??"";
    if(!suppliers.some(s=>s.id===this.supplierId)){this.supplierId=suppliers[0]?.id??"";this.draft.clear();}
    if(!this.employeeId||!this.supplierId){label(root,"NoProcurementOption",!employees.length?"请先招聘员工":"暂无可采购供应商",0,(contentTop+bottom)/2,w-55,45,20,"mutedText");return;}
    const products=this.actions.getProducts(this.supplierId),lines=this.draft.lines(),budget=this.draft.effectiveBudget(products);
    const quote=this.actions.getQuote(this.employeeId,this.supplierId,lines,budget);
    const rw=Math.max(258,Math.min(400,w*.38)),lw=right-left-rw-10,lx=left+lw/2,rx=right-rw/2,pad=12;
    for(const [x,width,name] of [[lx,lw,"Products"],[rx,rw,"Summary"]] as const)addShopBox(root,name,box(x,(contentTop+bottom)/2,width,contentTop-bottom),{fill:shopColor("inkPanel"),stroke:shopColor("panelStroke"),radius:10});
    const small=compact?13:16,normal=compact?15:18;
    let y=contentTop-(compact?20:25);
    const supplier=suppliers.find(s=>s.id===this.supplierId)!;
    button(root,"‹",left+26,y,35,tabH,()=>{this.cycleSupplier(-1);},suppliers.length<2);
    label(root,"Supplier",supplier.name,lx-21,y,lw-122,tabH,normal);
    button(root,"›",left+lw-90,y,35,tabH,()=>this.cycleSupplier(1),suppliers.length<2);
    button(root,this.selectedOnly?"看全部":"已选",left+lw-38,y,62,tabH,()=>{this.selectedOnly=!this.selectedOnly;this.offset=0;this.render();});
    const scrollTop=y-tabH/2-6,scrollH=scrollTop-bottom-8,rowH=compact?50:64,shown=products.filter(p=>!this.selectedOnly||this.draft.quantity(p.itemId)>0),contentH=Math.max(scrollH,shown.length*rowH);
    const sc=addShopScrollArea(root,{name:"ProcurementProducts",x:lx,y:(scrollTop+bottom+8)/2,width:lw-12,height:scrollH,contentHeight:contentH,initialOffset:this.offset,onScroll:o=>{this.offset=o;}});
    const rowW=lw-28;
    shown.forEach((p,i)=>{
      const q=this.draft.quantity(p.itemId),cy=contentH/2-(i+.5)*rowH;
      addShopBox(sc.content,`Row_${p.itemId}`,box(0,cy,rowW,rowH-5),{fill:shopColor(q?"selectedRow":"inkRow"),stroke:shopColor(q?"woodStroke":"rowStroke")});
      addShopProductIcon(sc.content,p.itemId,-rowW/2+24,cy,compact?28:36);
      const controls=compact?155:185,detailW=rowW-controls-48,detailX=-rowW/2+45+detailW/2;
      label(sc.content,`Name_${p.itemId}`,p.name,detailX,cy+10,detailW,22,normal,"cream",Label.HorizontalAlign.LEFT);
      label(sc.content,`Price_${p.itemId}`,`${money(p.unitPriceCents)} / ${p.unit} · 仓库 ${p.warehouseQuantity} · 货架 ${p.shelfQuantity}`,detailX,cy-12,detailW,20,small,"mutedText",Label.HorizontalAlign.LEFT);
      const bw=compact?30:36,bh=compact?32:42,start=rowW/2-controls+16,gap=(controls-12)/5;
      button(sc.content,"−5",start,cy,bw,bh,()=>this.adjust(p.itemId,-5),q===0);
      button(sc.content,"−",start+gap,cy,bw,bh,()=>this.adjust(p.itemId,-1),q===0);
      label(sc.content,`Qty_${p.itemId}`,String(q),start+gap*2,cy,gap+4,bh,normal,q?"goldText":"mutedText");
      button(sc.content,"+",start+gap*3,cy,bw,bh,()=>this.adjust(p.itemId,1),q>=999,"wood");
      button(sc.content,"+5",start+gap*4,cy,bw,bh,()=>this.adjust(p.itemId,5),q>=999,"wood");
    });
    if(!shown.length)label(root,"NoSelected","尚未选择商品",lx,(scrollTop+bottom)/2,lw-30,28,normal,"mutedText");
    const employee=employees.find(e=>e.id===this.employeeId)!;
    button(root,"‹",rx-rw/2+28,y,34,tabH,()=>this.cycleEmployee(-1),employees.length<2);
    label(root,"Employee",employee.name,rx,y,rw-100,tabH,normal,"mintStroke");
    button(root,"›",rx+rw/2-28,y,34,tabH,()=>this.cycleEmployee(1),employees.length<2);
    const available=contentTop-bottom-(compact?52:70),step=Math.max(22,Math.min(43,available/8.2));
    y-=step*.75;
    label(root,"EmployeeStatus",employee.status,rx,y,rw-pad*2,step,small,"mutedText");
    y-=step;
    label(root,"Estimate",`${quote.quantity} 件　${money(quote.estimatedCostCents)}`,rx,y,rw-pad*2,step,normal+2,"goldText");
    y-=step;
    label(root,"Budget",`预算 ${money(budget)}`,rx,y,rw-pad*2,step,normal);
    y-=step;
    const ctrlW=(rw-pad*2-10)/3;
    button(root,"− ¥5",rx-ctrlW-3,y,ctrlW,Math.min(step-2,36),()=>{this.draft.adjustBudget(products,-500);this.render();},budget===0);
    button(root,"按货款",rx,y,ctrlW,Math.min(step-2,36),()=>{this.draft.autoBudget();this.render();});
    button(root,"+ ¥5",rx+ctrlW+3,y,ctrlW,Math.min(step-2,36),()=>{this.draft.adjustBudget(products,500);this.render();});
    y-=step;
    label(root,"WalletWarehouse",`资金 ${money(quote.walletCents)}　仓库余量 ${quote.warehouseRemaining} 件`,rx,y,rw-pad*2,step,small,"cream");
    addShopMeter(root,"WarehouseQuoteMeter",box(rx,y-step*.42,rw-pad*2,6),Math.max(0,quote.warehouseCapacity-quote.warehouseRemaining),quote.warehouseCapacity,quote.quantity);
    y-=step*1.1;
    label(root,"Eta",`往返 ${time(quote.estimatedMinutes)}${quote.availableShiftMinutes==null?"":` · 班余 ${time(quote.availableShiftMinutes)}`}`,rx,y,rw-pad*2,step,normal,"mintStroke");
    y-=step;
    label(root,"Issue",this.message||(!lines.length?"先选择商品":quote.reasons[0]??(quote.waitingForHandover?"当前工作完成后出发":"可派单")),rx,y,rw-pad*2,step*1.4,small,this.message?!this.messageOk?"coralStatus":"mintStroke":quote.valid?"mintStroke":"coralStatus",Label.HorizontalAlign.CENTER,true);
    const footY=bottom+11,confirmY=bottom+(compact?34:49);
    label(root,"PaymentNotice","到仓付款 · 不锁资金/仓位 · 不自动上架",rx,footY,rw-pad*2,20,compact?11:13,"mutedText");
    button(root,"确认派去进货",rx,confirmY,rw-pad*2,compact?29:44,()=>{
      const live=this.actions.getQuote(this.employeeId,this.supplierId,this.draft.lines(),this.draft.effectiveBudget(this.actions.getProducts(this.supplierId)));
      if(!live.valid){this.message=live.reasons[0]??"当前无法派单";this.messageOk=false;this.render();return;}
      const result=this.actions.request({requestId:nextProcurementRequestId(this.actions.getOrders()),employeeId:this.employeeId,supplierId:this.supplierId,lines:this.draft.lines(),budgetCents:budget});
      this.message=result.message;this.messageOk=result.ok;if(result.ok){this.draft.clear();this.page="orders";this.orderOffset=0;}this.render();
    },!quote.valid||!lines.length,"primary");
  }
  private adjust(id:string,delta:number):void{this.draft.adjust(id,delta);this.message="";this.render();}
  private cycleEmployee(delta:number):void {const e=this.actions.getEmployees();if(!e.length)return;this.employeeId=e[(e.findIndex(x=>x.id===this.employeeId)+delta+e.length)%e.length]!.id;this.message="";this.render();}
  private cycleSupplier(delta:number):void {const s=this.actions.getSuppliers();if(!s.length)return;this.supplierId=s[(s.findIndex(x=>x.id===this.supplierId)+delta+s.length)%s.length]!.id;this.draft.clear();this.offset=0;this.message="";this.render();}
  private drawOrder(root:Node,o:ProcurementOrderView,y:number,w:number,h:number,compact:boolean):void {
    const box=(x:number,cy:number,width:number,height:number)=>({x,y:cy,width,height});
    const line=(name:string,s:string,cy:number,sz:number,color:"cream"|"goldText"|"mintStroke"|"coralStatus"|"mutedText"="cream")=>addShopLabel(root,name,s,sz,box(0,cy,w-28,23),shopColor(color),Label.HorizontalAlign.CENTER);
    const terminal=procurementTerminal(o.phase),index=procurementPhaseIndex(o.phase),top=y+h/2-16;
    addShopBox(root,`Order_${o.orderId}`,box(0,y,w,h-8),{fill:shopColor("inkPanel"),stroke:shopColor("panelStroke"),radius:10});
    const employee=this.actions.getEmployees().find(x=>x.id===o.employeeId)?.name??o.employeeId,supplier=this.actions.getSuppliers().find(x=>x.id===o.supplierId)?.name??o.supplierId;
    line("OrderTitle",`${employee} · ${supplier}    ${PROCUREMENT_PHASE_LABELS[o.phase]??"状态待确认"}`,top,compact?16:20,o.phase==="failed"?"coralStatus":"goldText");
    const routeY=top-26,spacing=w*.16;
    PROCUREMENT_STEPS.forEach((s,i)=>{const x=(i-2)*spacing;if(i)addShopBox(root,"StepLink",box(x-spacing/2,routeY+7,spacing-12,3),{fill:shopColor(index>=i?"mintStroke":"rowStroke"),radius:1});addShopBox(root,"StepDot",box(x,routeY+7,12,12),{fill:shopColor(index>=i?"mintStroke":"rowStroke"),radius:6});addShopLabel(root,"StepName",s,12,box(x,routeY-8,spacing,19),shopColor(index===i?"mintStroke":"mutedText"),Label.HorizontalAlign.CENTER);});
    const count=o.lines.reduce((sum,l)=>sum+l.quantity,0);
    line("OrderMoney",`${count} 件　预算 ${money(o.budgetCents)}　${o.actualCostCents===null?`预估 ${money(o.estimatedCostCents)}`:`实付 ${money(o.actualCostCents)}`}`,routeY-28,compact?14:17,"cream");
    const detail=o.phase==="completed"?`实际入仓 ${o.actualReceivedQuantity??"—"} 件 · 待上架`:o.statusReason??(o.cancelRequested?"取消已申请 · 等安全返店":`${o.remainingMinutes==null?"":`预计剩余 ${time(o.remainingMinutes)}　`}${o.elapsedMinutes==null?"":`已用 ${time(o.elapsedMinutes)}`} ${terminal?"":"未付款"}`);
    line("OrderStatus",detail,routeY-49,compact?13:16,o.phase==="failed"?"coralStatus":"mutedText");
    if(o.cancelAllowed&&!terminal)addShopButton(root,{box:box(w/2-74,y-h/2+22,130,30),text:"取消采购",fontSize:14,tone:"wood",onClick:()=>{const r=this.actions.cancel(o.orderId);this.message=r.message;this.messageOk=r.ok;this.render();}});
    if(this.message&&o.orderId===this.actions.getOrders().slice(-1)[0]?.orderId)addShopLabel(root,"OrderActionResult",this.message,13,box(-65,y-h/2+20,w-164,23),shopColor(this.messageOk?"mintStroke":"coralStatus"),Label.HorizontalAlign.CENTER);
  }
}
