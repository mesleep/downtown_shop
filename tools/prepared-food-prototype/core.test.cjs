const {test}=require('node:test'),assert=require('node:assert/strict'),G=require('./core.js');
function complete(params){const s=G.create(params);while(!s.complete&&s.tick<200)G.step(s);assert.ok(s.complete);return s}
test('zero workers no production, no materials or sales, all 24 timeout and exactly one rating',()=>{
 const s=complete({workers:0});const m=G.metrics(s);assert.equal(m.served,0);assert.equal(m.reasons.timeout,24);assert.equal(m.allRatings,24);assert.equal(s.ledger.length,0);assert.deepEqual(s.stock,s.initialStock);assert.equal(m.rating,30);
});
test('orders and payments idempotent; queued cancel uses no material, interrupted cooking only waste',()=>{
 const s=G.create({workers:1});const req={id:'manual',menu:'oden',dine:false};assert.equal(G.placeOrder(s,req),true);assert.equal(G.placeOrder(s,req),false);assert.equal(G.cancel(s,'manual'),true);assert.equal(G.cancel(s,'manual'),false);assert.equal(s.ledger.length,0);G.step(s);
 const o=s.orders.find(o=>o.phase==='cooking');assert.ok(o);const cost=o.ingredientCost;assert.equal(G.setWorker(s,0,false),true);assert.equal(G.setWorker(s,0,false),false);assert.equal(G.collect(s,o.id),false);assert.equal(G.cancel(s,o.id),false);assert.equal(s.ledger.filter(l=>l.kind==='waste'&&l.orderId===o.id).length,1);assert.equal(s.ledger.find(l=>l.kind==='waste'&&l.orderId===o.id).amount,cost);assert.equal(o.paid,false);
});
test('same-demand runs are deterministic, sold raw plus waste reconcile, add-ons not imaginary',()=>{
 for(const p of [{workers:1,seats:2},{workers:2,seats:0},{workers:3,seats:5},{workers:3,seats:5,addonStock:0},{workers:3,seats:5,initialStock:0}]){
 const s=complete(p),m=G.metrics(s);assert.deepEqual(m,G.run(p));assert.equal(m.arrivals,24);assert.equal(m.served+m.dropped,24);assert.equal(m.allRatings,24);assert.equal(new Set(s.ratings.map(r=>r.orderId)).size,24);
 assert.ok(s.ratings.every(r=>r.score>=0&&r.score<=100));assert.equal(m.rating,s.ratings.slice(-G.RECENT).reduce((n,r)=>n+r.score,0)/G.RECENT);
 assert.equal(m.material,m.soldCost-m.addonCost+m.loss);assert.equal(m.net,m.revenue-m.soldCost-m.loss-m.labor);
 const ledgerCount=s.ledger.length;
 for(const o of s.orders){assert.equal(G.collect(s,o.id),false);assert.equal(G.cancel(s,o.id),false);assert.equal(s.ledger.filter(l=>l.kind==='revenue'&&l.orderId===o.id).length,o.paid?1:0);assert.ok(s.ledger.filter(l=>l.kind==='material'&&l.orderId===o.id).length<=1);assert.ok(o.addons.length===0||o.seatStartedAt!==null)}
 assert.equal(s.ledger.length,ledgerCount);
 for(const [id,n] of Object.entries(s.stock)){assert.ok(n>=0);assert.equal(n,s.initialStock[id]-s.ledger.filter(l=>l.kind==='material').reduce((a,l)=>a+(l.materials[id]||0),0))}
 for(const [id,n] of Object.entries(s.addons)){assert.ok(n>=0);assert.equal(n,s.initialAddons[id]-s.ledger.filter(l=>l.kind==='addonRevenue').reduce((a,l)=>a+(l.materials[id]||0),0))}
 }
});
test('finite seats exclusive, release, actual seating gates add-ons, no-seat and missing addon do not charge',()=>{
 const s=G.create({workers:3,seats:2});const occupied=new Map();let sawFull=false,sawRelease=false;
 while(!s.complete){G.step(s);const ids=s.seats.filter(v=>v.orderId).map(v=>v.orderId);assert.equal(new Set(ids).size,ids.length);assert.ok(ids.length<=2);if(ids.length===2)sawFull=true;for(const v of s.seats){const old=occupied.get(v.id);if(old&&old.orderId!==v.orderId){assert.ok(old.until<=s.tick);sawRelease=true}if(v.orderId)occupied.set(v.id,{...v});else occupied.delete(v.id)}}
 assert.ok(sawFull&&sawRelease);
 const zero=G.run({workers:3,seats:0}),has=G.run({workers:3,seats:5}),empty=G.run({workers:3,seats:5,addonStock:0});
 assert.equal(zero.addonUnits,0);assert.equal(zero.eaten,0);assert.ok(zero.reasons.noSeat>0);assert.ok(has.mealOrders>zero.mealOrders);assert.ok(has.addonUnits>0);assert.ok(has.rating>zero.rating);assert.ok(has.averageTicket>zero.averageTicket);
 assert.equal(empty.mealOrders,has.mealOrders);assert.equal(empty.served,has.served);assert.equal(empty.addonRevenue,0);assert.equal(empty.addonCost,0);assert.ok(empty.addonMissing>0);assert.ok(empty.revenue<has.revenue);assert.ok(empty.rating<has.rating);
});
test('satisfaction only final; no meal stock rejects; staffing speed changes actual outcomes',()=>{
 const s=G.create({workers:3,initialStock:0});assert.equal(G.metrics(s).rating,null);G.step(s);assert.ok(G.metrics(s).reasons.stockout>0);assert.equal(G.metrics(s).revenue,0);
 const slow=G.run({workers:2,speed:50}),fast=G.run({workers:2,speed:150});assert.ok(fast.served>slow.served);
 const unseated=complete({workers:3,seats:0});assert.ok(unseated.ratings.every(r=>r.modifiers.every(m=>m.reason!=='完成堂食')));
 const seated=complete({workers:3,seats:5});assert.ok(seated.ratings.some(r=>r.modifiers.some(m=>m.reason==='完成堂食')));
});
