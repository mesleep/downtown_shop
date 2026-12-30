import type {StoreCustomerStatus,StoreLeaveReason} from "../../domain/customer/CustomerStoreSimulation";
import type {SpeechCandidate} from "./WorldSpeechBubblePolicy";
interface ActualCustomer {readonly id:string;readonly status:StoreCustomerStatus;readonly statusSinceMinute:number;readonly crowdWaitMinutes?:number;readonly leaveReason:StoreLeaveReason|null;readonly location:{readonly x:number;readonly y:number};readonly journeyArrived:boolean}
interface ActualConsultation {readonly customerId:string;readonly requestId:string;readonly questionText:string}
interface Observation {readonly minute:number;readonly wait:number;readonly x:number;readonly y:number;readonly streak:number;readonly status:StoreCustomerStatus}
const WALKING:ReadonlySet<StoreCustomerStatus>=new Set(["walking_to_browse","walking_to_shelf","walking_to_queue","walking_to_food_order","walking_to_food_pickup","walking_to_food_seat","walking_to_food_addon","leaving"]);
const leaveText:Partial<Record<StoreLeaveReason,string>>={out_of_stock:"唉，没有我要的货。",queue_timeout:"排队太久了，先走吧。",patience_exhausted:"等太久了，下次再来吧。",price_too_high:"有点贵，还是算了。",budget_insufficient:"还是超预算了。",no_matching_items:"没有我想买的东西。",service_interrupted:"这次没买成，下次吧。"};
export const CROWD_SPEECH_BLOCK_MINUTES=2;
export class CustomerSpeechPolicy{
  private readonly observations=new Map<string,Observation>();
  public clear():void{this.observations.clear();}
  public observe(minute:number,customers:readonly ActualCustomer[],pending:readonly ActualConsultation[]):readonly SpeechCandidate[]{
    const present=new Set(customers.map(c=>c.id));this.observations.forEach((_,id)=>{if(!present.has(id))this.observations.delete(id);});
    const candidates:SpeechCandidate[]=[];
    for(const c of customers){
      const p=this.observations.get(c.id),w=c.crowdWaitMinutes??0;
      const walking=WALKING.has(c.status)&&!c.journeyArrived;
      const same=!!p&&Math.hypot(c.location.x-p.x,c.location.y-p.y)<0.01;
      const newTick=!!p&&minute===p.minute+1;
      const blocked=walking&&newTick&&same&&w>p!.wait&&c.status===p!.status;
      const streak=p&&minute===p.minute&&walking&&same&&c.status===p.status?p.streak:blocked?p!.streak+1:0;
      this.observations.set(c.id,{minute,wait:w,x:c.location.x,y:c.location.y,streak,status:c.status});
      for(const q of pending.filter(r=>r.customerId===c.id&&r.questionText.trim()!==""))candidates.push({actorId:c.id,key:"consult:"+q.requestId,text:q.questionText,priority:100,repeat:true});
      if(c.status==="leaving"&&c.leaveReason&&p&&p.status!=="leaving"){
        const text=leaveText[c.leaveReason];if(text)candidates.push({actorId:c.id,key:"leave:"+c.id+":"+c.statusSinceMinute,text,priority:80});
      }
      // Keep actual recent leaving reason eligible during the early exit; not reissued on later visits.
      else if(c.status==="leaving"&&c.leaveReason&&p&&minute-c.statusSinceMinute<=4){
        const text=leaveText[c.leaveReason];if(text)candidates.push({actorId:c.id,key:"leave:"+c.id+":"+c.statusSinceMinute,text,priority:80});
      }
      if(streak>=CROWD_SPEECH_BLOCK_MINUTES)candidates.push({actorId:c.id,key:"crowd:"+c.id,text:"好挤啊，根本过不去",priority:60,repeat:true});
      else if(c.status==="waiting_for_food"&&minute-c.statusSinceMinute>=4)candidates.push({actorId:c.id,key:"food:"+c.id,text:"还要等多久呀？",priority:40,repeat:true});
      else if(c.status==="waiting_for_seat"&&minute-c.statusSinceMinute>=2)candidates.push({actorId:c.id,key:"seat:"+c.id,text:"还有空座位吗？",priority:40,repeat:true});
    }
    return candidates;
  }
}
