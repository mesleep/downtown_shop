import { FOOD_TABLE_TAG,FOOD_BAR_TAG } from "../../domain/layout/PreparedFoodFacilityCatalog";
import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { CustomerStoreSimulation } from "../../domain/customer/CustomerStoreSimulation";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { EmployeeWorkRoster } from "../employee/EmployeeWorkRoster";
import type { StoreLayoutService } from "../layout/StoreLayoutService";
import type { EmployeeCookPort } from "../employee/EmployeeCookPort";
import { PreparedFoodService,type FoodSpatialPort } from "./PreparedFoodService";
import { resolvePreparedFoodSpace,type PreparedFoodSpace } from "./PreparedFoodSpace";

/** The only runtime bridge. Actual committed geometry and existing actor services are its inputs. */
export class PreparedFoodRuntimeBridge {
  private roster:EmployeeWorkRoster|undefined;
  private service:PreparedFoodService|undefined;
  private key:string="";
  private route:ReturnType<CustomerStoreSimulation["getRoute"]>|undefined;
  private cached:PreparedFoodSpace|undefined;
  public constructor(private readonly layout:StoreLayoutService,private readonly customers:CustomerStoreSimulation){}
  public getSpace():PreparedFoodSpace {
    const snap=this.layout.getSnapshot(),key=JSON.stringify(snap),route=this.customers.getRoute();
    if(!this.cached||this.key!==key||this.route!==route){
      this.cached=resolvePreparedFoodSpace(snap,this.layout.getDefinition(),route);
      if(!this.cached.ok)throw Error("INVALID_PREPARED_FOOD_SPACE");
      this.key=key;this.route=route;
    }
    return this.cached;
  }
  public readonly cookPort:EmployeeCookPort={
    getStations:()=>this.getSpace().getStations(),
    getWorkerAssignment:id=>this.service?.getWorkerAssignment(id)??null,
    interruptWorker:(id,m)=>this.service?.interruptWorker(id,m)??true,
  };
  public readonly spatial:FoodSpatialPort&{getNominalSeats():number}={
    getNominalSeats:()=>this.layout.getSnapshot().instances.reduce((sum,i)=>{if(i.spaceId!=="shop_floor")return sum;const entry=this.layout.getCatalogEntry(i.catalogId);return sum+(entry?.tags.includes(FOOD_TABLE_TAG)?4:entry?.tags.includes(FOOD_BAR_TAG)?3:0);},0),
    getStations:()=>this.getSpace().getStations(),
    getSeats:()=>this.getSpace().getSeats(),
    getWorkerOffers:()=>{const minute=this.service?.getCurrentMinute();return (this.roster?.getFoodWorkerOffers()??[]).filter(o=>{const worker=this.roster?.getAutomation(o.id);if(minute===undefined||!worker)return true;const t=minute%1440;return t>=worker.definition.workStartMinuteOfDay&&t<worker.definition.workEndMinuteOfDay&&minute>=worker.getLeaveUntil();});},
    getCustomerPosition:id=>this.customers.getCustomerLocation(id),
    getSeatTravelMinutes:(id,seatId)=>{const seat=this.getSpace().seats.find(s=>s.id===seatId);return seat?this.customers.estimateTravelMinutes(id,seat.pointId):null;},
    getAddonAccessPoints:id=>this.getSpace().getAddonAccessPoints(id),
  };
  public attachRoster(roster:EmployeeWorkRoster):void{this.roster=roster;}
  public create(config:GameConfigRegistry,economy:ShopEconomy,minute:number,raw?:unknown):PreparedFoodService{
    if(!this.roster)throw Error("PREPARED_FOOD_NEEDS_ROSTER");
    const service=new PreparedFoodService(config,economy,this.spatial,minute);
    this.service=service;
    if(raw!==undefined)service.restoreSnapshot(raw);
    this.customers.setPreparedFoodJourney(service,()=>this.getSpace());
    this.customers.validatePreparedFoodLinks();
    return service;
  }
}
