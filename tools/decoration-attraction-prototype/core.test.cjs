const assert=require("node:assert/strict"),{test}=require("node:test"),D=require("../../build/decoration-attraction-prototype/decoration-core.cjs"),S=D.S,G=D.G;
const score=(s,id)=>s.experiences.find(x=>x.id===id)?.score;
test("base adapter preserves 032 default simulation exactly",()=>{const layout=D.preset("none");assert.deepEqual(S.metrics(S.simulate(S.preset("open"))),S.metrics(D.simulate(layout)));assert.deepEqual(D.metrics(D.simulate(layout)),D.metrics(D.simulate(layout)))});
test("floor decoration occupies one grid, local Manhattan attraction decays, blocks actual neighbor but preserves valid services",()=>{
 const base=D.preset("none"),floor=D.preset("floor");
 assert.equal(D.geometry(floor).used.length,D.geometry(base).used.length+1);assert.equal(G.blocked(floor,7,4),true);assert.equal(G.blocked(base,7,4),false);
 assert.equal(D.attraction(floor,"small").total,8);assert.equal(D.attraction(floor,"large").total,0);assert.ok(D.coverage(floor).length>0);
 const next=D.placement(base,{id:"plant-test",type:"plant",x:3,y:4,rot:0});assert.ok(next.ok);assert.ok(D.geometry(next.layout).slots.length<D.geometry(base).slots.length);
 assert.equal(D.placement(base,{id:"x",type:"plant",x:3,y:6,rot:0}).ok,false);
 assert.equal(D.placement(base,{id:"x",type:"plant",x:3,y:2,rot:0}).ok,false);
 const room={...base,objects:[{id:"wall-small",type:"fridge",x:0,y:0,rot:0},{id:"p",type:"plant",x:0,y:1,rot:0}]};
 assert.equal(D.placement(room,{id:"last-block",type:"plant",x:1,y:1,rot:0}).ok,false);
});
test("mount unlock and two unique slots; exact footprint, capacity, reachable and service positions invariant",()=>{
 const base=D.preset("none"),geometry=D.geometry(base);
 assert.equal(D.mount(base,"small","sign","a").ok,false);
 const lv2=D.setLevel(base,2).layout,one=D.mount(lv2,"small","sign","a");assert.ok(one.ok);assert.equal(D.attraction(one.layout,"small").total,2);
 assert.deepEqual(D.geometry(one.layout),geometry);
 assert.equal(D.mount(one.layout,"small","sign","b").ok,false);assert.equal(D.mount(one.layout,"small","light","b").ok,false);
 const lv3=D.setLevel(one.layout,3).layout,two=D.mount(lv3,"small","light","b");assert.ok(two.ok);assert.equal(D.attraction(two.layout,"small").total,5);
 assert.deepEqual(D.geometry(two.layout),geometry);
 assert.equal(D.mount(two.layout,"absent","sign","c").ok,false);
 const removed=D.removeObject(two.layout,"small");assert.equal(removed.layout.attachments.length,0);
 const moved=D.placement(two.layout,{...D.fixture(two.layout,"small"),x:5,y:5,rot:1});assert.ok(moved.ok);assert.equal(moved.layout.attachments.length,2);assert.equal(D.attraction(moved.layout,"small").mounted,5);
 assert.equal(D.setLevel(two.layout,1).layout.attachments.length,0);
 assert.deepEqual(D.geometry(D.unmount(two.layout,"a").layout),geometry);
});
test("actual compatible shelf selection distribution shifts, completions are timed and cannot be invented",()=>{
 const groups=["none","floor","mounted"].map(n=>D.simulate(D.preset(n))),metrics=groups.map(D.metrics);
 assert.deepEqual(metrics.map(m=>m.distribution.find(x=>x.id==="small").selected),[3,9,10]);
 assert.deepEqual(metrics.map(m=>m.complete),[21,23,27]);
 for(const s of groups){
  const m=D.metrics(s);assert.equal(m.distribution.reduce((a,d)=>a+d.completed,0),m.complete);
  for(const r of s.fixtureSelections){const host=D.fixture(s.layout,r.fixtureId);assert.equal(r.demand,host.type==="fridge"?"chilled":host.type==="freezer"?"frozen":"general")}
  for(const c of s.customers.filter(c=>c.result==="complete")){assert.equal(c.shoppingEnd-c.shoppingStart,6);assert.equal(s.fixtureCompletions.filter(r=>r.customerId===c.id).length,1)}
 }
});
test("surface materials mutually exclusive, preserve exact motion/selection and geometry; bounded success-only scoring",()=>{
 const base=D.preset("none"),materials=D.preset("materials");assert.deepEqual(D.geometry(materials),D.geometry(base));assert.equal(D.comfort(materials),4);
 const fresh=D.setSurface(materials,"wallpaper","fresh").layout;assert.equal(fresh.wallpaper,"fresh");assert.equal(D.comfort(fresh),4);
 assert.equal(D.setSurface(base,"wallpaper","fake").ok,false);
 const a=D.simulate(base),b=D.simulate(materials);assert.deepEqual(a.fixtureSelections,b.fixtureSelections);assert.deepEqual(a.fixtureCompletions,b.fixtureCompletions);
 for(const e of b.experiences){const orig=score(a,e.id);assert.equal(e.score,e.result==="complete"?Math.min(100,orig+4):orig)}
 assert.equal(D.metrics(b).satisfaction,52.1);
});
test("wall mounting valid host, no extra cells, local attraction and shared cap",()=>{
 const base=D.preset("none"),w=D.hang(base,"frame","N",0,"art");assert.ok(w.ok);assert.deepEqual(D.geometry(w.layout),D.geometry(base));
 assert.ok(D.attraction(w.layout,"large").total>0);assert.equal(D.attraction(w.layout,"small").total,0);
 assert.equal(D.hang(base,"frame","S",3,"bad").ok,false);assert.equal(D.hang(base,"frame","N",8,"bad").ok,false);assert.equal(D.hang(w.layout,"frame","N",0,"b").ok,false);
 assert.deepEqual(D.geometry(D.unhang(w.layout,"art").layout),D.geometry(base));
 let full=D.preset("floor");full=D.setLevel(full,3).layout;full=D.mount(full,"small","sign","a").layout;full=D.mount(full,"small","light","b").layout;
 assert.equal(D.attraction(full,"small").total,10);
});
test("three speaker tiers and four independent tracks, legal wall, zero footprint, real visitor exposure, silent/volume rules",()=>{
 const base=D.preset("none"),config={tier:"premium",trackId:"soft-jazz",wall:"W",offset:4,enabled:true,volume:50};
 const tiers=["basic","quality","premium"].map(tier=>D.configureSpeaker(base,{...config,tier}).layout);
 assert.deepEqual(tiers.map(D.audioRadius),[2,3,4]);assert.equal(D.tracks.length,4);assert.ok(D.tracks.every(t=>t.assetRef===null&&t.isAvailable===false));
 for(const l of tiers)assert.deepEqual(D.geometry(l),D.geometry(base));
 assert.ok(D.audioCoverage(tiers[2]).length>D.audioCoverage(tiers[0]).length);
 assert.equal(D.configureSpeaker(base,{...config,wall:"S",offset:3}).ok,false);
 assert.equal(D.configureSpeaker(base,{...config,trackId:"unknown"}).ok,false);
 const orig=D.simulate(base),on=D.simulate(tiers[2]),off=D.simulate(D.configureSpeaker(base,{...config,enabled:false}).layout),loud=D.simulate(D.configureSpeaker(base,{...config,volume:100}).layout),track=D.simulate(D.configureSpeaker(base,{...config,trackId:"quiet-ambient"}).layout);
 assert.equal(D.metrics(on).audioReach,14);assert.equal(D.metrics(off).audioReach,0);assert.equal(D.metrics(loud).audioReach,0);assert.equal(D.metrics(on).satisfaction,51.1);
 assert.deepEqual(on.fixtureSelections,orig.fixtureSelections);assert.deepEqual(D.metrics(on),D.metrics(track));
 assert.equal(D.metrics(off).satisfaction,D.metrics(orig).satisfaction);assert.equal(D.metrics(loud).satisfaction,D.metrics(orig).satisfaction);
 for(const c of on.customers)assert.equal(score(on,c.id),c.result==="complete"?Math.min(100,score(orig,c.id)+(c.experienceExposure??0)):score(orig,c.id));
});
