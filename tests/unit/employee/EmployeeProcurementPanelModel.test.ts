import { describe,expect,it } from "vitest";
import { ProcurementDraft,nextProcurementRequestId,procurementPhaseIndex,procurementTerminal,procurementOrderRefreshKey,type ProcurementOrderView } from "../../../assets/scripts/presentation/employee/EmployeeProcurementPanelModel";
const items=[{itemId:"a",name:"饮料",unit:"瓶",unitPriceCents:125,warehouseQuantity:3,shelfQuantity:1},{itemId:"b",name:"面包",unit:"个",unitPriceCents:200,warehouseQuantity:0,shelfQuantity:1}];
describe("procurement UI-only drafts",()=>{
  it("defaults budget to selected actual listed cost, preserves independent custom upper bound and restores auto",()=>{ const d=new ProcurementDraft();d.adjust("a",5);d.adjust("b",2);expect(d.estimated(items)).toBe(1025);expect(d.effectiveBudget(items)).toBe(1025);d.adjustBudget(items,500);d.adjust("a",1);expect(d.effectiveBudget(items)).toBe(1525);d.autoBudget();expect(d.effectiveBudget(items)).toBe(1150); });
  it("clamps quantities to 999, removes 0 lines, clears when supplier changes",()=>{const d=new ProcurementDraft();d.adjust("a",1000);d.adjust("b",1);d.adjust("b",-5);expect(d.lines()).toEqual([{itemId:"a",quantity:999}]);d.adjustBudget(items,-999999);expect(d.effectiveBudget(items)).toBe(0);d.clear();expect(d.lines()).toEqual([]);expect(d.effectiveBudget(items)).toBe(0);});
  it("retains unique persisted request IDs and does not represent failures as complete",()=>{const orders=[{requestId:"ui_procurement_1"},{requestId:"ui_procurement_2"}] as ProcurementOrderView[];expect(nextProcurementRequestId(orders)).toBe("ui_procurement_3");expect(procurementPhaseIndex("failed")).toBe(-1);expect(procurementPhaseIndex("receiving")).toBe(4);expect(procurementTerminal("receiving")).toBe(false);expect(procurementTerminal("completed")).toBe(true);});
});

it("refresh key ignores sub-five-minute movement but notices terminal and actual financial changes",()=>{
  const base={orderId:"1",requestId:"r",employeeId:"e",supplierId:"s",phase:"returning",lines:[{itemId:"a",quantity:2}],budgetCents:500,estimatedCostCents:250,actualCostCents:null,actualReceivedQuantity:null,cancelAllowed:true,cancelRequested:false,statusReason:null,remainingMinutes:19,elapsedMinutes:12};
  expect(procurementOrderRefreshKey([base])).toBe(procurementOrderRefreshKey([{...base,remainingMinutes:16,elapsedMinutes:14}]));
  expect(procurementOrderRefreshKey([base])).not.toBe(procurementOrderRefreshKey([{...base,remainingMinutes:14}]));
  expect(procurementOrderRefreshKey([base])).not.toBe(procurementOrderRefreshKey([{...base,phase:"completed",actualCostCents:250,actualReceivedQuantity:2,cancelAllowed:false}]));
  expect(procurementOrderRefreshKey([base])).not.toBe(procurementOrderRefreshKey([{...base,cancelRequested:true}]));
});
