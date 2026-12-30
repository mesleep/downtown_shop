const {test}=require("node:test"),assert=require("node:assert/strict");
const S=require("../../build/customer-shopping-prototype/shopping-core.cjs"),G=S.G;
const room=(objects,entry={x:3,y:6})=>({cols:8,rows:7,entry,doorCells:[entry],objects});
const shelf=(id,type,x,y,rot=0,extra={})=>({id,type,x,y,rot,...extra});
const ids=slots=>slots.map(s=>[s.x,s.y,s.face]).sort();
test("2-sided regular shelf excludes ends, rotates with footprint; central island has eight directional slots",()=>{
 const small=shelf("a","small",2,2);
 assert.deepEqual(ids(S.rawSlots(small)),[[2,1,"N"],[2,3,"S"],[3,1,"N"],[3,3,"S"]]);
 assert.deepEqual(ids(S.rawSlots({...small,rot:1})),[[1,2,"W"],[1,3,"W"],[3,2,"E"],[3,3,"E"]]);
 const island=shelf("b","island",2,2);assert.equal(S.rawSlots(island).length,8);assert.equal(new Set(S.rawSlots(island).map(p=>p.face)).size,4);
 assert.equal(S.rawSlots(shelf("c","large",1,2)).length,6);assert.equal(S.rawSlots(shelf("d","special",1,2)).length,4);
});
test("wall, occupied and disconnected ports excluded; shared adjacent cell not double-counted",()=>{
 const a=shelf("a","small",1,0),b=shelf("b","small",1,2);
 const layout=room([a,b]);assert.equal(S.serviceSlots(layout).filter(p=>p.fixtureId==="a").length,2);
 assert.equal(S.serviceSlots(layout).length,6);assert.equal(S.distinctSlots(layout).size,4);
 assert.equal(S.distinctSlots(layout).get("1,1").length,2);
 const blocked=room([a,shelf("wall","small",1,1)]);assert.equal(S.serviceSlots(blocked).filter(p=>p.fixtureId==="a").length,0);
 const trapped=room([shelf("a","small",1,0),shelf("wall1","large",0,2),shelf("wall2","large",3,2),shelf("wall3","small",6,2)]);
 assert.equal(S.serviceSlots(trapped).filter(p=>p.fixtureId==="a").length,0);
 const doorSlot=room([shelf("b","small",3,5)]);assert.equal(S.serviceSlots(doorSlot).some(p=>p.x===3&&p.y===6),false);
});
test("single-side and double-side cold cabinets, only compatible temperature demand",()=>{
 const fridge=shelf("f","fridge",1,2,0,{coldMode:"chilled"}),freezer=shelf("z","freezer",4,2,0,{coldMode:"frozen"});
 assert.equal(S.rawSlots(fridge).length,2);assert.equal(S.rawSlots(freezer).length,4);
 const seq=[{id:"c",arrivalTick:1,demand:"chilled"},{id:"z",arrivalTick:3,demand:"frozen"},{id:"g",arrivalTick:5,demand:"general"}];
 const sim=S.simulate(room([fridge,freezer]),{sequence:seq,horizon:70});
 assert.equal(sim.customers[0].result,"complete");assert.equal(sim.customers[1].result,"complete");assert.equal(sim.customers[2].reason,"no-compatible-slot");
 assert.ok(sim.logs.some(l=>l.id==="c"&&l.text.includes("立式单面冷柜")));assert.ok(sim.logs.some(l=>l.id==="z"&&l.text.includes("卧式双面冷柜")));
 const noCold=S.simulate(room([shelf("a","small",2,2)]),{sequence:seq.slice(0,1),horizon:50});assert.equal(noCold.customers[0].reason,"no-compatible-slot");
});
test("two people concurrently shop different faces of central island and duration is exact",()=>{
 const s=S.create(room([shelf("a","island",3,2)]),{sequence:Array.from({length:4},(_,i)=>({id:"island-"+i,arrivalTick:i+1,demand:"general"})),shoppingTicks:12,horizon:80});
 let concurrent=false;
 for(let i=0;i<80;i++){S.tick(s);const shopping=s.customers.filter(c=>c.state==="shopping");if(new Set(shopping.map(c=>c.reservation.face)).size>=2){concurrent=true;assert.equal(shopping.length,new Set(shopping.map(c=>c.reservation.key)).size)}}
 assert.equal(concurrent,true);for(const c of s.customers){assert.equal(c.result,"complete");assert.equal(c.shoppingEnd-c.shoppingStart,12);assert.equal(c.state,"exited");assert.equal(c.reservation,null)}
});
test("shared port reserved for only one customer, later releases; completion recorded exactly once",()=>{
 const s=S.create(room([shelf("a","small",2,2),shelf("b","small",2,4)]),{sequence:Array.from({length:8},(_,i)=>({id:"c"+i,arrivalTick:i*2+1,demand:"general"})),shoppingTicks:6,horizon:120});
 for(let i=0;i<120;i++){S.tick(s);const reserved=s.customers.filter(c=>c.reservation);assert.equal(reserved.length,new Set(reserved.map(c=>c.reservation.key)).size)}
 assert.equal(s.customers.some(c=>c.result==="complete"),true);for(const c of s.customers){assert.equal(s.logs.filter(l=>l.id===c.id&&l.text.startsWith("选购完成")).length,c.result==="complete"?1:0);assert.equal(c.reservation,null)}
});
test("physical cell exclusion and cardinal movement at every step, no collisions or opposite swap",()=>{
 for(const name of ["open","tight"]){const s=S.create(S.preset(name));for(let i=0;i<s.tuning.horizon;i++){
  S.tick(s);const people=s.customers.filter(c=>c.pos);assert.equal(people.length,S.occupancy(s).size);
  for(const c of people)assert.equal(G.blocked(s.layout,c.pos.x,c.pos.y),false);
  for(const m of s.moves){assert.equal(Math.abs(m.from.x-m.to.x)+Math.abs(m.from.y-m.to.y),1);assert.equal(G.blocked(s.layout,m.to.x,m.to.y),false);
   assert.equal(s.moves.some(n=>m.id!==n.id&&G.equal(m.from,n.to)&&G.equal(m.to,n.from)),false)}
 }}
});
test("wait timeout, abandon, exit and completion accounting under congestion and deterministic layout comparison",()=>{
 const open=S.simulate(S.preset("open")),tight=S.simulate(S.preset("tight"));const a=S.metrics(open),b=S.metrics(tight);
 assert.deepEqual(S.metrics(S.simulate(S.preset("open"))),a);
 assert.deepEqual(open.customers.map(c=>[c.id,c.demand,c.arrivalTick]),tight.customers.map(c=>[c.id,c.demand,c.arrivalTick]));
 assert.equal(a.complete+a.abandoned,30);assert.equal(b.complete+b.abandoned,30);assert.equal(a.exited,30);assert.equal(b.exited,30);assert.equal(((a.reasons["slot-timeout"]??0)+(a.reasons["path-timeout"]??0))>0,true);assert.ok(b.congestion>a.congestion);assert.ok(b.complete<a.complete);assert.ok(b.slots>a.slots);
 assert.equal(S.create(S.preset("open")).tick,0);
});
test("placement validation and edited layout no longer shares prior simulation state",()=>{
 const layout=S.preset("open"),s=S.create(layout);S.tick(s);
 const wrong=G.clone(layout);wrong.objects.push(shelf("wrong","small",3,6));assert.equal(S.validateLayout(wrong).ok,false);
 wrong.objects.pop();wrong.objects.push(shelf("wrong","small",0,0));assert.equal(S.validateLayout(wrong).ok,false);
 const changed=G.clone(layout);changed.objects=changed.objects.filter(o=>o.id!=="cold");const fresh=S.create(changed);
 assert.equal(fresh.tick,0);assert.equal(fresh.customers.every(c=>c.pos===null&&c.reservation===null),true);assert.equal(s.layout.objects.length,5);assert.equal(fresh.layout.objects.length,4);
});

test("satisfaction recorded only on actual exit, exactly once; waiting after completion does not undo completion",()=>{
 const s=S.create(S.preset("tight"));
 let seenCompletedStillInside=false;
 for(let i=0;i<180;i++){S.tick(s);for(const c of s.customers){const records=s.experiences.filter(e=>e.id===c.id);assert.equal(records.length,c.state==="exited"?1:0);if(c.result==="complete"&&c.state!=="exited"){seenCompletedStillInside=true;assert.equal(records.length,0)}if(c.result==="complete")assert.equal(c.reason,null)}}
 assert.equal(seenCompletedStillInside,true);assert.equal(s.experiences.length,30);
 for(const e of s.experiences){assert.equal(e.wait,e.preShopWait+e.exitWait);assert.equal(e.score,e.result==="complete"?95-Math.min(35,e.wait):e.reason==="no-compatible-slot"?40:30)}
 const m=S.metrics(s);assert.equal(m.satisfactionSamples,20);assert.equal(m.satisfaction,Math.round(s.experiences.slice(-20).reduce((n,e)=>n+e.score,0)/2)/10);
 assert.equal(S.metrics(S.create(S.preset("open"))).satisfaction,null);
 assert.ok(S.metrics(S.simulate(S.preset("open"))).satisfaction>m.satisfaction);
 assert.ok(s.experiences.some(e=>e.result==="complete"&&e.exitWait>0));
});
