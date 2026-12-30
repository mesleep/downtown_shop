/* Deterministic, standalone shopping experiment. Injects the TASK-031 grid module; no DOM or clock. */
(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory(require("./facility-core.cjs"));else root.Shopping=factory(root.IsoGrid)})(typeof globalThis==="object"?globalThis:this,function(G){
 const faces={small:["N","S"],large:["N","S"],special:["N","S"],island:["N","E","S","W"],fridge:["S"],freezer:["N","S"]};
 const types=G.types;
 const TUNING={shoppingTicks:6,arrivalEvery:3,patience:32,customers:30,horizon:180};
 const categories=["general","chilled","general","frozen","general","general","chilled","general","frozen","general"];
 function sequence(count=TUNING.customers,every=TUNING.arrivalEvery){return Array.from({length:count},(_,i)=>({id:"C"+String(i+1).padStart(2,"0"),arrivalTick:1+i*every,demand:categories[i%categories.length]}))}
 const preset=(name)=>({cols:8,rows:7,entry:{x:3,y:6},doorCells:[{x:3,y:6}],objects:name==="tight"?[
   {id:"large",type:"large",x:0,y:3,rot:0},{id:"island",type:"island",x:3,y:2,rot:0},{id:"small",type:"small",x:6,y:3,rot:0},
   {id:"cold",type:"fridge",x:1,y:0,rot:0,coldMode:"chilled"},{id:"frozen",type:"freezer",x:5,y:0,rot:0,coldMode:"frozen"}
 ]:[
   {id:"large",type:"large",x:0,y:0,rot:0},{id:"island",type:"island",x:3,y:2,rot:0},{id:"small",type:"small",x:5,y:4,rot:0},
   {id:"cold",type:"fridge",x:0,y:4,rot:0,coldMode:"chilled"},{id:"frozen",type:"freezer",x:6,y:0,rot:0,coldMode:"frozen"}
 ]});
 function demandFor(o){return o.type==="fridge"||o.type==="freezer"?(o.coldMode??(o.type==="fridge"?"chilled":"frozen")):"general"}
 /** Port generation in unrotated footprint, rotating coordinates and face normals together. */
 function rawSlots(o){
   const t=types[o.type],f=faces[o.type]??[],result=[];
   for(const face of f){
     for(let i=0;i<(face==="N"||face==="S"?t.w:t.h);i++){
       let x=face==="N"||face==="S"?i:face==="E"?t.w:-1;
       let y=face==="E"||face==="W"?i:face==="S"?t.h:-1;
       let w=t.w,h=t.h,dir=face;
       for(let r=0;r<o.rot;r++){[x,y]=[h-1-y,x];[w,h]=[h,w];dir={N:"E",E:"S",S:"W",W:"N"}[dir]}
       const p={x:x+o.x,y:y+o.y,face:dir,fixtureId:o.id,demand:demandFor(o)};
       result.push({...p,key:G.key(p.x,p.y)});
     }
   }
   return result;
 }
 function serviceSlots(layout){
   const reachable=G.reachable(layout);
   return layout.objects.flatMap(rawSlots).filter(s=>reachable.has(s.key)&&!G.equal(layout.entry,s));
 }
 function distinctSlots(layout){const all=serviceSlots(layout),byCell=new Map();for(const s of all){const list=byCell.get(s.key)??[];list.push(s);byCell.set(s.key,list)}return byCell}
 function validateLayout(layout){
   const occupied=new Set(),ids=new Set();
   for(const o of layout.objects){
     if(ids.has(o.id)||!types[o.type]||!Number.isInteger(o.rot)||o.rot<0||o.rot>3||!types[o.type].rotations.includes(o.rot*90))return {ok:false,reason:"无效设施或方向"};
     ids.add(o.id);
     if((o.type==="fridge"||o.type==="freezer")&&o.coldMode!==undefined&&!["chilled","frozen"].includes(o.coldMode))return {ok:false,reason:"无效温层"};
     for(const p of G.cells(o)){const k=G.key(p.x,p.y);if(!G.inside(layout,p.x,p.y))return {ok:false,reason:"超出店铺"};if(G.equal(layout.entry,p))return {ok:false,reason:"入口必须留空"};if(occupied.has(k))return {ok:false,reason:"设施重叠"};occupied.add(k)}
   }
   return {ok:true,free:layout.cols*layout.rows-occupied.size,slots:distinctSlots(layout).size};
 }
 /** BFS excludes currently occupied customer cells; static fallback is only for cause classification. */
 function route(layout,from,to,occupied=new Set()){
   if(G.blocked(layout,from.x,from.y)||G.blocked(layout,to.x,to.y))return null;
   const q=[from],seen=new Map([[G.key(from.x,from.y),null]]);
   for(let i=0;i<q.length;i++){
     const p=q[i];if(G.equal(p,to)){const a=[];for(let v=p;v;v=seen.get(G.key(v.x,v.y)))a.push(v);return a.reverse()}
     for(const n of G.neighbors(layout,p)){const k=G.key(n.x,n.y);if(!seen.has(k)&&!occupied.has(k)){seen.set(k,p);q.push(n)}}
   }
   return null;
 }
 const active=c=>c.pos!==null&&c.state!=="exited";
 const onFloor=s=>s.customers.filter(active);
 const occupancy=s=>new Map(onFloor(s).map(c=>[G.key(c.pos.x,c.pos.y),c.id]));
 const busySlots=s=>new Map(s.customers.filter(c=>c.reservation!==null).map(c=>[c.reservation.key,c]));
 function create(layout,options={}){
   const validation=validateLayout(layout);if(!validation.ok)throw Error(validation.reason);
   const {targetPolicy, experiencePolicy, visitPolicy, ...tuningOptions}=options;
   const tuning={...TUNING,...tuningOptions};
   for(const k of Object.keys(TUNING))if(!Number.isInteger(tuning[k])||tuning[k]<1)throw Error("invalid "+k);
   const demands=options.sequence??sequence(tuning.customers,tuning.arrivalEvery);
   if(new Set(demands.map(d=>d.id)).size!==demands.length||demands.some(d=>!Number.isInteger(d.arrivalTick)||d.arrivalTick<1||!["general","chilled","frozen"].includes(d.demand)))throw Error("invalid demand sequence");
   const customers=demands.map(d=>({...d,state:"scheduled",pos:null,reservation:null,remaining:0,wait:0,preShopWait:0,exitWait:0,waitStreak:0,steps:0,result:null,reason:null,shoppingStart:null,shoppingEnd:null,enteredAt:null,exitedAt:null,blockedReason:null}));
   return {layout:G.clone(layout),tuning,customers,tick:0,congestion:0,logs:[],moves:[],experiences:[],...(targetPolicy?{targetPolicy,fixtureSelections:[],fixtureCompletions:[]}: {}),...(experiencePolicy?{experiencePolicy}: {}),...(visitPolicy?{visitPolicy}: {})};
 }
 function log(s,c,text){s.logs.push({tick:s.tick,id:c.id,text});if(s.logs.length>400)s.logs.shift()}
 function finishShopping(s,c){
   c.result="complete";c.shoppingEnd=s.tick;if(s.fixtureCompletions)s.fixtureCompletions.push({customerId:c.id,fixtureId:c.reservation.fixtureId,tick:s.tick});c.reservation=null;c.remaining=0;c.state="leaving";c.waitStreak=0;
   log(s,c,"选购完成，开始离店");
 }
 function recordExperience(s,c){
   if(s.experiences.some(e=>e.id===c.id))return;
   const baseline=c.result==="complete"?95-Math.min(35,c.wait):c.reason==="no-compatible-slot"?40:30;
   const score=s.experiencePolicy?Math.max(0,Math.min(100,s.experiencePolicy(s.layout,c,baseline))):baseline;
   s.experiences.push({id:c.id,score,result:c.result,reason:c.reason??(c.wait>0?"completed-with-wait":"completed-smoothly"),wait:c.wait,preShopWait:c.preShopWait,exitWait:c.exitWait,tick:s.tick});
   log(s,c,"满意度 "+score+" 分");
 }
 function abandon(s,c,reason){
   if(c.result!==null)return;
   c.result="abandoned";c.reason=reason;c.reservation=null;c.remaining=0;c.waitStreak=0;
   if(c.pos===null){c.state="exited";c.exitedAt=s.tick;recordExperience(s,c)}else c.state="leaving";
   log(s,c,reason==="no-compatible-slot"?"无可达的兼容陈列位":reason==="door-timeout"?"门口等待超时":reason==="slot-timeout"?"选购位等待超时":"通路拥堵超时，放弃选购");
 }
 function wait(s,c,reason){
   c.wait++;if(c.state==="leaving")c.exitWait++;else c.preShopWait++;c.waitStreak++;c.blockedReason=reason;s.congestion++;
   if(c.result===null&&c.preShopWait>=s.tuning.patience)abandon(s,c,c.pos===null?"door-timeout":reason==="waiting-slot"?"slot-timeout":"path-timeout");
 }
 function move(s,c,target,occupied){
   const blocked=new Set(occupied.keys());blocked.delete(G.key(c.pos.x,c.pos.y));
   const path=route(s.layout,c.pos,target,blocked);
   if(!path){wait(s,c,c.state==="leaving"?"exit-blocked":"path-blocked");return false}
   if(path.length===1)return true;
   const from=G.clone(c.pos),to=path[1],key=G.key(to.x,to.y);
   if(occupied.has(key))throw Error("collision invariant");
   occupied.delete(G.key(from.x,from.y));occupied.set(key,c.id);c.pos=to;c.steps++;c.waitStreak=0;c.blockedReason=null;
   s.moves.push({id:c.id,from,to});
   return G.equal(to,target);
 }
 function reserve(s,c,occupied,slots){
   const compatible=slots.filter(p=>p.demand===c.demand);
   if(!compatible.length){abandon(s,c,"no-compatible-slot");return false}
   const reserved=busySlots(s),block=new Set(occupied.keys());block.delete(G.key(c.pos.x,c.pos.y));
   // Only reserve a service position with a currently open path. FIFO customer iteration resolves contention.
   const candidates=compatible.flatMap(p=>reserved.has(p.key)||block.has(p.key)?[]:((path)=>path?[{p,dist:path.length}]:[])(route(s.layout,c.pos,p,block)));
   candidates.sort((a,b)=>(s.targetPolicy?(s.targetPolicy(s.layout,c,a.p,a.dist)-s.targetPolicy(s.layout,c,b.p,b.dist)):0)||a.dist-b.dist||a.p.key.localeCompare(b.p.key)||a.p.fixtureId.localeCompare(b.p.fixtureId));
   if(!candidates.length){wait(s,c,"waiting-slot");return false}
   c.reservation=candidates[0].p;if(s.fixtureSelections)s.fixtureSelections.push({customerId:c.id,fixtureId:c.reservation.fixtureId,tick:s.tick,demand:c.demand});c.state="moving";c.waitStreak=0;
   log(s,c,"预约 "+types[s.layout.objects.find(o=>o.id===c.reservation.fixtureId).type].name+" "+c.reservation.face+" 面");
   return true;
 }
 function exit(s,c,occupied){
   if(move(s,c,s.layout.entry,occupied)){occupied.delete(G.key(c.pos.x,c.pos.y));c.pos=null;c.state="exited";c.exitedAt=s.tick;c.blockedReason=null;c.reservation=null;recordExperience(s,c);log(s,c,"离店")}
 }
 function tick(s){
   s.tick++;s.moves=[];
   for(const c of s.customers){c.blockedReason=null;if(c.state==="scheduled"&&c.arrivalTick<=s.tick)c.state="outside"}
   const occupied=occupancy(s),slots=serviceSlots(s.layout);
   // Existing shoppers consume exactly one tick, movement afterward cannot enter a still-occupied cell;
   // release the slot on completion but maintain collision until walking away.
   const floor=onFloor(s);
   for(const c of floor.filter(c=>c.state==="shopping")){
     c.remaining--;if(c.remaining===0)finishShopping(s,c);
   }
   // Customers leaving first (FIFO creation order); can never swap occupied cells.
   for(const c of floor.filter(c=>c.state==="leaving"))exit(s,c,occupied);
   for(const c of floor.filter(c=>c.state==="searching"||c.state==="moving")){
     if(c.state==="searching"&&!reserve(s,c,occupied,slots))continue;
     if(c.state==="moving"&&move(s,c,c.reservation,occupied)){
       c.state="shopping";c.remaining=s.tuning.shoppingTicks;c.shoppingStart=s.tick;log(s,c,"到达服务位，开始选购");
     }
   }
   // One entry per tick; entry occupied means all due arrivals queue outside and accrue waiting.
   const doorKey=G.key(s.layout.entry.x,s.layout.entry.y);
   const queue=s.customers.filter(c=>c.state==="outside");
   for(const c of queue){
     if(occupied.has(doorKey)){wait(s,c,"door-blocked");continue}
     c.state="searching";c.pos={...s.layout.entry};c.enteredAt=s.tick;c.waitStreak=0;occupied.set(doorKey,c.id);log(s,c,"进入店内");
   }
   if(s.visitPolicy)for(const c of onFloor(s))c.experienceExposure=Math.max(c.experienceExposure??0,s.visitPolicy(s.layout,c));
   return s;
 }
 function metrics(s){
   const due=s.customers.filter(c=>c.arrivalTick<=s.tick);
   const counts={complete:0,abandoned:0,exited:0,active:0,queued:0,scheduled:0,averageWait:0,averagePreShopWait:0,averageExitWait:0,satisfaction:null,satisfactionSamples:0,experienceTotal:s.experiences.length,congestion:s.congestion,walkSteps:0,slots:distinctSlots(s.layout).size,shoppingNow:0,reasons:{}};
   for(const c of s.customers){if(c.result==="complete")counts.complete++;if(c.result==="abandoned"){counts.abandoned++;counts.reasons[c.reason]=(counts.reasons[c.reason]??0)+1}
     if(c.state==="exited")counts.exited++;else if(c.state==="outside")counts.queued++;else if(c.state==="scheduled")counts.scheduled++;else counts.active++;
     if(c.state==="shopping")counts.shoppingNow++;counts.walkSteps+=c.steps;
   }
   const mean=(property)=>due.length?Math.round(due.reduce((v,c)=>v+c[property],0)*10/due.length)/10:0;
   counts.averageWait=mean("wait");counts.averagePreShopWait=mean("preShopWait");counts.averageExitWait=mean("exitWait");
   const latest=s.experiences.slice(-20);counts.satisfactionSamples=latest.length;counts.satisfaction=latest.length?Math.round(latest.reduce((v,e)=>v+e.score,0)*10/latest.length)/10:null;
   return counts;
 }
 function simulate(layout,options={}){const s=create(layout,options);while(s.tick<s.tuning.horizon)tick(s);return s}
 return {G,faces,types,TUNING,sequence,preset,rawSlots,serviceSlots,distinctSlots,validateLayout,route,create,tick,metrics,simulate,occupancy,busySlots};
});
