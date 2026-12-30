import {describe,it,expect} from "vitest";
import {WorldSpeechBubblePolicy} from "../../../assets/scripts/presentation/speech/WorldSpeechBubblePolicy";
import {CustomerSpeechPolicy} from "../../../assets/scripts/presentation/speech/CustomerSpeechPolicy";
const viewport={width:1280,height:720},actor=(id:string,key:string,priority=60,repeat=true,text="好挤啊，根本过不去")=>({actorId:id,key,priority,repeat,text});
const positions:Record<string,{x:number;y:number}>={a:{x:200,y:300},b:{x:205,y:300},c:{x:700,y:300},d:{x:1000,y:400},off:{x:220,y:700}};
const anchor=(id:string)=>positions[id]??null;
describe("generic world speech overlay policy",()=>{
  it("prioritizes consultation, max 2, rejects overlap and offscreen, stable actor ids",()=>{
    const p=new WorldSpeechBubblePolicy();
    const out=p.sync([actor("a","a"),actor("b","b",100,true,"请问还有瓶装水吗？"),actor("c","c"),actor("d","d"),actor("off","off",120)],anchor,viewport,0);
    expect(out.map(x=>x.key)).toEqual(["b","c"]);
    expect(out.every(b=>b.anchor.y<b.y&&b.y+b.height/2<=viewport.height-55)).toBe(true);
  });
  it("holds on pause, expires, short cooldown and responds to disappearing real candidate",()=>{
    const p=new WorldSpeechBubblePolicy(),c=actor("a","consult:01",100);
    expect(p.sync([c],anchor,viewport,0)).toHaveLength(1);
    expect(p.sync([c],anchor,viewport,3)).toHaveLength(1);
    expect(p.sync([c],anchor,viewport,0)).toHaveLength(1);
    expect(p.sync([c],anchor,viewport,.5)).toHaveLength(0);
    expect(p.sync([c],anchor,viewport,7.9)).toHaveLength(0);
    expect(p.sync([c],anchor,viewport,.1)).toHaveLength(1);
    expect(p.sync([],anchor,viewport,0)).toHaveLength(0);
    p.clear();expect(p.sync([c],anchor,viewport,0,false)).toHaveLength(0);
    expect(p.sync([c],anchor,viewport,0,true)).toHaveLength(1);
  });
});
describe("customer actual feedback policy",()=>{
  const c=(minute:number,wait:number,x=10,status:"walking_to_shelf"|"queued"|"leaving"|"waiting_for_food"="walking_to_shelf",reason:null|"out_of_stock"|"queue_timeout"=null)=>({id:"a",status,statusSinceMinute:status==="leaving"?minute:0,crowdWaitMinutes:wait,leaveReason:reason,location:{x,y:10},journeyArrived:false});
  it("does not treat history, skipped ticks, queueing and actual movement as current blockage",()=>{
    const p=new CustomerSpeechPolicy();
    expect(p.observe(10,[c(10,50)],[])).toEqual([]);
    expect(p.observe(11,[c(11,51)],[])).toEqual([]);
    expect(p.observe(12,[c(12,52)],[])[0]?.text).toBe("好挤啊，根本过不去");
    expect(p.observe(12,[c(12,52)],[])).toHaveLength(1);
    expect(p.observe(13,[c(13,53,30)],[])).toEqual([]);
    expect(p.observe(15,[c(15,55,30)],[])).toEqual([]);
    expect(p.observe(16,[c(16,56,30,"queued")],[])).toEqual([]);
    expect(p.observe(17,[c(17,57,30,"queued")],[])).toEqual([]);
    expect(p.observe(18,[],[])).toEqual([]);
  });
  it("consultation exact text, answering removes it; true reasons and food waits distinct",()=>{
    const p=new CustomerSpeechPolicy(),q={customerId:"a",requestId:"consult_1",questionText:"请问还有口香糖吗？"};
    expect(p.observe(1,[c(1,0)],[q])[0]?.text).toBe(q.questionText);
    expect(p.observe(1,[c(1,0)],[])).toEqual([]);
    expect(p.observe(2,[c(2,0,10,"leaving","out_of_stock")],[])[0]?.text).toContain("没有我要的货");
    p.clear();p.observe(3,[c(3,0,10,"queued")],[]);
    expect(p.observe(4,[c(4,0,10,"leaving","queue_timeout")],[])[0]?.text).toContain("排队太久");
    p.clear();expect(p.observe(5,[c(5,1,10,"waiting_for_food")],[])[0]?.text).toContain("等多久");
  });
});
