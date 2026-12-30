import type { FoodStation,FoodWorkerOffer } from "../prepared-food/PreparedFoodService";
/** Root supplies committed-layout service points and real food job ownership. No shadow orders. */
export interface EmployeeCookPort {
  getStations():readonly FoodStation[];
  getWorkerAssignment(workerId:string):unknown|null;
  /** Cancel only actual ongoing unpaid preparation via existing service, then allow handoff. */
  interruptWorker?(workerId:string,minute:number):boolean;
}
export type { FoodWorkerOffer };
