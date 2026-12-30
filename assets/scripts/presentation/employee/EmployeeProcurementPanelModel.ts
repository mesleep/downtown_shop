/** UI-only port. The runtime adapter maps actual quotes/reports; this module never creates orders or moves time. */
export interface ProcurementProduct { readonly itemId:string; readonly name:string; readonly unit:string; readonly unitPriceCents:number; readonly warehouseQuantity:number; readonly shelfQuantity:number; }
export interface ProcurementEmployee { readonly id:string; readonly name:string; readonly status:string; }
export interface ProcurementSupplier { readonly id:string; readonly name:string; }
export interface ProcurementLine { readonly itemId:string; readonly quantity:number; }
export interface ProcurementQuoteView {
  readonly valid:boolean; readonly reasons:readonly string[]; readonly estimatedCostCents:number; readonly quantity:number;
  readonly walletCents:number; readonly warehouseRemaining:number; readonly warehouseCapacity:number; readonly estimatedMinutes:number|null;
  readonly availableShiftMinutes?:number|null; readonly estimatedEnduranceUnits?:number|null; readonly waitingForHandover?:boolean;
}
export interface ProcurementOrderView {
  readonly orderId:string; readonly requestId:string; readonly employeeId:string; readonly supplierId:string; readonly phase:string;
  readonly lines:readonly ProcurementLine[]; readonly budgetCents:number; readonly estimatedCostCents:number; readonly actualCostCents:number|null;
  readonly actualReceivedQuantity:number|null; readonly cancelAllowed:boolean; readonly cancelRequested:boolean;
  readonly statusReason:string|null; readonly remainingMinutes?:number|null; readonly elapsedMinutes?:number|null;
}
export interface ProcurementRequest { readonly requestId:string; readonly employeeId:string; readonly supplierId:string; readonly lines:readonly ProcurementLine[]; readonly budgetCents:number; }
export interface ProcurementActionResult { readonly ok:boolean; readonly message:string; }
export interface EmployeeProcurementActions {
  getEmployees():readonly ProcurementEmployee[];
  getSuppliers():readonly ProcurementSupplier[];
  getProducts(supplierId:string):readonly ProcurementProduct[];
  getQuote(employeeId:string,supplierId:string,lines:readonly ProcurementLine[],budgetCents:number):ProcurementQuoteView;
  request(input:ProcurementRequest):ProcurementActionResult;
  cancel(orderId:string):ProcurementActionResult;
  getOrders():readonly ProcurementOrderView[];
}
export class ProcurementDraft {
  private readonly quantities=new Map<string,number>();
  private budget:number|null=null;
  public adjust(itemId:string,delta:number):void { if(!Number.isSafeInteger(delta))return;const next=Math.min(999,Math.max(0,(this.quantities.get(itemId)??0)+delta)); if(next)this.quantities.set(itemId,next);else this.quantities.delete(itemId); }
  public quantity(itemId:string):number {return this.quantities.get(itemId)??0;}
  public lines():readonly ProcurementLine[] {return Array.from(this.quantities,([itemId,quantity])=>({itemId,quantity}));}
  public estimated(products:readonly ProcurementProduct[]):number {return products.reduce((sum,p)=>sum+p.unitPriceCents*this.quantity(p.itemId),0);}
  public effectiveBudget(products:readonly ProcurementProduct[]):number {return this.budget??this.estimated(products);}
  public adjustBudget(products:readonly ProcurementProduct[],delta:number):void {if(Number.isSafeInteger(delta))this.budget=Math.max(0,Math.min(100000000,this.effectiveBudget(products)+delta));}
  public autoBudget():void {this.budget=null;}
  public clear():void {this.quantities.clear();this.autoBudget();}
}
export function nextProcurementRequestId(orders:readonly ProcurementOrderView[]):string {
  const used=new Set(orders.map(o=>o.requestId));let n=1;while(used.has(`ui_procurement_${n}`))n++;return `ui_procurement_${n}`;
}
export const PROCUREMENT_PHASE_LABELS:Readonly<Record<string,string>>={pending_dispatch:"等待交接",walking_to_exit:"走向店门",outbound:"前往市场",market_processing:"市场配货",returning:"返回店铺",walking_to_warehouse:"前往仓库",receiving:"仓库验收",completed:"已入仓",failed:"采购失败",cancelled:"已取消"};
export const PROCUREMENT_STEPS= ["交接","出门","市场","返店","入仓"] as const;
export function procurementPhaseIndex(phase:string):number {
  switch(phase){case "pending_dispatch":return 0;case "walking_to_exit":case "outbound":return 1;case "market_processing":return 2;case "returning":case "walking_to_warehouse":return 3;case "receiving":case "completed":return 4;default:return -1;}
}
export function procurementTerminal(phase:string):boolean {return phase==="completed"||phase==="cancelled"||phase==="failed";}

/** Only material order data and 5-minute display buckets trigger scheduled repaint. */
export function procurementOrderRefreshKey(orders:readonly ProcurementOrderView[]):string {
  const bucket=(value:number|null|undefined)=>value==null?null:Math.floor(Math.max(0,value)/5);
  return JSON.stringify(orders.map(o=>[o.orderId,o.phase,o.cancelAllowed,o.cancelRequested,o.statusReason,o.actualCostCents,o.actualReceivedQuantity,o.estimatedCostCents,o.budgetCents,o.lines,bucket(o.remainingMinutes),bucket(o.elapsedMinutes)]));
}
